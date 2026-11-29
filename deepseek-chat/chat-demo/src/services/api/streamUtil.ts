import { ApiError } from './client.js'
import { readServerSentEvents } from './sse.js'

/** 解析一条 SSE 的 data JSON；无法解析或服务端下发错误帧时抛出 ApiError */
export type SseJson = Record<string, unknown>

export async function* readSseJson(
  stream: ReadableStream<Uint8Array>,
  signal: AbortSignal
): AsyncGenerator<{ event: string; data: SseJson }> {
  for await (const { event, data } of readServerSentEvents(stream, signal)) {
    if (data === '[DONE]') {
      return
    }
    let payload: unknown
    try {
      payload = JSON.parse(data)
    } catch {
      continue
    }
    if (typeof payload !== 'object' || payload === null) {
      continue
    }
    const record = payload as SseJson
    const error = record.error
    if (typeof error === 'object' && error !== null) {
      const message = (error as { message?: unknown }).message
      throw new ApiError('stream', typeof message === 'string' ? message : JSON.stringify(error))
    }
    yield { event, data: record }
  }
}

/** 每个适配器生成消息 id 用（仅用于内部标识，不参与请求） */
export const createStreamId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

/** 把 OpenAI/Gemini 的结束原因统一成内部枚举 */
export const mapStopReason = (reason: string | null | undefined): 'end_turn' | 'max_tokens' | 'refusal' => {
  const value = (reason ?? '').toLowerCase()
  if (value === 'length' || value === 'max_tokens' || value === 'max_tokens_reached') {
    return 'max_tokens'
  }
  if (value === 'content_filter' || value === 'safety' || value === 'recitation' || value === 'blocklist') {
    return 'refusal'
  }
  return 'end_turn'
}

/** 统一构造 message_delta 事件 */
export const messageDelta = (
  stopReason: 'end_turn' | 'max_tokens' | 'refusal' | 'tool_use',
  usage?: {
    input_tokens: number
    cache_creation_input_tokens: number
    cache_read_input_tokens: number
    output_tokens: number
  }
) => ({
  type: 'message_delta' as const,
  delta: { stop_reason: stopReason, stop_sequence: null },
  ...(usage ? { usage } : {}),
})

export const emptyUsage = (input = 0, output = 0) => ({
  input_tokens: input,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 0,
  output_tokens: output,
})
