import clsx from 'clsx'
import { useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import {
  deletePersona,
  setDefaultPersona,
  toSessionPersona,
  upsertPersona,
  usePersonas,
  type SessionPersona,
} from '../../services/persona.js'
import { setSessionPersona } from '../../services/chat/store.js'
import { showToast } from '../base/toastState.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import styles from './PersonaDialog.module.css'

/**
 * 人设编辑弹窗。
 * - sessionId 为 null 时编辑「新会话默认人设」，保存后立即对之后新建的会话生效。
 * - 传入 sessionId 时编辑该会话的人设快照，并可选同时设为以后新会话的默认。
 */
export const PersonaDialog = ({
  sessionId,
  initial,
  onClose,
}: {
  sessionId: string | null
  initial: SessionPersona | null
  onClose: () => void
}) => {
  const t = useTranslate()
  const personas = usePersonas((state) => state.personas)
  const defaultId = usePersonas((state) => state.defaultId)
  const [name, setName] = useState(initial?.name ?? '')
  const [prompt, setPrompt] = useState(initial?.prompt ?? '')
  const [presetId, setPresetId] = useState('')
  const [asDefault, setAsDefault] = useState(sessionId === null)

  const applyPreset = (id: string) => {
    setPresetId(id)
    const persona = personas.find((item) => item.id === id)
    setName(persona?.name ?? '')
    setPrompt(persona?.prompt ?? '')
  }

  const apply = () => {
    if (!prompt.trim()) {
      showToast(t('personaEmptyPrompt'))
      return
    }
    const persona = upsertPersona({ name, prompt })
    if (!persona) {
      return
    }
    if (sessionId === null) {
      setDefaultPersona(persona.id)
    } else {
      setSessionPersona(sessionId, toSessionPersona(persona))
      if (asDefault) {
        setDefaultPersona(persona.id)
      }
    }
    showToast(t('personaSaved'))
    onClose()
  }

  const clear = () => {
    if (sessionId === null) {
      setDefaultPersona(null)
    } else {
      setSessionPersona(sessionId, null)
    }
    showToast(t('personaCleared'))
    onClose()
  }

  const removePreset = () => {
    if (!presetId) {
      return
    }
    deletePersona(presetId)
    setPresetId('')
    setName('')
    setPrompt('')
  }

  return (
    <Modal
      title={t('personaDialogTitle')}
      closable
      onClose={onClose}
      footer={
        <>
          <Button variant="outlined" size="m" onClick={clear}>
            {t('personaClear')}
          </Button>
          <Button size="m" onClick={apply}>
            {sessionId === null ? t('personaApplyNewChat') : t('personaApplyCurrent')}
          </Button>
        </>
      }
    >
      <div className={styles.body}>
        <p className={styles.desc}>{t('personaDialogDesc')}</p>

        {personas.length > 0 ? (
          <label className={styles.field}>
            <span className={styles.fieldLabel}>{t('personaPreset')}</span>
            <select
              className={styles.select}
              value={presetId}
              onChange={(event) => applyPreset(event.target.value)}
            >
              <option value="">{t('personaPresetNone')}</option>
              {personas.map((persona) => (
                <option key={persona.id} value={persona.id}>
                  {persona.id === defaultId
                    ? `${persona.name} (${t('personaDefaultTag')})`
                    : persona.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <label className={styles.field}>
          <span className={styles.fieldLabel}>{t('personaName')}</span>
          <input
            className={styles.input}
            value={name}
            placeholder={t('personaNamePlaceholder')}
            onChange={(event) => setName(event.target.value)}
          />
        </label>

        <label className={clsx(styles.field, styles.grow)}>
          <span className={styles.fieldLabel}>{t('personaPrompt')}</span>
          <textarea
            className={styles.textarea}
            rows={7}
            value={prompt}
            placeholder={t('personaPromptPlaceholder')}
            onChange={(event) => setPrompt(event.target.value)}
          />
        </label>

        {sessionId !== null ? (
          <label className={styles.checkbox}>
            <input
              type="checkbox"
              checked={asDefault}
              onChange={(event) => setAsDefault(event.target.checked)}
            />
            <span>{t('personaAsDefault')}</span>
          </label>
        ) : null}

        {presetId ? (
          <div className={styles.actions}>
            <Button variant="dangerOutlined" size="s" onClick={removePreset}>
              {t('personaDelete')}
            </Button>
          </div>
        ) : null}
      </div>
    </Modal>
  )
}
