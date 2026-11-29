import { create } from 'zustand'
import type { TtsVoice } from './api/speech.js'
import {
  DEFAULT_DEEPSEEK_MODEL,
  guessKindByKey,
  normalizeBaseUrl,
  type Connection,
  type ConnectionKind,
} from './api/connections.js'
import { normalizeLocation, type UserLocation } from './location.js'

export type Locale = 'zh-CN' | 'en-US'

/** 主题偏好；默认跟随系统 */
export type ThemePreference = 'light' | 'dark' | 'system'

/** 思考强度：对应各协议的推理强度映射，仅在思考开启时生效 */
export type ThinkingEffort = 'low' | 'high' | 'max'

/**
 * 本机设置，存 localStorage：
 * 服务商连接（多套）、默认连接、语言、主题、位置、朗读音色、深度思考与智能搜索开关、思考强度、侧边栏收起状态。
 */
type Settings = {
  connections: Connection[]
  defaultConnectionId: string | null
  locale: Locale
  themePreference: ThemePreference
  location: UserLocation | null
  ttsVoice: TtsVoice
  thinking: boolean
  effort: ThinkingEffort
  search: boolean
  siderCollapsed: boolean
}

const KEYS = {
  /** 旧版本的单个 API Key，仅用于迁移 */
  legacyApiKey: 'chat-demo:api-key',
  connections: 'chat-demo:connections',
  defaultConnectionId: 'chat-demo:default-connection',
  locale: 'chat-demo:locale',
  location: 'chat-demo:location',
  themePreference: 'chat-demo:theme-preference',
  ttsVoice: 'chat-demo:tts-voice',
  thinking: 'chat-demo:thinking',
  effort: 'chat-demo:effort',
  search: 'chat-demo:search',
  siderCollapsed: 'chat-demo:sider-collapsed',
} as const

const read = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const write = (key: string, value: string | null) => {
  try {
    if (value === null) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, value)
    }
  } catch {
    // 存储不可用时只在内存中生效
  }
}

const isConnection = (value: unknown): value is Connection => {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const item = value as Partial<Connection>
  return (
    typeof item.id === 'string' &&
    typeof item.name === 'string' &&
    typeof item.baseUrl === 'string' &&
    typeof item.apiKey === 'string' &&
    typeof item.model === 'string' &&
    Array.isArray(item.models) &&
    ['deepseek', 'openai', 'anthropic', 'gemini'].includes(String(item.kind))
  )
}

/** 旧版本只有一个 API Key：迁移成一条 DeepSeek（或按前缀识别出的）连接 */
const migrateLegacyConnection = (): { connections: Connection[]; defaultConnectionId: string | null } => {
  const legacyKey = (read(KEYS.legacyApiKey) ?? '').trim()
  if (!legacyKey) {
    return { connections: [], defaultConnectionId: null }
  }
  const kind: ConnectionKind = guessKindByKey(legacyKey) ?? 'deepseek'
  const name = kind === 'deepseek' ? 'DeepSeek' : kind === 'anthropic' ? 'Anthropic' : 'Google Gemini'
  const baseUrl =
    kind === 'deepseek'
      ? 'https://api.deepseek.com'
      : kind === 'anthropic'
        ? 'https://api.anthropic.com'
        : 'https://generativelanguage.googleapis.com/v1beta'
  const connection: Connection = {
    id: 'legacy-default',
    kind,
    name,
    baseUrl: normalizeBaseUrl(kind, baseUrl),
    apiKey: legacyKey,
    models: kind === 'deepseek' ? [DEFAULT_DEEPSEEK_MODEL, 'deepseek-v4-pro'] : [],
    model: kind === 'deepseek' ? DEFAULT_DEEPSEEK_MODEL : '',
  }
  write(KEYS.connections, JSON.stringify([connection]))
  write(KEYS.defaultConnectionId, connection.id)
  return { connections: [connection], defaultConnectionId: connection.id }
}

const initialConnections = (): { connections: Connection[]; defaultConnectionId: string | null } => {
  const raw = read(KEYS.connections)
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        const connections = parsed.filter(isConnection)
        if (connections.length > 0) {
          const savedDefault = read(KEYS.defaultConnectionId)
          const defaultConnectionId = connections.some((item) => item.id === savedDefault)
            ? (savedDefault as string)
            : connections[0].id
          return { connections, defaultConnectionId }
        }
      }
    } catch {
      // 解析失败时退回旧 Key 迁移
    }
  }
  return migrateLegacyConnection()
}

/** 位置选择模式跟随浏览器语言，与应用内选择的界面语言无关。 */
export const isChineseBrowser = (): boolean =>
  (typeof navigator === 'undefined' ? 'zh' : navigator.language).toLowerCase().startsWith('zh')

const initialLocale = (): Locale => {
  const saved = read(KEYS.locale)
  if (saved === 'zh-CN' || saved === 'en-US') {
    return saved
  }
  return isChineseBrowser() ? 'zh-CN' : 'en-US'
}

const initialLocation = (): UserLocation | null => {
  try {
    const location = normalizeLocation(JSON.parse(read(KEYS.location) ?? 'null'))
    if (!location) {
      return null
    }
    return isChineseBrowser()
      ? location.region === 'CN' && location.province
        ? location
        : null
      : { region: location.region }
  } catch {
    return null
  }
}

/** 未保存过时跟随系统 */
const initialThemePreference = (): ThemePreference => {
  const saved = read(KEYS.themePreference)
  return saved === 'light' || saved === 'dark' ? saved : 'system'
}

/** 未保存过时使用服务端默认音色 stella（海星） */
const initialTtsVoice = (): TtsVoice => (read(KEYS.ttsVoice) === 'tide' ? 'tide' : 'stella')

/** 未保存过时使用服务端默认强度 high */
const initialEffort = (): ThinkingEffort => {
  const saved = read(KEYS.effort)
  return saved === 'low' || saved === 'max' ? saved : 'high'
}

const initialConnectionState = initialConnections()

export const useSettings = create<Settings>(() => ({
  connections: initialConnectionState.connections,
  defaultConnectionId: initialConnectionState.defaultConnectionId,
  locale: initialLocale(),
  location: initialLocation(),
  themePreference: initialThemePreference(),
  ttsVoice: initialTtsVoice(),
  thinking: read(KEYS.thinking) === 'true',
  effort: initialEffort(),
  search: read(KEYS.search) === 'true',
  siderCollapsed: read(KEYS.siderCollapsed) === 'true',
}))

// ---------- 连接读取 ----------

export const getConnection = (id: string | null | undefined): Connection | undefined => {
  if (!id) {
    return undefined
  }
  return useSettings.getState().connections.find((item) => item.id === id)
}

/** 当前默认连接；没有配置时返回 undefined */
export const getDefaultConnection = (): Connection | undefined => {
  const state = useSettings.getState()
  return (
    state.connections.find((item) => item.id === state.defaultConnectionId) ?? state.connections[0]
  )
}

/** 连接当前使用的模型：优先连接自己的默认模型，否则取模型列表第一个 */
export const getConnectionModel = (connection: Connection | undefined): string => {
  if (!connection) {
    return ''
  }
  return connection.model || connection.models[0] || ''
}

/** 是否至少配置了一个带 Key 的连接（首次引导用） */
export const hasConfiguredConnection = () =>
  useSettings.getState().connections.some((item) => item.apiKey.trim() !== '')

/** 语音、文件、联网搜索等 DeepSeek 专属能力使用的连接：默认连接优先，否则任意 DeepSeek 连接 */
export const getDeepSeekConnection = (): Connection | undefined => {
  const state = useSettings.getState()
  const preferred = getDefaultConnection()
  if (preferred?.kind === 'deepseek') {
    return preferred
  }
  return state.connections.find((item) => item.kind === 'deepseek' && item.apiKey.trim() !== '')
}

/** 某个连接 + 模型组合的显示名 */
export const describeModel = (connection: Connection | undefined, model: string) => {
  if (!connection) {
    return model
  }
  return `${connection.name} · ${model || getConnectionModel(connection)}`
}

// ---------- 连接写入 ----------

export const saveConnection = (connection: Connection) => {
  const state = useSettings.getState()
  const exists = state.connections.some((item) => item.id === connection.id)
  const connections = exists
    ? state.connections.map((item) => (item.id === connection.id ? connection : item))
    : [...state.connections, connection]
  write(KEYS.connections, JSON.stringify(connections))
  const defaultConnectionId =
    state.defaultConnectionId ?? (connections.length === 1 ? connection.id : null)
  if (defaultConnectionId !== state.defaultConnectionId) {
    write(KEYS.defaultConnectionId, defaultConnectionId)
  }
  useSettings.setState({ connections, defaultConnectionId })
}

export const removeConnection = (id: string) => {
  const state = useSettings.getState()
  const connections = state.connections.filter((item) => item.id !== id)
  write(KEYS.connections, JSON.stringify(connections))
  let defaultConnectionId = state.defaultConnectionId
  if (defaultConnectionId === id) {
    defaultConnectionId = connections[0]?.id ?? null
    write(KEYS.defaultConnectionId, defaultConnectionId)
  }
  useSettings.setState({ connections, defaultConnectionId })
}

export const setDefaultConnection = (id: string) => {
  write(KEYS.defaultConnectionId, id)
  useSettings.setState({ defaultConnectionId: id })
}

/** 保存某个连接拉取到的模型列表；原默认模型不在列表里时取第一个 */
export const setConnectionModels = (id: string, models: string[]) => {
  const connection = getConnection(id)
  if (!connection) {
    return
  }
  saveConnection({
    ...connection,
    models,
    model: connection.model && models.includes(connection.model) ? connection.model : (models[0] ?? connection.model),
  })
}

export const setConnectionModel = (id: string, model: string) => {
  const connection = getConnection(id)
  if (!connection) {
    return
  }
  saveConnection({ ...connection, model })
}

export const setLocale = (locale: Locale) => {
  write(KEYS.locale, locale)
  useSettings.setState({ locale })
}

export const setLocation = (value: UserLocation | null) => {
  const location = normalizeLocation(value)
  write(KEYS.location, location ? JSON.stringify(location) : null)
  useSettings.setState({ location })
}

export const setThemePreference = (themePreference: ThemePreference) => {
  write(KEYS.themePreference, themePreference)
  useSettings.setState({ themePreference })
}

export const setTtsVoice = (ttsVoice: TtsVoice) => {
  write(KEYS.ttsVoice, ttsVoice)
  useSettings.setState({ ttsVoice })
}

export const setThinking = (thinking: boolean) => {
  write(KEYS.thinking, String(thinking))
  useSettings.setState({ thinking })
}

export const setEffort = (effort: ThinkingEffort) => {
  write(KEYS.effort, effort)
  useSettings.setState({ effort })
}

export const setSearch = (search: boolean) => {
  write(KEYS.search, String(search))
  useSettings.setState({ search })
}

export const setSiderCollapsed = (siderCollapsed: boolean) => {
  write(KEYS.siderCollapsed, String(siderCollapsed))
  useSettings.setState({ siderCollapsed })
}
