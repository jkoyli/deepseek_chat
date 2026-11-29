import { create } from 'zustand'

/**
 * 移动端侧栏抽屉。
 * progress 0~1 表示抽屉露出比例：拖动时跟手更新，松手后按位置自动开/关；
 * dragging 为 true 时不加过渡动画，保证跟手；
 * interactive 只在完整拉出且动画结束后才为 true，此时按钮才可点。
 */
type MobileSiderState = {
  /** 是否已经完全打开 */
  open: boolean
  /** 0 = 完全收起，1 = 完全打开 */
  progress: number
  /** 正在跟手拖动 */
  dragging: boolean
  /** 是否挂载（关闭动画播完前保持挂载，避免瞬间消失） */
  visible: boolean
  /** 完整拉出且开合动画结束，按钮可点 */
  interactive: boolean
}

export const useMobileSider = create<MobileSiderState>(() => ({
  open: false,
  progress: 0,
  dragging: false,
  visible: false,
  interactive: false,
}))

/** 抽屉宽度与 CSS 保持一致：300px，最多留 48px 给页面 */
export const mobileSiderWidth = () => Math.min(300, window.innerWidth - 48)

/** 开合动画时长，与 CSS transition 保持一致 */
const ANIMATION_MS = 220
/** 等动画播完后再允许点击，避免「看着还没拉出来就点到」 */
const READY_DELAY_MS = ANIMATION_MS + 20

let hideTimer: ReturnType<typeof setTimeout> | null = null
let readyTimer: ReturnType<typeof setTimeout> | null = null

const clearTimers = () => {
  if (hideTimer) {
    clearTimeout(hideTimer)
    hideTimer = null
  }
  if (readyTimer) {
    clearTimeout(readyTimer)
    readyTimer = null
  }
}

const scheduleInteractive = () => {
  if (readyTimer) {
    clearTimeout(readyTimer)
  }
  readyTimer = setTimeout(() => {
    readyTimer = null
    useMobileSider.setState({ interactive: true })
  }, READY_DELAY_MS)
}

const scheduleHide = () => {
  if (hideTimer) {
    clearTimeout(hideTimer)
  }
  hideTimer = setTimeout(() => {
    hideTimer = null
    useMobileSider.setState({ visible: false })
  }, READY_DELAY_MS)
}

/** 点击左上角按钮：先挂载在 0，下一帧动画到 1，保证能看到从边缘滑出 */
export const openMobileSider = () => {
  clearTimers()
  const state = useMobileSider.getState()
  if (state.visible && state.open) {
    return
  }
  useMobileSider.setState({
    visible: true,
    dragging: false,
    interactive: false,
    progress: 0,
    open: false,
  })
  requestAnimationFrame(() => {
    useMobileSider.setState({ progress: 1, open: true })
    scheduleInteractive()
  })
}

/** 动画收起（点遮罩、切会话、点关闭等）；动画结束后卸载 */
export const closeMobileSider = () => {
  clearTimers()
  if (!useMobileSider.getState().visible) {
    return
  }
  useMobileSider.setState({ open: false, dragging: false, interactive: false, progress: 0 })
  scheduleHide()
}

/** 拖动中：实时更新露出比例（不加过渡，跟手） */
export const dragMobileSider = (progress: number) => {
  clearTimers()
  useMobileSider.setState({
    visible: true,
    dragging: true,
    open: false,
    interactive: false,
    progress: Math.min(1, Math.max(0, progress)),
  })
}

/** 松手：按松手时的位置决定完全拉出或放回 */
export const settleMobileSider = (progress: number) => {
  clearTimers()
  const target = Math.min(1, Math.max(0, progress)) >= 0.5
  useMobileSider.setState({
    dragging: false,
    interactive: false,
    progress: target ? 1 : 0,
    open: target,
  })
  if (target) {
    scheduleInteractive()
  } else {
    scheduleHide()
  }
}
