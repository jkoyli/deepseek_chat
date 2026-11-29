import { Capacitor, registerPlugin } from '@capacitor/core'

/**
 * 应用内更新通道（仅 APK 版可用）。
 *
 * - 检查更新：原生 HTTP 读取电脑上的 update.json（不受 WebView 混合内容限制）
 * - 下载安装：原生下载 APK，校验 SHA256 与包名后调起系统安装器
 * - 只要签名一致，Android 会原地覆盖升级，**保留全部数据**
 *
 * 网页版（浏览器）没有原生插件，isNativeApp() 返回 false，界面会提示改用刷新页面。
 */

export type UpdateManifest = {
  versionName: string
  versionCode: number
  /** APK 的绝对地址 */
  apkUrl: string
  sha256: string
  size?: number
  notes?: string
  publishedAt?: number
}

export type DownloadProgress = { received: number; total: number }

export type AppUpdaterPlugin = {
  getVersion(): Promise<{ versionName: string; versionCode: number; packageName: string }>
  canInstall(): Promise<{ allowed: boolean }>
  openInstallSettings(): Promise<void>
  /** 打开本应用的系统设置页（权限被拒后手动开启） */
  openAppSettings(): Promise<void>
  fetchJson(options: { url: string }): Promise<{ body: string }>
  downloadAndInstall(options: {
    url: string
    sha256?: string
  }): Promise<{ status: string; versionName?: string }>
  addListener(
    event: 'downloadProgress',
    listener: (progress: DownloadProgress) => void
  ): Promise<{ remove: () => void }>
}

const AppUpdater = registerPlugin<AppUpdaterPlugin>('AppUpdater')

/** 是否运行在 APK 内（有原生插件可用） */
export const isNativeApp = (): boolean => Capacitor.isNativePlatform()

export const getCurrentVersion = () => AppUpdater.getVersion()

export const canInstallPackages = () => AppUpdater.canInstall()

export const openInstallSettings = () => AppUpdater.openInstallSettings()

/** 打开本应用的系统设置页（麦克风等权限被拒后引导用户去开启） */
export const openAppSettings = () => AppUpdater.openAppSettings()

export const onDownloadProgress = (
  listener: (progress: DownloadProgress) => void
): Promise<{ remove: () => void }> => AppUpdater.addListener('downloadProgress', listener)

/** 用户填的地址 -> 规范的 base URL；空串表示未填 */
export const normalizeBaseUrl = (input: string): string => {
  const value = input.trim()
  if (!value) {
    return ''
  }
  const withScheme = /^https?:\/\//i.test(value) ? value : `http://${value}`
  return withScheme.replace(/\/+$/, '')
}

/** 读取电脑上的更新清单 */
export const checkForUpdate = async (baseUrl: string): Promise<UpdateManifest> => {
  const base = normalizeBaseUrl(baseUrl)
  if (!base) {
    throw new Error('请先填写电脑地址')
  }
  const { body } = await AppUpdater.fetchJson({ url: `${base}/update.json` })
  const data = JSON.parse(body) as Partial<UpdateManifest> & { apkPath?: string }
  if (typeof data.versionCode !== 'number') {
    throw new Error('更新清单格式不正确（缺少 versionCode）')
  }
  const apkUrl =
    data.apkUrl ?? (data.apkPath ? `${base}/${String(data.apkPath).replace(/^\/+/, '')}` : '')
  if (!apkUrl) {
    throw new Error('更新清单缺少 APK 地址')
  }
  return {
    versionName: data.versionName ?? String(data.versionCode),
    versionCode: data.versionCode,
    apkUrl,
    sha256: data.sha256 ?? '',
    size: data.size,
    notes: data.notes,
    publishedAt: data.publishedAt,
  }
}

/** 下载并调起系统安装器 */
export const downloadAndInstall = (manifest: UpdateManifest) =>
  AppUpdater.downloadAndInstall({ url: manifest.apkUrl, sha256: manifest.sha256 })

/** 保存/读取电脑地址 */
const BASE_KEY = 'chat-demo:update-base'

export const readSavedBase = (): string => {
  try {
    return localStorage.getItem(BASE_KEY) ?? ''
  } catch {
    return ''
  }
}

export const saveBase = (value: string) => {
  try {
    localStorage.setItem(BASE_KEY, value)
  } catch {
    // 存储不可用时忽略
  }
}
