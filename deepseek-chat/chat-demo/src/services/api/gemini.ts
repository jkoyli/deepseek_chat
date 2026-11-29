import { request } from './client.js'
import type { Connection } from './connections.js'
import { stripTrailingSlash } from './connections.js'
import { createStreamId, emptyUsage, mapStopReason, messageDelta, readSseJson } from './streamUtil.js'
import { GeminiPart, geminiThinking } from './reasoning.js'
import type { UnifiedChatRequest } from './chat.js'
import type { MessageStreamEvent } from './types.js'

/**
 * Google Gemini generateContent 流式协议。
 * 端点：POST {base}/models/{model}:streamGenerateContent?alt=sse&key=...
 * 思考内容通过 part.thought 标记下发。
 */

type GeminiContent = {
  role: 'user' | 'model'
  parts: Array<{ text?: string } | { inlineData: { mimeType: string; data: string } }>
}

const dataUrlToInline = (dataUrl: string) => {
  const match = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl)
  if (!match) {
    return null
  }
  return { inlineData: { mimeType: match[1], data: match[2] } }
}

const buildContents = (request_: UnifiedChatRequest): GeminiContent[] => {
  const contents: GeminiContent[] = []
  for (const turn of request_.turns) {
    if (turn.role === 'assistant') {
      if (turn.text) {
        contents.push({ role: 'model', parts: [{ text: turn.text }] })
      }
      continue
    }
    const parts: GeminiContent['parts'] = []
    if (turn.text) {
      parts.push({ text: turn.text })
    }
    for (const image of turn.images ?? []) {
      const inline = dataUrlToInline(image)
      if (inline) {
        parts.push(inline)
      }
    }
    contents.push({ role: 'user', parts })
  }
  return contents
}

/** 把 Gemini 的 parts 拆成思考/正文增量 */
const readParts = (parts: GeminiPart[] | undefined): { thinking: string; text: string } => {
  let thinking = ''
  let text = ''
  for (const part of parts ?? []) {
    if (typeof part.text !== 'string') {
      continue
    }
    if (part.thought === true) {
      thinking += part.text
    } else {
      text += part.text
    }
  }
  return { thinking, text }
}

export async function* streamGemini(
  connection: Connection,
  request_: UnifiedChatRequest,
  signal: AbortSignal
): AsyncGenerator<MessageStreamEvent> {
  const base = stripTrailingSlash(connection.baseUrl)
  const model = request_.model.replace(/^models\//, '')
  const url = `${base}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`
  const generationConfig: Record<string, unknown> = {}
  Object.assign(generationConfig, geminiThinking(model, request_.reasoning))
  const body: Record<string, unknown> = {
    contents: buildContents(request_),
    ...(request_.system.trim() ? { systemInstruction: { parts: [{ text: request_.system }] } } : {}),
    ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
  }
  const response = await request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      'x-goog-api-key': connection.apiKey,
    },
    body: JSON.stringify(body),
    signal,
  })
  if (!response.body) {
    throw new Error('响应没有内容流')
  }

  yield {
    type: 'message_start',
    message: { id: createStreamId(), model: request_.model, usage: undefined },
  }

  let nextIndex = 0
  let thinkingIndex: number | null = null
  let textIndex: number | null = null
  let finishReason: string | null = null
  let usage: ReturnType<typeof emptyUsage> | undefined

  for await (const { data } of readSseJson(response.body, signal)) {
    const candidates = data.candidates
    if (Array.isArray(candidates)) {
      const candidate = candidates[0] as
        | {
            content?: { parts?: GeminiPart[] }
            finishReason?: string
          }
        | undefined
      const { thinking, text } = readParts(candidate?.content?.parts)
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
      if (typeof candidate?.finishReason === 'string') {
        finishReason = candidate.finishReason
      }
    }
    const metadata = data.usageMetadata as
      | { promptTokenCount?: number; candidatesTokenCount?: number }
      | undefined
    if (metadata && typeof metadata.promptTokenCount === 'number') {
      usage = emptyUsage(metadata.promptTokenCount, metadata.candidatesTokenCount ?? 0)
    }
  }

  if (thinkingIndex !== null) {
    yield { type: 'content_block_stop', index: thinkingIndex }
  }
  if (textIndex !== null) {
    yield { type: 'content_block_stop', index: textIndex }
  }
  // Gemini 的 finishReason 是 STOP / MAX_TOKENS / SAFETY…
  yield messageDelta(finishReason === 'MAX_TOKENS' ? 'max_tokens' : mapStopReason(finishReason), usage)
  yield { type: 'message_stop' }
}
