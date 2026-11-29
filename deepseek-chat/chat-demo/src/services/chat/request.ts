import type { ChatTurn } from '../api/chat.js'
import { loadFile } from './db.js'
import { getReplyText } from './reply.js'
import type { Message, UserMessage } from './types.js'

/**
 * 把会话历史转换成厂商无关的消息列表（供 OpenAI 兼容 / Anthropic / Gemini 使用）。
 * - 历史图片不回传，避免每轮重复上传大图；只发本轮提问的图片
 * - 出错的半截回答也保留正文，保证「记得上一轮问过什么」
 * - 模板提示与安全拒绝不进上下文
 */

const MAX_DATA_URL_BYTES = 12 * 1024 * 1024

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error ?? new Error('读取图片失败'))
    reader.readAsDataURL(blob)
  })

const toImageDataUrl = async (fileId: string): Promise<string | null> => {
  try {
    const blob = await loadFile(fileId)
    if (!blob || blob.size > MAX_DATA_URL_BYTES) {
      return null
    }
    const dataUrl = await blobToDataUrl(blob)
    return dataUrl.startsWith('data:image/') ? dataUrl : null
  } catch {
    return null
  }
}

export const buildGenericTurns = async (
  history: Message[],
  question: UserMessage
): Promise<ChatTurn[]> => {
  const turns: ChatTurn[] = []
  for (const message of history) {
    if (message.role === 'user') {
      if (message.content.trim()) {
        turns.push({ role: 'user', text: message.content })
      }
      continue
    }
    if (message.stopReason === 'refusal') {
      continue
    }
    if (message.blocks.some((block) => block.type === 'text' && block.isTemplate)) {
      continue
    }
    const text = getReplyText(message)
    if (text.trim()) {
      turns.push({ role: 'assistant', text })
    }
  }
  const images = (
    await Promise.all(
      question.files.filter((file) => file.isImage).map((file) => toImageDataUrl(file.id))
    )
  ).filter((url): url is string => url !== null)
  turns.push({ role: 'user', text: question.content, ...(images.length > 0 ? { images } : {}) })
  return turns
}

/** 非 DeepSeek 服务商没有「服务端自动标题」：用第一句提问截出本地标题 */
export const deriveTitle = (content: string): string => {
  const firstLine = content
    .trim()
    .split(/\r?\n/)[0]
    ?.replace(/^[#>*\-\s]+/, '')
    .trim()
  if (!firstLine) {
    return ''
  }
  return firstLine.length > 24 ? `${firstLine.slice(0, 24)}…` : firstLine
}
