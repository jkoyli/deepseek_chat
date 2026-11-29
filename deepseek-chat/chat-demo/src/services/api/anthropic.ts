import { request } from './client.js'
import type { Connection } from './connections.js'
import { stripTrailingSlash } from './connections.js'
import { readSseJson } from './streamUtil.js'
import { anthropicThinking } from './reasoning.js'
import type { UnifiedChatRequest } from './chat.js'
import type { MessageStreamEvent } from './types.js'
import { readMessageEvent } from './parseEvent.js'

/**
 * Anthropic 原生 Messages API。
 * 事件结构与 DeepSeek 的 Anthropic 兼容流一致，可直接复用内部事件解析；
 * 差异在鉴权头、必填 max_tokens 和 thinking 参数写法。
 */

const ANTHROPIC_VERSION = '2023-06-01'

type AnthropicMessage =
  | { role: 'user'; content: unknown }
  | { role: 'assistant'; content: string }

const buildMessages = (request_: UnifiedChatRequest): AnthropicMessage[] => {
  const messages: AnthropicMessage[] = []
  for (const turn of request_.turns) {
    if (turn.role === 'assistant') {
      if (turn.text) {
        messages.push({ role: 'assistant', content: turn.text })
      }
      continue
    }
    const images = turn.images ?? []
    if (images.length === 0) {
      messages.push({ role: 'user', content: turn.text })
      continue
    }
    const content: unknown[] = []
    for (const url of images) {
      const match = /^data:([^;]+);base64,(.*)$/s.exec(url)
      if (match) {
        content.push({
          type: 'image',
          source: { type: 'base64', media_type: match[1], data: match[2] },
        })
      }
    }
    if (turn.text) {
      content.push({ type: 'text', text: turn.text })
    }
    messages.push({ role: 'user', content })
  }
  return messages
}

export async function* streamAnthropic(
  connection: Connection,
  request_: UnifiedChatRequest,
  signal: AbortSignal
): AsyncGenerator<MessageStreamEvent> {
  const base = stripTrailingSlash(connection.baseUrl)
  const thinking = anthropicThinking(request_.model, request_.reasoning, 8192)
  const body: Record<string, unknown> = {
    model: request_.model,
    system: request_.system,
    messages: buildMessages(request_),
    stream: true,
    max_tokens: thinking.max_tokens ?? 8192,
    ...(thinking.thinking ? { thinking: thinking.thinking } : {}),
    ...(thinking.output_config ? { output_config: thinking.output_config } : {}),
  }
  const response = await request(`${base}/v1/messages`, {
    method: 'POST',
    headers: {
      'x-api-key': connection.apiKey,
      'anthropic-version': ANTHROPIC_VERSION,
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(body),
    signal,
  })
  if (!response.body) {
    throw new Error('响应没有内容流')
  }
  for await (const { data } of readSseJson(response.body, signal)) {
    // Anthropic 原生还有 stop_sequence / pause_turn，内部统一按正常结束处理
    if (data.type === 'message_delta' && typeof data.delta === 'object' && data.delta !== null) {
      const delta = data.delta as { stop_reason?: unknown }
      if (delta.stop_reason === 'stop_sequence' || delta.stop_reason === 'pause_turn') {
        delta.stop_reason = 'end_turn'
      }
    }
    const event = readMessageEvent(data)
    if (!event) {
      continue
    }
    yield event
    if (event.type === 'message_stop') {
      return
    }
  }
  // 与 DeepSeek 通道保持一致：流在 message_stop 前结束视为中断
  throw new Error('连接中断：未收到 message_stop')
}
