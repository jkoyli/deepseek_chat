import { useEffect, useRef } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { showToast } from '../base/toastState.js'
import { copyText } from '../../utils/clipboard.js'
import { closeSelectText, useSelectText } from './selectTextState.js'
import styles from './SelectTextDialog.module.css'

/**
 * 单条消息的「选择文字」弹窗。
 * 用只读 textarea 承载正文：拖选、自动滚动都是原生行为，超过一屏也能准确选；
 * 不选就直接复制全部。
 */
export const SelectTextDialog = () => {
  const t = useTranslate()
  const text = useSelectText((state) => state.text)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (text === null) {
      return
    }
    // 打开后把焦点放到文本区，方便直接拖选
    const timer = setTimeout(() => textareaRef.current?.focus({ preventScroll: true }), 50)
    return () => clearTimeout(timer)
  }, [text])

  if (text === null) {
    return null
  }

  const copy = async (value: string) => {
    if (!(await copyText(value))) {
      showToast({ key: 'copyFailed' })
      return
    }
    closeSelectText()
  }

  const copySelected = () => {
    const element = textareaRef.current
    const start = element?.selectionStart ?? 0
    const end = element?.selectionEnd ?? 0
    void copy(start !== end ? text.slice(start, end) : text)
  }

  return (
    <Modal
      title={t('selectText')}
      closable
      onClose={closeSelectText}
      className={styles.dialog}
      mainClassName={styles.main}
      footer={
        <>
          <Button size="s" variant="outlined" onClick={() => void copy(text)}>
            {t('copyAll')}
          </Button>
          <Button size="s" onClick={copySelected}>
            {t('copySelection')}
          </Button>
        </>
      }
    >
      <p className={styles.hint}>{t('selectTextHint')}</p>
      <textarea ref={textareaRef} className={styles.text} readOnly value={text} />
    </Modal>
  )
}
