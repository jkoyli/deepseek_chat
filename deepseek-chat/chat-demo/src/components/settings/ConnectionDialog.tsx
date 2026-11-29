import { useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import {
  detectConnection,
  fetchModels,
  findPresetByName,
  normalizeBaseUrl,
  PROVIDER_PRESETS,
  type Connection,
  type ConnectionKind,
} from '../../services/api/connections.js'
import { saveConnection } from '../../services/settings.js'
import { createId } from '../../utils/id.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { Select } from '../base/Select.js'
import { showToast } from '../base/toastState.js'
import styles from './Connections.module.css'

const KIND_OPTIONS: { value: ConnectionKind; labelKey: string }[] = [
  { value: 'deepseek', labelKey: 'connectionKindDeepseek' },
  { value: 'openai', labelKey: 'connectionKindOpenai' },
  { value: 'anthropic', labelKey: 'connectionKindAnthropic' },
  { value: 'gemini', labelKey: 'connectionKindGemini' },
]

const presetFor = (kind: ConnectionKind) => PROVIDER_PRESETS.find((item) => item.kind === kind)

const buildPresetForm = (): Connection => {
  const preset = presetFor('deepseek') ?? PROVIDER_PRESETS[0]
  return {
    id: '',
    kind: preset.kind,
    name: preset.name,
    baseUrl: preset.baseUrl,
    apiKey: '',
    models: [...preset.models],
    model: preset.models[0] ?? '',
  }
}

/** 新建 / 编辑一个服务商连接：支持自动探测、测试连接、拉取模型、手填模型 */
export const ConnectionDialog = ({
  initial,
  onClose,
}: {
  initial: Connection | null
  onClose: () => void
}) => {
  const t = useTranslate()
  const [form, setForm] = useState<Connection>(() => initial ?? buildPresetForm())
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null)
  const [busy, setBusy] = useState<'detect' | 'test' | null>(null)

  const update = (patch: Partial<Connection>) => setForm((current) => ({ ...current, ...patch }))

  const pickKind = (kind: ConnectionKind) => {
    const preset = presetFor(kind)
    update({
      kind,
      name: preset?.name ?? form.name,
      baseUrl: preset?.baseUrl ?? form.baseUrl,
      models: preset ? [...preset.models] : [],
      model: preset?.models[0] ?? '',
    })
  }

  const autoDetect = async () => {
    if (!form.apiKey.trim()) {
      setStatus({ text: t('connectionNoKey'), error: true })
      return
    }
    setBusy('detect')
    setStatus({ text: t('connectionDetecting') })
    try {
      const detected = await detectConnection(form.apiKey)
      update({
        kind: detected.kind,
        name: detected.name,
        baseUrl: detected.baseUrl,
        models: detected.models,
        model: detected.models[0] ?? '',
      })
      setStatus({ text: t('connectionDetected', { name: detected.name }) })
    } catch (error) {
      setStatus({
        text: t('connectionDetectFailed', {
          message: error instanceof Error ? error.message : String(error),
        }),
        error: true,
      })
    } finally {
      setBusy(null)
    }
  }

  const testConnection = async () => {
    if (!form.baseUrl.trim() || !form.apiKey.trim()) {
      setStatus({ text: t('connectionNeedFields'), error: true })
      return
    }
    setBusy('test')
    setStatus({ text: t('connectionTesting') })
    try {
      const models = await fetchModels({
        ...form,
        baseUrl: normalizeBaseUrl(form.kind, form.baseUrl),
      })
      update({ models, model: form.model && models.includes(form.model) ? form.model : (models[0] ?? form.model) })
      setStatus({ text: t('connectionTestOk', { count: models.length }) })
    } catch (error) {
      setStatus({
        text: t('connectionTestFailed', {
          message: error instanceof Error ? error.message : String(error),
        }),
        error: true,
      })
    } finally {
      setBusy(null)
    }
  }

  const save = () => {
    const name = form.name.trim()
    const baseUrl = normalizeBaseUrl(form.kind, form.baseUrl)
    const apiKey = form.apiKey.trim()
    const model = form.model.trim()
    if (!name || !baseUrl || !apiKey) {
      setStatus({ text: t('connectionNeedFields'), error: true })
      return
    }
    saveConnection({
      ...form,
      id: form.id || createId(),
      name,
      baseUrl,
      apiKey,
      model: model || form.models[0] || '',
      models: form.models,
    })
    showToast({ key: 'connectionSaved' })
    onClose()
  }

  return (
    <Modal
      title={initial ? t('connectionEdit') : t('connectionAdd')}
      closable
      onClose={onClose}
      className={styles.dialog}
      footer={
        <div className={styles.dialogFooter}>
          <Button size="m" variant="outlined" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button size="m" onClick={save}>
            {t('confirm')}
          </Button>
        </div>
      }
    >
      <div className={styles.form}>
        <p className={styles.hint}>{t('connectionAutoDetectHint')}</p>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>{t('connectionApiKey')}</span>
          <div className={styles.row}>
            <input
              className={styles.input}
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={form.apiKey}
              placeholder="sk-..."
              onChange={(event) => update({ apiKey: event.target.value })}
            />
            <Button size="m" variant="outlined" disabled={busy !== null} onClick={() => void autoDetect()}>
              {busy === 'detect' ? t('connectionDetecting') : t('connectionAutoDetect')}
            </Button>
          </div>
        </div>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>{t('connectionKind')}</span>
          <Select
            value={form.kind}
            options={KIND_OPTIONS.map((item) => ({
              value: item.value,
              label: t(item.labelKey as never),
            }))}
            onChange={pickKind}
            ariaLabel={t('connectionKind')}
            className={styles.kindSelect}
          />
        </div>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{t('connectionName')}</span>
          <input
            className={styles.input}
            value={form.name}
            onChange={(event) => update({ name: event.target.value })}
            placeholder={presetFor(form.kind)?.name ?? ''}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{t('connectionBaseUrl')}</span>
          <input
            className={styles.input}
            value={form.baseUrl}
            spellCheck={false}
            onChange={(event) => update({ baseUrl: event.target.value })}
            placeholder={findPresetByName(form.name)?.baseUrlHint ?? 'https://api.example.com/v1'}
          />
        </label>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>{t('connectionModel')}</span>
          <div className={styles.row}>
            <input
              className={styles.input}
              list="connection-model-options"
              value={form.model}
              onChange={(event) => update({ model: event.target.value })}
              placeholder={t('connectionModelPlaceholder')}
            />
            <datalist id="connection-model-options">
              {form.models.map((model) => (
                <option key={model} value={model} />
              ))}
            </datalist>
            <Button
              size="m"
              variant="outlined"
              disabled={busy !== null}
              onClick={() => void testConnection()}
            >
              {busy === 'test' ? t('connectionTesting') : t('connectionRefreshModels')}
            </Button>
          </div>
        </div>
        {status ? (
          <div className={status.error ? `${styles.status} ${styles.statusError}` : styles.status}>
            {status.text}
          </div>
        ) : null}
      </div>
    </Modal>
  )
}
