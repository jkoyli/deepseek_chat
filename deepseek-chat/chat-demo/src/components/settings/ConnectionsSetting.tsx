import { useState } from 'react'
import clsx from 'clsx'
import { useTranslate } from '../../i18n/index.js'
import type { Connection } from '../../services/api/connections.js'
import {
  removeConnection,
  setDefaultConnection,
  useSettings,
} from '../../services/settings.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { showToast } from '../base/toastState.js'
import { ConnectionDialog } from './ConnectionDialog.js'
import styles from './Connections.module.css'

/** 设置里的「模型与接口」：多套服务商配置的增删改、默认连接选择 */
export const ConnectionsSetting = () => {
  const t = useTranslate()
  const connections = useSettings((state) => state.connections)
  const defaultConnectionId = useSettings((state) => state.defaultConnectionId)
  const [editing, setEditing] = useState<Connection | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Connection | null>(null)

  return (
    <>
      <div className={styles.modelSectionTitle}>{t('connectionsTitle')}</div>
      <p className={styles.hint}>{t('connectionsDescription')}</p>
      <div className={styles.list}>
        {connections.map((connection) => (
          <div
            key={connection.id}
            className={clsx(
              styles.item,
              connection.id === defaultConnectionId && styles.itemActive
            )}
          >
            <div className={styles.main}>
              <span className={styles.name}>
                {connection.name}
                {connection.id === defaultConnectionId ? (
                  <span className={styles.badge}>{t('connectionDefault')}</span>
                ) : null}
              </span>
              <span className={styles.meta}>
                {connection.model || t('connectionNoModel')} · {connection.baseUrl}
              </span>
            </div>
            <div className={styles.actions}>
              {connection.id !== defaultConnectionId ? (
                <Button
                  size="s"
                  variant="outlined"
                  onClick={() => setDefaultConnection(connection.id)}
                >
                  {t('connectionSetDefault')}
                </Button>
              ) : null}
              <Button size="s" variant="outlined" onClick={() => setEditing(connection)}>
                {t('connectionEdit')}
              </Button>
              <Button size="s" variant="dangerOutlined" onClick={() => setDeleting(connection)}>
                {t('delete')}
              </Button>
            </div>
          </div>
        ))}
        {connections.length === 0 ? <p className={styles.hint}>{t('modelPickerEmpty')}</p> : null}
      </div>
      <Button size="m" variant="outlined" onClick={() => setEditing('new')}>
        {t('connectionAdd')}
      </Button>
      {editing ? (
        <ConnectionDialog
          initial={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {deleting ? (
        <Modal
          title={t('connectionDeleteTitle')}
          onClose={() => setDeleting(null)}
          footer={
            <div className={styles.dialogFooter}>
              <Button size="m" variant="outlined" onClick={() => setDeleting(null)}>
                {t('cancel')}
              </Button>
              <Button
                size="m"
                variant="danger"
                onClick={() => {
                  removeConnection(deleting.id)
                  showToast({ key: 'connectionRemoved' })
                  setDeleting(null)
                }}
              >
                {t('delete')}
              </Button>
            </div>
          }
        >
          {t('connectionDeleteDescription')}
        </Modal>
      ) : null}
    </>
  )
}
