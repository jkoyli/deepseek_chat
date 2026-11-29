import { useEffect } from 'react'
import { useModelPicker } from '../chatInput/modelPickerState.js'
import { useSettingsDialog } from '../settings/settingsDialogState.js'
import {
  dragMobileSider,
  mobileSiderWidth,
  settleMobileSider,
  useMobileSider,
} from './mobileSiderState.js'

/** 起始位置允许在屏幕左侧这个比例内的任意处（区域内滑动都能触发） */
const ACTIVATION_RATIO = 0.4
/** 横向移动超过该距离才认为是在拖抽屉，避免误触 */
const ENGAGE_DISTANCE = 8
/** 纵向偏移超过该值则认为是滚动 */
const MAX_SLOPE = 64

/**
 * 移动端抽屉的跟手拖动：
 * - 收起时，在左侧区域内向右拖 -> 抽屉随手指从边缘滑出；
 * - 打开时，在抽屉内向左拖 -> 抽屉随手指收回；
 * - 松手按当前露出比例（>=50%）自动拉出或放回。
 * 点按钮打开/遮罩关闭的动画由 store + CSS 过渡完成。
 */
export const useSiderDrag = (enabled: boolean) => {
  useEffect(() => {
    if (!enabled) {
      return
    }
    let mode: 'open' | 'close' | null = null
    let engaged = false
    let startX = 0
    let startY = 0
    let baseProgress = 0
    let progress = 0

    const onStart = (event: TouchEvent) => {
      mode = null
      engaged = false
      const touch = event.touches[0]
      if (!touch) {
        return
      }
      if (useSettingsDialog.getState().open || useModelPicker.getState().open) {
        return
      }
      const sider = useMobileSider.getState()
      startX = touch.clientX
      startY = touch.clientY
      if (sider.open) {
        // 只在抽屉内部起手时允许拖回
        if (touch.clientX <= mobileSiderWidth()) {
          mode = 'close'
          baseProgress = 1
        }
        return
      }
      if (touch.clientX <= window.innerWidth * ACTIVATION_RATIO) {
        mode = 'open'
        baseProgress = 0
      }
    }

    const onMove = (event: TouchEvent) => {
      if (!mode) {
        return
      }
      const touch = event.touches[0]
      if (!touch) {
        return
      }
      const dx = touch.clientX - startX
      const dy = touch.clientY - startY
      if (!engaged) {
        if (Math.abs(dy) > MAX_SLOPE) {
          mode = null
          return
        }
        if (Math.abs(dx) < ENGAGE_DISTANCE) {
          return
        }
        if (Math.abs(dx) < Math.abs(dy)) {
          mode = null
          return
        }
        engaged = true
      }
      progress = baseProgress + dx / mobileSiderWidth()
      dragMobileSider(progress)
      event.preventDefault()
    }

    const finish = () => {
      if (mode && engaged) {
        settleMobileSider(progress)
      }
      mode = null
      engaged = false
    }

    const onCancel = () => {
      finish()
    }

    document.addEventListener('touchstart', onStart, { passive: true })
    document.addEventListener('touchmove', onMove, { passive: false })
    document.addEventListener('touchend', finish, { passive: true })
    document.addEventListener('touchcancel', onCancel, { passive: true })
    return () => {
      document.removeEventListener('touchstart', onStart)
      document.removeEventListener('touchmove', onMove)
      document.removeEventListener('touchend', finish)
      document.removeEventListener('touchcancel', onCancel)
    }
  }, [enabled])
}
