import clsx from 'clsx'
import { memo, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import {
  IconEditOutline16,
  IconEllipsisOutline16,
  IconThinkOutline16,
  IconTrashOutline16,
} from '../base/icons.js'
import {
  loadSessionForModelPicker,
  renameSession,
  selectSession,
} from '../../services/chat/store.js'
import { useSettings } from '../../services/settings.js'
import type { SessionSummary } from '../../services/chat/types.js'
import { IconButton } from '../base/IconButton.js'
import { Menu } from '../base/Menu.js'
import { openModelPicker } from '../chatInput/modelPickerState.js'
import { closeMobileSider } from './mobileSiderState.js'
import styles from './SessionItem.module.css'

export const SessionItem = memo(function SessionItem({
  session,
  active,
  onDelete,
}: {
  session: SessionSummary
  active: boolean
  onDelete: () => void
}) {
  const t = useTranslate()
  const [editing, setEditing] = useState(false)
  const connections = useSettings((state) => state.connections)
  const displayTitle = session.title || t('untitledChat')
  // 会话列表只有摘要：有模型快照就显示「服务商 · 模型」，否则提示跟随默认
  const connectionName = session.model
    ? connections.find((item) => item.id === session.model?.connectionId)?.name
    : undefined
  const modelLabel = session.model
    ? `${connectionName ? `${connectionName} · ` : ''}${session.model.model || t('sessionItemMenuModelDefault')}`
    : t('sessionItemMenuModelDefault')

  const openModel = () => {
    closeMobileSider()
    selectSession(session.id)
    void loadSessionForModelPicker(session.id).then(() => openModelPicker(session.id))
  }

  if (editing) {
    const finish = (title: string) => {
      setEditing(false)
      if (title.trim() && title.trim() !== displayTitle) {
        renameSession(session.id, title.trim())
      }
    }
    return (
      <input
        className={styles.renameInput}
        defaultValue={displayTitle}
        autoFocus
        onFocus={(event) => event.target.select()}
        onBlur={(event) => finish(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            finish(event.currentTarget.value)
          } else if (event.key === 'Escape') {
            setEditing(false)
          }
        }}
      />
    )
  }

  return (
    <div
      className={clsx(styles.item, active && styles.active)}
      onClick={() => {
        selectSession(session.id)
        closeMobileSider()
      }}
    >
      <div className={styles.title}>{displayTitle}</div>
      <div className={styles.action} onClick={(event) => event.stopPropagation()}>
        <Menu
          options={[
            {
              key: 'model',
              label: t('sessionItemMenuModelOption', { model: modelLabel }),
              icon: <IconThinkOutline16 />,
              onSelect: openModel,
            },
            {
              key: 'rename',
              label: t('sessionItemMenuRenameOption'),
              icon: <IconEditOutline16 />,
              onSelect: () => setEditing(true),
            },
            {
              key: 'delete',
              label: t('delete'),
              icon: <IconTrashOutline16 />,
              danger: true,
              onSelect: onDelete,
            },
          ]}
        >
          {({ toggle }) => (
            <IconButton icon={<IconEllipsisOutline16 />} aria-label={t('more')} onClick={toggle} />
          )}
        </Menu>
      </div>
    </div>
  )
})
