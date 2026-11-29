import { create } from 'zustand'

/** 输入框上的「模型选择」弹窗状态；打开时由当前输入框传入会话 id */
type ModelPickerState = {
  open: boolean
  sessionId: string | null
}

export const useModelPicker = create<ModelPickerState>(() => ({ open: false, sessionId: null }))

export const openModelPicker = (sessionId: string | null) =>
  useModelPicker.setState({ open: true, sessionId })

export const closeModelPicker = () => useModelPicker.setState({ open: false, sessionId: null })
