import clsx from 'clsx'
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  IconGlobeLanguageOutline14,
  IconPaperclipOutline16,
  IconSendOutline16,
  IconStopFill16,
  IconThinkOutline14,
} from '../base/icons.js'
import { setEffort, setSearch, setThinking, useSettings } from '../../services/settings.js'
import type { ThinkingEffort } from '../../services/settings.js'
import { getCapabilities } from '../../services/api/connections.js'
import { useIsMobile } from '../../app/viewport.js'
import {
  sendMessage,
  stopReply,
  useChatStore,
  useSessionTarget,
} from '../../services/chat/store.js'
import {
  addDraftFiles,
  EMPTY_DRAFT,
  getDraft,
  prepareDraftMessage,
  removeDraftAttachment,
  retryDraftAttachment,
  setDraftText,
  useDrafts,
} from '../../services/chat/drafts.js'
import { stopReadAloud } from '../../services/speech/readAloud.js'
import { IconButton } from '../base/IconButton.js'
import { Tooltip } from '../base/Tooltip.js'
import { ensureConnection } from '../settings/settingsDialogState.js'
import { DragMask, useFileDrop } from './DragMask.js'
import { showToast } from '../base/toastState.js'
import { ACCEPT, isImage, resolveMimeType, useUploads } from '../../services/attachments.js'
import { DraftAttachments } from './DraftAttachments.js'
import { useVoiceInput } from './useVoiceInput.js'
import { VoiceButton } from './VoiceButton.js'
import { Spectrum } from './Spectrum.js'
import { PersonaBar } from '../persona/PersonaBar.js'
import { PersonaDialog } from '../persona/PersonaDialog.js'
import { usePersonas } from '../../services/persona.js'
import { useTranslate } from '../../i18n/index.js'
import { isNativeApp, openAppSettings } from '../../services/nativeUpdate.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import styles from './ChatInput.module.css'

/** 输入框：自适应高度的文本框 + 文件 + 深度思考与智能搜索开关 + 语音输入 + 发送 / 停止 */
export const ChatInput = memo(function ChatInput({ sessionId }: { sessionId: string | null }) {
  // 切换目标时释放录音、转写和 DOM 状态；文字与附件由草稿服务保留。
  return <Input key={sessionId === null ? 'new' : `session:${sessionId}`} sessionId={sessionId} />
})

const Input = ({ sessionId }: { sessionId: string | null }) => {
  const t = useTranslate()
  const draft = useDrafts((state) => state.drafts.get(sessionId) ?? EMPTY_DRAFT)
  const { text, attachments } = draft
  const setText = (value: string) => setDraftText(sessionId, value)
  // 当前会话使用的服务商 + 模型，以及它支持的能力（思考/联网/文件/语音）
  const target = useSessionTarget(sessionId)
  const capabilities = target ? getCapabilities(target.connection.kind, target.model) : null
  const requireUpload = capabilities?.documentFiles ?? false
  const draftReady = useUploads(
    (state) => prepareDraftMessage(draft, state.tasks, requireUpload) !== null
  )
  const streaming = useChatStore(
    (state) => sessionId !== null && Object.hasOwn(state.streaming, sessionId)
  )
  const thinking = useSettings((state) => state.thinking)
  const effort = useSettings((state) => state.effort)
  // 人设：新会话看默认人设，已有会话看自己的快照
  const session = useChatStore((state) =>
    sessionId === null ? undefined : state.sessionCache[sessionId]
  )
  const defaultPersona = usePersonas(
    (state) => state.personas.find((item) => item.id === state.defaultId) ?? null
  )
  const persona =
    sessionId === null
      ? defaultPersona
        ? { name: defaultPersona.name, prompt: defaultPersona.prompt }
        : null
      : (session?.persona ?? null)
  const [personaOpen, setPersonaOpen] = useState(false)
  const importingHistory = useChatStore((state) => state.importingHistory)
  const isMobile = useIsMobile()
  const search = useSettings((state) => state.search)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const togglesRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const toggles = togglesRef.current
    if (!toggles) {
      return
    }

    const updateLabels = () => {
      toggles.classList.remove(styles.collapsedToggles)
      toggles.classList.toggle(styles.collapsedToggles, toggles.scrollWidth > toggles.clientWidth)
    }

    updateLabels()
    const observer = new ResizeObserver(updateLabels)
    observer.observe(toggles)
    return () => observer.disconnect()
  }, [t])

  const acceptFiles = (files: File[]) => {
    if (files.length === 0 || useChatStore.getState().importingHistory || !ensureConnection()) {
      return
    }
    // 非 DeepSeek 服务商只支持内联图片；文档附件先过滤掉并提示
    const accepted = requireUpload
      ? files
      : files.filter((file) => isImage(resolveMimeType(file)))
    if (accepted.length === 0) {
      showToast({ key: 'uploadImagesOnly' })
      return
    }
    if (accepted.length !== files.length) {
      showToast({ key: 'uploadImagesOnly' })
    }
    const error = addDraftFiles(sessionId, accepted, requireUpload ? (target?.connection ?? null) : null)
    if (error) {
      showToast(error)
    }
  }
  const retryFile = useCallback(
    (id: string) => {
      if (!useChatStore.getState().importingHistory && ensureConnection()) {
        retryDraftAttachment(sessionId, id, requireUpload ? (target?.connection ?? null) : null)
      }
    },
    [sessionId, requireUpload, target]
  )
  const removeFile = useCallback(
    (id: string) => {
      if (!useChatStore.getState().importingHistory) {
        removeDraftAttachment(sessionId, id)
      }
    },
    [sessionId]
  )
  const dragging = useFileDrop(acceptFiles)

  /** 转写结果插入到光标处，并把光标移到插入内容之后 */
  const voice = useVoiceInput((transcript) => {
    const textarea = textareaRef.current
    const current = getDraft(sessionId).text
    const start = textarea?.selectionStart ?? current.length
    const end = textarea?.selectionEnd ?? current.length
    setText(current.slice(0, start) + transcript + current.slice(end))
    requestAnimationFrame(() => {
      textarea?.focus({ preventScroll: true })
      textarea?.setSelectionRange(start + transcript.length, start + transcript.length)
    })
  })

  // 欢迎页导入后会话 ID 不变，不能依赖卸载取消语音；订阅开始事件也覆盖快速完成的导入。
  const cancelVoice = voice.cancel
  useEffect(
    () =>
      useChatStore.subscribe((state, previous) => {
        if (state.importingHistory && !previous.importingHistory) {
          cancelVoice()
        }
      }),
    [cancelVoice]
  )

  // 移动端录音时用频谱替代输入框内容
  const recording = voice.status === 'recording'

  // 排队、上传中或上传失败的附件都留在输入框，全部上传成功后才能发送
  const canSend = !importingHistory && !streaming && voice.status === 'idle' && draftReady

  const send = () => {
    if (
      useChatStore.getState().importingHistory ||
      voice.status !== 'idle' ||
      !prepareDraftMessage(getDraft(sessionId), useUploads.getState().tasks, requireUpload)
    ) {
      return
    }
    // 文本与上传完成态由提交动作读取最新快照，不使用上一次渲染的草稿。
    if (!ensureConnection() || !sendMessage(sessionId)) {
      return
    }
    stopReadAloud()
    if (isMobile) {
      textareaRef.current?.blur()
    } else {
      textareaRef.current?.focus()
    }
  }

  return (
    <div
      className={clsx(styles.wrapper, sessionId === null ? styles.home : styles.session)}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          textareaRef.current?.focus({ preventScroll: true })
        }
      }}
    >
      <PersonaBar
        persona={persona}
        disabled={importingHistory}
        onClick={() => setPersonaOpen(true)}
      />
      <DraftAttachments items={attachments} onRetry={retryFile} onRemove={removeFile} />
      <div className={styles.textareaWrapper}>
        <textarea
          ref={textareaRef}
          className={clsx(styles.textarea, recording && isMobile && styles.textareaHidden)}
          placeholder={t('chatInputPlaceholderChat')}
          rows={2}
          // 移动端不自动聚焦，避免一打开就弹出键盘
          autoFocus={!isMobile}
          disabled={importingHistory}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onMouseDown={(event) => {
            // 首次点击时手动聚焦，避免 Safari 把整个页面滚到输入框位置。
            if (isMobile && event.button === 0 && document.activeElement !== event.currentTarget) {
              event.preventDefault()
              event.currentTarget.focus({ preventScroll: true })
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              send()
            }
          }}
          onPaste={(event) => {
            const files = Array.from(event.clipboardData.files)
            if (files.length > 0) {
              event.preventDefault()
              acceptFiles(files)
            }
          }}
        />
        {recording && isMobile ? <Spectrum getAnalyser={voice.getAnalyser} /> : null}
        <div className={styles.mirror} aria-hidden>
          {`${text}\n`}
        </div>
      </div>
      <div className={styles.functionRow}>
        <div ref={togglesRef} className={styles.toggles}>
          {/* 深度思考 / 智能搜索开关：按当前服务商能力显示 */}
          {capabilities?.reasoning ? (
            <Tooltip content={t('deactivatedThinkTooltip')}>
              <button
                type="button"
                className={clsx(styles.toggle, thinking && styles.selected)}
                aria-label={t('thinkingSwitch')}
                aria-pressed={thinking}
                onClick={() => setThinking(!thinking)}
              >
                <IconThinkOutline14 />
                <span className={styles.toggleLabel}>{t('thinkingSwitch')}</span>
              </button>
            </Tooltip>
          ) : null}
          {/* 思考强度：仅在支持强度的服务商 + 开启深度思考时出现 */}
          {thinking && capabilities?.effort ? (
            <label className={styles.effort} title={t('thinkingEffortTooltip')}>
              <span className={styles.effortLabel}>{t('thinkingEffort')}</span>
              <select
                className={styles.effortSelect}
                aria-label={t('thinkingEffort')}
                value={effort}
                onChange={(event) => setEffort(event.target.value as ThinkingEffort)}
              >
                <option value="low">{t('thinkingEffortLow')}</option>
                <option value="high">{t('thinkingEffortHigh')}</option>
                <option value="max">{t('thinkingEffortMax')}</option>
              </select>
            </label>
          ) : null}
          {capabilities?.search ? (
            <Tooltip content={t('deactivatedSearchTooltip')}>
              <button
                type="button"
                className={clsx(styles.toggle, search && styles.selected)}
                aria-label={t('search')}
                aria-pressed={search}
                onClick={() => setSearch(!search)}
              >
                <IconGlobeLanguageOutline14 />
                <span className={styles.toggleLabel}>{t('search')}</span>
              </button>
            </Tooltip>
          ) : null}
        </div>
        <div className={styles.right}>
          {capabilities?.speech ? (
            <VoiceButton
              status={voice.status}
              disabled={!voice.available}
              seconds={voice.seconds}
              onClick={() => {
                if (
                  voice.status !== 'idle' ||
                  (!useChatStore.getState().importingHistory && ensureConnection())
                ) {
                  void voice.toggle()
                }
              }}
            />
          ) : null}
          <IconButton
            size="m"
            tone="primary"
            icon={<IconPaperclipOutline16 />}
            tooltip={t('uploadFile')}
            disabled={importingHistory}
            onClick={() => ensureConnection() && fileInputRef.current?.click()}
          />
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            accept={capabilities?.documentFiles ? ACCEPT : 'image/*'}
            onChange={(event) => {
              acceptFiles(Array.from(event.target.files ?? []))
              event.target.value = ''
            }}
          />
          {streaming && sessionId ? (
            <button
              type="button"
              className={styles.sendButton}
              aria-label={t('chatInputStopButtonTooltip')}
              onClick={() => {
                stopReadAloud()
                stopReply(sessionId)
              }}
            >
              <IconStopFill16 />
            </button>
          ) : (
            <button
              type="button"
              className={clsx(styles.sendButton, !canSend && styles.disabled)}
              aria-label={t('send')}
              aria-disabled={!canSend}
              onClick={send}
            >
              <IconSendOutline16 />
            </button>
          )}
        </div>
      </div>
      {dragging ? <DragMask /> : null}
      {personaOpen ? (
        <PersonaDialog
          sessionId={sessionId}
          initial={persona}
          onClose={() => setPersonaOpen(false)}
        />
      ) : null}
      {voice.permissionDenied ? (
        <Modal
          title={t('voicePermissionTitle')}
          closable
          onClose={voice.dismissPermission}
          footer={
            <>
              <Button size="m" variant="outlined" onClick={voice.dismissPermission}>
                {t('cancel')}
              </Button>
              {isNativeApp() ? (
                <Button
                  size="m"
                  onClick={() => {
                    voice.dismissPermission()
                    void openAppSettings().catch(() => {})
                  }}
                >
                  {t('openSystemSettings')}
                </Button>
              ) : null}
            </>
          }
        >
          <p>
            {isNativeApp() ? t('voicePermissionNativeDesc') : t('voicePermissionWebDesc')}
          </p>
        </Modal>
      ) : null}
    </div>
  )
}
