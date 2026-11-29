import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

/**
 * 保存文件（导出聊天记录等）。
 *
 * - 浏览器：沿用 <a download> 下载。
 * - APK：写入应用缓存目录，再调系统分享面板（可存到「文件」、发微信/网盘等）。
 *   WebView 不处理 a.download，所以必须走原生。
 */

export type SaveResult = 'downloaded' | 'shared'

const blobToBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result ?? '')
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.onerror = () => reject(reader.error ?? new Error('读取文件失败'))
    reader.readAsDataURL(blob)
  })

const downloadInBrowser = (name: string, blob: Blob) => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export const isNativeRuntime = (): boolean => Capacitor.isNativePlatform()

/**
 * 保存或分享一个文件。
 * @param options.dialogTitle APK 内分享面板的标题
 */
export const saveOrShareFile = async ({
  name,
  blob,
  dialogTitle,
}: {
  name: string
  blob: Blob
  dialogTitle?: string
}): Promise<SaveResult> => {
  if (!isNativeRuntime()) {
    downloadInBrowser(name, blob)
    return 'downloaded'
  }

  const data = await blobToBase64(blob)
  await Filesystem.writeFile({
    path: name,
    data,
    directory: Directory.Cache,
    recursive: true,
  })
  const { uri } = await Filesystem.getUri({ directory: Directory.Cache, path: name })
  await Share.share({
    title: name,
    url: uri,
    ...(dialogTitle ? { dialogTitle } : {}),
  })
  return 'shared'
}
