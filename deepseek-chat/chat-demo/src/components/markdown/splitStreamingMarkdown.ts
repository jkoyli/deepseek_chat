/**
 * 流式 Markdown 的分段：
 * 已经结束的块级前缀（stable）与仍在增长的尾部（tail）分开渲染，
 * 前缀只解析一次并缓存，尾部很短、每帧重新解析也很便宜。
 *
 * 只在「空行之后」切分，且避开未闭合的围栏代码块与块级公式（$$），
 * 否则会把一个代码块/公式拆成两半，渲染结果会变形。
 */

/** 围栏代码块起始：最多 3 个前导空格 + 3 个以上反引号或波浪号 */
const FENCE_START = /^\s{0,3}(`{3,}|~{3,})/
/** 块级公式定界行 */
const MATH_FENCE = /^\s*\$\$\s*$/

export type MarkdownSplit = { stable: string; tail: string }

export const splitStreamingMarkdown = (text: string): MarkdownSplit => {
  if (!text) {
    return { stable: '', tail: '' }
  }
  let fenceChar = ''
  let fenceLength = 0
  let inMath = false
  /** 最后一个「可以安全切分」的位置（空行之后） */
  let split = 0
  let lineStart = 0
  for (;;) {
    const newline = text.indexOf('\n', lineStart)
    const lineEnd = newline === -1 ? text.length : newline
    const line = text.slice(lineStart, lineEnd)
    const fence = FENCE_START.exec(line)
    if (fence) {
      const marker = fence[1]
      const char = marker[0]
      if (!fenceChar) {
        fenceChar = char
        fenceLength = marker.length
      } else if (char === fenceChar && marker.length >= fenceLength) {
        fenceChar = ''
        fenceLength = 0
      }
    } else if (!fenceChar && MATH_FENCE.test(line)) {
      inMath = !inMath
    } else if (!fenceChar && !inMath && line.trim() === '') {
      // 空行之后是块边界：前缀切到这里（含该空行）
      split = newline === -1 ? text.length : newline + 1
    }
    if (newline === -1) {
      break
    }
    lineStart = newline + 1
  }
  return { stable: text.slice(0, split), tail: text.slice(split) }
}
