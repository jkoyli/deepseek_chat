import type { Connection } from './connections.js'
import type { MessageStreamEvent } from './types.js'
import { streamOpenAI } from './openai.js'
import { streamAnthropic } from './anthropic.js'
import { streamGemini } from './gemini.js'

/** 一条对话消息（厂商无关）：图片为 data URL，仅用户消息携带 */
export type ChatTurn = {
  role: 'user' | 'assistant'
  text: string
  images?: string[]
}

/** 厂商无关的流式请求；DeepSeek 走自己的扩展协议，不经过这里 */
export type UnifiedChatRequest = {
  model: string
  system: string
  turns: ChatTurn[]
  reasoning: { enabled: boolean; effort: 'low' | 'high' | 'max' }
}

/**
 * 按连接类型分发到对应协议适配器，统一产出内部消息流事件；
 * 上层（回复状态机、UI）不需要知道请求发给了哪家厂商。
 */
export function streamChat(
  connection: Connection,
  request: UnifiedChatRequest,
  signal: AbortSignal
): AsyncGenerator<MessageStreamEvent> {
  switch (connection.kind) {
    case 'openai':
      return streamOpenAI(connection, request, signal)
    case 'anthropic':
      return streamAnthropic(connection, request, signal)
    case 'gemini':
      return streamGemini(connection, request, signal)
    default:
      return streamOpenAI(connection, request, signal)
  }
}
