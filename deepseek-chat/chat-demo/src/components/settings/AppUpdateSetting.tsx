import { useEffect, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { Button } from '../base/Button.js'
import { showToast } from '../base/toastState.js'
import {
  canInstallPackages,
  checkForUpdate,
  downloadAndInstall,
  getCurrentVersion,
  isNativeApp,
  normalizeBaseUrl,
  onDownloadProgress,
  openInstallSettings,
  readSavedBase,
  saveBase,
  type UpdateManifest,
} from '../../services/nativeUpdate.js'
import styles from './AppUpdateSetting.module.css'

type Status = 'idle' | 'checking' | 'latest' | 'available' | 'installing' | 'error'

/** 设置 →「应用更新」：仅 APK 版可用，从局域网上的电脑拉取新版本并原地覆盖安装 */
export const AppUpdateSetting = () => {
  const t = useTranslate()
  const native = isNativeApp()
  const [version, setVersion] = useState<{ versionName: string; versionCode: number } | null>(null)
  const [base, setBase] = useState(() => readSavedBase())
  const [status, setStatus] = useState<Status>('idle')
  const [manifest, setManifest] = useState<UpdateManifest | null>(null)
  const [error, setError] = useState('')
  const [allowed, setAllowed] = useState(true)
  const [percent, setPercent] = useState<number | null>(null)

  useEffect(() => {
    if (!native) {
      return
    }
    void getCurrentVersion()
      .then((info) => setVersion({ versionName: info.versionName, versionCode: info.versionCode }))
      .catch(() => undefined)
    void canInstallPackages()
      .then((result) => setAllowed(result.allowed))
      .catch(() => undefined)
  }, [native])

  useEffect(() => {
    if (!native) {
      return
    }
    let remove: (() => void) | undefined
    void onDownloadProgress(({ received, total }) => {
      if (total > 0) {
        setPercent(Math.min(99, Math.round((received / total) * 100)))
      }
    })
      .then((handle) => {
        remove = handle.remove
      })
      .catch(() => undefined)
    return () => remove?.()
  }, [native])

  const check = async () => {
    const normalized = normalizeBaseUrl(base)
    if (!normalized) {
      setError(t('updateNeedAddress'))
      setStatus('error')
      return
    }
    saveBase(normalized)
    setStatus('checking')
    setError('')
    setManifest(null)
    try {
      const found = await checkForUpdate(normalized)
      const info = await getCurrentVersion()
      setVersion({ versionName: info.versionName, versionCode: info.versionCode })
      // 用户可能刚在系统设置里授过权再回来，这里顺带刷新一次安装权限状态
      await canInstallPackages()
        .then((result) => setAllowed(result.allowed))
        .catch(() => undefined)
      if (found.versionCode > info.versionCode) {
        setManifest(found)
        setStatus('available')
      } else {
        setStatus('latest')
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      setStatus('error')
    }
  }

  const install = async () => {
    if (!manifest) {
      return
    }
    setStatus('installing')
    setPercent(0)
    setError('')
    try {
      await downloadAndInstall(manifest)
      showToast(t('updateInstallerOpened'))
      setPercent(null)
      setStatus('available')
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause)
      setError(message)
      setPercent(null)
      setStatus('error')
      if (message.includes('允许安装未知应用')) {
        setAllowed(false)
      }
    }
  }

  const grant = async () => {
    try {
      await openInstallSettings()
    } catch {
      // 授权页打不开时靠系统设置手动允许
    }
  }

  if (!native) {
    return (
      <div className={styles.section}>
        <div className={styles.heading}>{t('updateTitle')}</div>
        <p className={styles.hint}>{t('updateWebHint')}</p>
      </div>
    )
  }

  return (
    <div className={styles.section}>
      <div className={styles.heading}>{t('updateTitle')}</div>

      <div className={styles.row}>
        <span className={styles.label}>{t('updateCurrentVersion')}</span>
        <span className={styles.value}>
          {version ? `v${version.versionName} (${version.versionCode})` : '…'}
        </span>
      </div>

      <div className={styles.row}>
        <span className={styles.label}>{t('updatePcAddress')}</span>
        <input
          className={styles.input}
          value={base}
          placeholder="192.168.1.5:8092"
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(event) => setBase(event.target.value)}
        />
      </div>
      <p className={styles.hint}>{t('updatePcAddressHint')}</p>

      <div className={styles.actions}>
        <Button
          variant="outlined"
          size="m"
          disabled={status === 'checking' || status === 'installing'}
          onClick={() => void check()}
        >
          {status === 'checking' ? t('updateChecking') : t('updateCheck')}
        </Button>

        {status === 'available' && manifest ? (
          allowed ? (
            <Button
              size="m"
              disabled={percent !== null}
              onClick={() => void install()}
            >
              {percent === null
                ? t('updateDownloadInstall')
                : t('updateInstalling', { percent })}
            </Button>
          ) : (
            <Button size="m" onClick={() => void grant()}>
              {t('updateGrant')}
            </Button>
          )
        ) : null}
      </div>

      {status === 'latest' ? (
        <p className={styles.ok}>{t('updateLatest')}</p>
      ) : null}

      {status === 'available' && manifest ? (
        <div className={styles.available}>
          <p className={styles.ok}>
            {t('updateAvailable', { version: manifest.versionName })}
          </p>
          {manifest.notes ? <p className={styles.notes}>{manifest.notes}</p> : null}
          {!allowed ? <p className={styles.warn}>{t('updateNeedPermission')}</p> : null}
          <p className={styles.hint}>{t('updateNativeHint')}</p>
        </div>
      ) : null}

      {status === 'error' && error ? (
        <p className={styles.error}>{t('updateFailed', { message: error })}</p>
      ) : null}
    </div>
  )
}
