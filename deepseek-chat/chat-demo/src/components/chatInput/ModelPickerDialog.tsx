import clsx from 'clsx'
import { useTranslate } from '../../i18n/index.js'
import { getConnectionModel, useSettings } from '../../services/settings.js'
import { setDefaultTarget, setSessionModel, useSessionTarget } from '../../services/chat/store.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { openSettings } from '../settings/settingsDialogState.js'
import { closeModelPicker, useModelPicker } from './modelPickerState.js'
import styles from '../settings/Connections.module.css'

/**
 * 模型选择器：列出所有服务商及其模型。
 * 已有会话只改当前会话；新会话（sessionId 为 null）改默认模型，之后新会话继承。
 */
export const ModelPickerDialog = () => {
  const t = useTranslate()
  const open = useModelPicker((state) => state.open)
  const sessionId = useModelPicker((state) => state.sessionId)
  const connections = useSettings((state) => state.connections)
  const defaultConnectionId = useSettings((state) => state.defaultConnectionId)
  const current = useSessionTarget(sessionId)

  if (!open) {
    return null
  }

  const pick = (connectionId: string, model: string) => {
    if (sessionId) {
      setSessionModel(sessionId, connectionId, model)
    } else {
      setDefaultTarget(connectionId, model)
    }
    closeModelPicker()
  }

  return (
    <Modal
      title={t('modelPickerTitle')}
      closable
      onClose={closeModelPicker}
      className={styles.dialog}
      footer={
        <div className={styles.dialogFooter}>
          <Button
            size="m"
            variant="outlined"
            onClick={() => {
              closeModelPicker()
              openSettings('connections')
            }}
          >
            {t('modelPickerManage')}
          </Button>
        </div>
      }
    >
      <p className={styles.hint}>
        {sessionId ? t('modelPickerSessionHint') : t('modelPickerDefaultHint')}
      </p>
      {connections.length === 0 ? <p className={styles.hint}>{t('modelPickerEmpty')}</p> : null}
      {connections.map((connection) => {
        const models =
          connection.models.length > 0
            ? connection.models
            : connection.model
              ? [connection.model]
              : []
        return (
          <div key={connection.id} className={styles.modelSection}>
            <div className={styles.modelSectionTitle}>
              {connection.name}
              {connection.id === defaultConnectionId ? (
                <span className={styles.badge}>{t('connectionDefault')}</span>
              ) : null}
            </div>
            <div className={styles.modelChipList}>
              {models.map((model) => {
                const active = current?.connection.id === connection.id && current.model === model
                return (
                  <button
                    key={model}
                    type="button"
                    className={clsx(styles.modelOption, active && styles.modelOptionActive)}
                    onClick={() => pick(connection.id, model)}
                  >
                    {model}
                  </button>
                )
              })}
              {models.length === 0 ? (
                <span className={styles.meta}>{t('connectionNoModel')}</span>
              ) : null}
            </div>
          </div>
        )
      })}
      {current ? (
        <p className={styles.hint}>
          {t('modelCurrent')}: {current.connection.name} · {current.model || getConnectionModel(current.connection)}
        </p>
      ) : null}
    </Modal>
  )
}
