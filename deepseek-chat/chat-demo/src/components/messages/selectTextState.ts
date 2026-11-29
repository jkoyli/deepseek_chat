import { create } from 'zustand'

/**
 * 「选择文字」弹窗：把单条消息的正文放进独立的选择区，
 * 选区和滚动都只在这条消息内，避免系统「全选」把会话标题、其他消息一起选上。
 */
type SelectTextState = {
  text: string | null
}

export const useSelectText = create<SelectTextState>(() => ({ text: null }))

export const openSelectText = (text: string) => useSelectText.setState({ text })

export const closeSelectText = () => useSelectText.setState({ text: null })
