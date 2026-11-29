import { memo, useMemo } from 'react'
import type { Source } from '../../services/chat/view.js'
import { toMdAst } from '../../services/markdown/parse.js'
import { useScrollToBottom } from '../messages/scrollContext.js'
import { MarkdownAstRenderer, StreamingMarkdownAstRenderer } from './MarkdownAstRenderer.js'
import { splitStreamingMarkdown } from './splitStreamingMarkdown.js'
import { useTypewriterReveal } from './useTypewriterReveal.js'
import './markdown.css'
import './highlight.css'

/**
 * 渲染链路：
 * - 已完成内容：直接解析整段 AST 渲染；
 * - 流式内容：先按打字机节奏逐字揭示，再把「已完成的块级前缀」与「仍在增长的尾部」分开，
 *   前缀只解析一次并缓存，尾部每帧重新解析（很短，成本可忽略），因此能逐字刷新而不掉帧。
 * 传入 sources 时把正文里的 [citation:N] 渲染为角标。
 */
export const Markdown = memo(function Markdown({
  content,
  loading,
  cacheKey,
  className,
  disableLink,
  sources,
}: {
  content: string
  loading: boolean
  cacheKey: string
  className?: string
  disableLink: boolean
  sources?: Source[]
}) {
  const scrollToBottom = useScrollToBottom()
  const revealed = useTypewriterReveal(content, loading)
  const options = useMemo(() => ({ sources, disableLink }), [sources, disableLink])

  // 非流式：整段一次解析，保证最终渲染与解析结果完全一致
  const fullAst = useMemo(
    () => (!loading && revealed ? toMdAst(revealed, options) : null),
    [loading, revealed, options]
  )

  // 流式：拆成稳定前缀 + 尾部
  const split = useMemo(
    () => (loading ? splitStreamingMarkdown(revealed) : null),
    [loading, revealed]
  )
  const stableAst = useMemo(
    () => (split?.stable ? toMdAst(split.stable, options) : null),
    [split?.stable, options]
  )
  const tailAst = useMemo(
    () => (split?.tail ? toMdAst(split.tail, options) : null),
    [split?.tail, options]
  )

  if (fullAst) {
    return (
      <MarkdownAstRenderer
        key={cacheKey}
        className={className}
        ast={fullAst}
        loading={false}
        onUpdate={scrollToBottom}
      />
    )
  }
  if (!loading) {
    return null
  }
  return (
    <StreamingMarkdownAstRenderer
      key={cacheKey}
      className={className}
      stableNodes={stableAst?.children ?? null}
      tailNodes={tailAst?.children ?? null}
      loading={loading}
      onUpdate={scrollToBottom}
    />
  )
})
