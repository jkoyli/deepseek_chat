// 临时验证三个协议适配器的事件规整（不依赖浏览器/网络）
import { streamOpenAI } from './src/services/api/openai.ts'
import { streamAnthropic } from './src/services/api/anthropic.ts'
import { streamGemini } from './src/services/api/gemini.ts'

const encoder = new TextEncoder()
const sse = (chunks) =>
  new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })

const stubFetch = (body) => {
  globalThis.fetch = async () => new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
}

const openaiChunks = [
  'data: {"choices":[{"delta":{"reasoning_content":"想一下。"}}]}\n\n',
  'data: {"choices":[{"delta":{"content":"正文"}}]}\n\n',
  'data: {"choices":[{"delta":{"content":"回答"}}]}\n\n',
  'data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":3,"completion_tokens":4}}\n\n',
  'data: [DONE]\n\n',
]

const anthropicChunks = [
  'event: message_start\ndata: {"type":"message_start","message":{"id":"m","model":"claude","usage":{"input_tokens":3,"output_tokens":0,"cache_creation_input_tokens":0,"cache_read_input_tokens":0}}}\n\n',
  'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":""}}\n\n',
  'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"想想"}}\n\n',
  'event: content_block_stop\ndata: {"type":"content_block_stop","index":0}\n\n',
  'event: content_block_start\ndata: {"type":"content_block_start","index":1,"content_block":{"type":"text","text":""}}\n\n',
  'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"回答"}}\n\n',
  'event: content_block_stop\ndata: {"type":"content_block_stop","index":1}\n\n',
  'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"input_tokens":3,"output_tokens":5,"cache_creation_input_tokens":0,"cache_read_input_tokens":0}}\n\n',
  'event: message_stop\ndata: {"type":"message_stop"}\n\n',
]

const geminiChunks = [
  'data: {"candidates":[{"content":{"parts":[{"text":"想想。","thought":true}]}}]}\n\n',
  'data: {"candidates":[{"content":{"parts":[{"text":"回答"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":3,"candidatesTokenCount":5}}\n\n',
]

const collect = async (generator) => {
  const events = []
  for await (const event of generator) events.push(event)
  return events
}

const summarize = (events) => {
  const text = events
    .filter((e) => e.type === 'content_block_delta')
    .map((e) => (e.delta.type === 'text_delta' ? e.delta.text : e.delta.type === 'thinking_delta' ? `[想]${e.delta.thinking}` : ''))
    .join('')
  return {
    text,
    starts: events.filter((e) => e.type === 'content_block_start').length,
    stops: events.filter((e) => e.type === 'content_block_stop').length,
    done: events.some((e) => e.type === 'message_stop'),
    stopReason: events.find((e) => e.type === 'message_delta')?.delta?.stop_reason,
  }
}

const connection = (kind, baseUrl) => ({ id: 'c', kind, name: kind, baseUrl, apiKey: 'sk-test', models: ['m'], model: 'm' })
const request = { model: 'm', system: 'sys', turns: [{ role: 'user', text: 'hi' }], reasoning: { enabled: true, effort: 'high' } }
const controller = new AbortController()

stubFetch(sse(openaiChunks))
const openai = summarize(await collect(streamOpenAI(connection('openai', 'https://api.openai.com/v1'), request, controller.signal)))

stubFetch(sse(anthropicChunks))
const anthropic = summarize(await collect(streamAnthropic(connection('anthropic', 'https://api.anthropic.com'), { ...request, model: 'claude-sonnet-4-5' }, controller.signal)))

stubFetch(sse(geminiChunks))
const gemini = summarize(await collect(streamGemini(connection('gemini', 'https://generativelanguage.googleapis.com/v1beta'), { ...request, model: 'gemini-2.5-pro' }, controller.signal)))

console.log(JSON.stringify({ openai, anthropic, gemini }, null, 2))
const ok =
  openai.text.includes('正文回答') && openai.done && openai.stopReason === 'end_turn' &&
  anthropic.text.includes('[想]想想') && anthropic.text.includes('回答') && anthropic.done &&
  gemini.text.includes('[想]想想。') && gemini.text.includes('回答') && gemini.done
if (!ok) {
  console.error('❌ 适配器事件规整不符合预期')
  process.exit(1)
}
console.log('✅ 三个协议适配器事件规整正常')
