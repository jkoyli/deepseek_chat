import { create } from 'zustand'
import { hasConfiguredConnection } from '../../services/settings.js'

/** 设置弹窗的分组：通用设置 / 模型与接口 / 数据管理 / 应用更新 */
export type SettingsSection = 'general' | 'connections' | 'data' | 'update'

/** 设置弹窗：侧边栏底部、没有可用连接时的操作与 401 提示都可以打开；section 为打开时选中的分组 */
export const useSettingsDialog = create(() => ({
  open: false,
  section: 'general' as SettingsSection,
}))

export const openSettings = (section: SettingsSection) =>
  useSettingsDialog.setState({ open: true, section })

export const closeSettings = () => useSettingsDialog.setState({ open: false })

/** 没有可用的服务商连接时打开设置并选中「模型与接口」，返回是否已有可用连接 */
export const ensureConnection = () => {
  if (hasConfiguredConnection()) {
    return true
  }
  openSettings('connections')
  return false
}
