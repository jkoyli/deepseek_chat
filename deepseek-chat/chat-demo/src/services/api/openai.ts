import { ApiError, request } from './client.js'
import type { Connection } from './connections.js'
import { stripTrailingSlash } from './connections.js'
import { createStreamId, emptyUsage, mapStopReason, messageDelta, readSseJson } from './streamUtil.js'
import type { UnifiedChatRequest } from './chat.js'
import { mapOpenAIReasoning } from './reasoning.js'
import type { MessageStreamEvent } from './types.js'

/**
 * OpenAI Chat Completions 兼容协议（OpenAI / 月之暗面 / 通义 / 智谱 / SiliconFlow / OpenRouter / one-api / Ollama…）。
 * 把各家略有差异的流式 delta 统一成应用内部的 Anthropic 风格事件，UI 与状态层无需感知厂商。
 */

type OpenAIMessage =
  | { role: 'system' | 'assistant'; content: string }
  | {
      role: 'user'
      content:
        | string
        | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>
    }

const buildMessages = (system: string, request: UnifiedChatRequest): OpenAIMessage[] => {
  const messages: OpenAIMessage[] = []
  if (system.trim()) {
    messages.push({ role: 'system', content: system })
  }
  for (const turn of request.turns) {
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
    messages.push({
      role: 'user',
      content: [
        { type: 'text', text: turn.text },
        ...images.map((url) => ({ type: 'image_url' as const, image_url: { url } })),
      ],
    })
  }
  return messages
}

const readText = (value: unknown): string => (typeof value === 'string' ? value : '')

type Delta = {
  content?: unknown
  reasoning_content?: unknown
  /** OpenRouter / 部分网关用 reasoning 字段 */
  reasoning?: unknown
}

export async function* streamOpenAI(
  connection: Connection,
  request_: UnifiedChatRequest,
  signal: AbortSignal
): AsyncGenerator<MessageStreamEvent> {
  const base = stripTrailingSlash(connection.baseUrl)
  const host = (() => {
    try {
      return new URL(base).hostname.toLowerCase()
    } catch {
      return ''
    }
  })()
  // stream_options 是 OpenAI 官方字段；部分第三方网关不认识，只在确定支持的 host 上带
  const supportsStreamUsage =
    host.endsWith('openai.com') || host.includes('openrouter.ai') || host.includes('siliconflow')
  const body: Record<string, unknown> = {
    model: request_.model,
    messages: buildMessages(request_.system, request_),
    stream: true,
    ...(supportsStreamUsage ? { stream_options: { include_usage: true } } : {}),
    ...mapOpenAIReasoning(connection, request_.model, request_.reasoning),
  }
  const response = await request(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${connection.apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(body),
    signal,
  })
  if (!response.body) {
    throw new ApiError('protocol', '响应没有内容流')
  }

  yield {
    type: 'message_start',
    message: { id: createStreamId(), model: request_.model, usage: undefined },
  }

  let nextIndex = 0
  let thinkingIndex: number | null = null
  let textIndex: number | null = null
  let finished: string | null = null
  let usage: ReturnType<typeof emptyUsage> | undefined

  for await (const { data } of readSseJson(response.body, signal)) {
    if (Array.isArray(data.choices)) {
      const choice = data.choices[0] as
        | { delta?: Delta; finish_reason?: string | null }
        | undefined
      const delta = choice?.delta
      const thinking = readText(delta?.reasoning_content) || readText(delta?.reasoning)
      if (thinking) {
        if (thinkingIndex === null) {
          thinkingIndex = nextIndex++
          yield {
            type: 'content_block_start',
            index: thinkingIndex,
            content_block: { type: 'thinking', thinking: '', signature: '' },
          }
        }
        yield {
          type: 'content_block_delta',
          index: thinkingIndex,
          delta: { type: 'thinking_delta', thinking },
        }
      }
      const text = readText(delta?.content)
      if (text) {
        if (textIndex === null) {
          textIndex = nextIndex++
          yield {
            type: 'content_block_start',
            index: textIndex,
            content_block: { type: 'text', text: '' },
          }
        }
        yield { type: 'content_block_delta', index: textIndex, delta: { type: 'text_delta', text } }
      }
      if (typeof choice?.finish_reason === 'string') {
        finished = choice.finish_reason
      }
    }
    const rawUsage = data.usage as
      | { prompt_tokens?: number; completion_tokens?: number }
      | undefined
    if (rawUsage && typeof rawUsage.prompt_tokens === 'number') {
      usage = emptyUsage(rawUsage.prompt_tokens, rawUsage.completion_tokens ?? 0)
    }
  }

  if (thinkingIndex !== null) {
    yield { type: 'content_block_stop', index: thinkingIndex }
  }
  if (textIndex !== null) {
    yield { type: 'content_block_stop', index: textIndex }
  }
  yield messageDelta(mapStopReason(finished), usage)
  yield { type: 'message_stop' }
}
