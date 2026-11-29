import clsx from 'clsx'
import { useTranslate } from '../../i18n/index.js'
import type { SessionPersona } from '../../services/persona.js'
import { IconChevronDownOutline14 } from '../base/icons.js'
import styles from './PersonaBar.module.css'

/**
 * 输入框上方的人设入口：显示当前会话（或新会话默认）的人设，点击打开编辑弹窗。
 * 未设置时用虚线弱化样式，提示可以点开设置。
 */
export const PersonaBar = ({
  persona,
  onClick,
  disabled = false,
}: {
  persona: SessionPersona | null
  onClick: () => void
  disabled?: boolean
}) => {
  const t = useTranslate()
  return (
    <button
      type="button"
      className={clsx(styles.bar, persona ? styles.active : styles.empty)}
      disabled={disabled}
      aria-label={persona ? `${t('persona')}: ${persona.name}` : t('personaUnset')}
      onClick={onClick}
    >
      <span className={styles.label}>{t('persona')}</span>
      <span className={styles.name}>{persona ? persona.name : t('personaUnset')}</span>
      {persona ? <span className={styles.hint}>{t('personaSetHint')}</span> : null}
      <span className={styles.chevron} aria-hidden>
        <IconChevronDownOutline14 />
      </span>
    </button>
  )
}
