import { useEffect, useRef, useState } from 'react'

/**
 * 流式文字的「打字机」节奏：把「已经收到但还没显示」的文字按固定节奏逐字放出来，
 * 显示速度与网络快慢解耦——服务端一次推来一句话，画面仍然一个字一个字出现。
 *
 * 速度模型：基础速度 + 与积压量成正比的追赶速度，积压越多越快，避免长回答越拖越远。
 * 流式结束后（active=false）不再缓存，直接展示完整内容。
 */

/** 基础显示速度（字/秒），接近官方 App 的打字手感 */
const BASE_CPS = 42
/** 每积压 1 个字，额外增加的显示速度（字/秒） */
const CATCH_UP_GAIN = 6
/** 显示速度上限（字/秒），避免网络很慢时一个字符磨半天 */
const MAX_CPS = 900
/** 单帧最多推进的字数，防止长卡顿后一次跳一大段 */
const MAX_STEP = 24
/** 单帧计入的时间上限（秒），避免切后台回来一帧补齐全部 */
const MAX_FRAME_SECONDS = 0.1

/** 不把代理对（emoji 等）从中间截断 */
const safeEnd = (text: string, index: number): number => {
  if (index <= 0) {
    return 0
  }
  if (index >= text.length) {
    return text.length
  }
  const code = text.charCodeAt(index - 1)
  // UTF-16 高代理结尾：把后面的低代理一起显示
  return code >= 0xd800 && code <= 0xdbff ? index + 1 : index
}

export const useTypewriterReveal = (content: string, active: boolean): string => {
  // 挂载时已有内容（例如切回正在生成的会话）直接全部显示，避免把已读过的内容重打一遍；
  // 之后新到达的内容再逐字揭示。
  const [shown, setShown] = useState(() => content.length)

  // 内容被整体替换（重新生成、切换输出）时重置；正常流式只会追加
  const previousContentRef = useRef(content)
  if (previousContentRef.current !== content) {
    const previous = previousContentRef.current
    previousContentRef.current = content
    if (!content.startsWith(previous)) {
      setShown(active ? 0 : content.length)
    } else if (!active) {
      setShown(content.length)
    }
  }

  const stateRef = useRef({ content, active, shown })
  stateRef.current = { content, active, shown }
  const lastStepRef = useRef(0)

  useEffect(() => {
    if (!active) {
      // 流式已结束：不再做动画，立即补全（异常收尾时也不会丢字）
      if (shown !== content.length) {
        setShown(content.length)
      }
      return
    }
    if (shown >= content.length) {
      return
    }
    let frame = 0
    const step = (now: number) => {
      const latest = stateRef.current
      const total = latest.content.length
      if (!latest.active || latest.shown >= total) {
        return
      }
      const previous = lastStepRef.current || now
      lastStepRef.current = now
      const seconds = Math.min(MAX_FRAME_SECONDS, Math.max(0.001, (now - previous) / 1000))
      const backlog = total - latest.shown
      const speed = Math.min(MAX_CPS, BASE_CPS + backlog * CATCH_UP_GAIN)
      const advance = Math.min(MAX_STEP, Math.max(1, Math.round(speed * seconds)))
      setShown(Math.min(total, latest.shown + advance))
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [content, active, shown])

  return active ? content.slice(0, safeEnd(content, Math.min(shown, content.length))) : content
}
