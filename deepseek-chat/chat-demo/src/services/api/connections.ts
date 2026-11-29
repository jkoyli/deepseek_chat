import { createId } from '../../utils/id.js'

/**
 * 多服务商连接配置。
 *
 * 应用只区分 4 种协议：
 * - deepseek：DeepSeek 的 Anthropic 兼容扩展接口（保留思考强度、联网、文件、语音、服务端标题）
 * - anthropic：Anthropic 原生 Messages API
 * - openai：OpenAI Chat Completions 兼容接口（OpenAI / 月之暗面 / 通义 / 智谱 / SiliconFlow / OpenRouter / one-api / Ollama…）
 * - gemini：Google Gemini generateContent
 *
 * baseUrl 一律保存用户看到的根地址（不带具体接口路径），由各协议适配器拼接。
 */

export type ConnectionKind = 'deepseek' | 'openai' | 'anthropic' | 'gemini'

export type Connection = {
  id: string
  kind: ConnectionKind
  /** 显示名，例如「DeepSeek」「公司网关」「月之暗面 Kimi」 */
  name: string
  /** 接口根地址 */
  baseUrl: string
  apiKey: string
  /** 最近一次拉取到的模型列表（缓存） */
  models: string[]
  /** 该连接默认使用的模型 */
  model: string
}

export const DEFAULT_DEEPSEEK_MODEL = 'deepseek-flash'

export type ProviderPreset = {
  kind: ConnectionKind
  name: string
  baseUrl: string
  /** 常见模型，拉不到 /models 时也能直接选 */
  models: string[]
  /** 手动填写时的地址提示 */
  baseUrlHint?: string
  keyPattern?: RegExp
}

/** 新建连接时可选的预设；「自定义」用来接任意 OpenAI 兼容网关 */
export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    kind: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    models: ['deepseek-flash', 'deepseek-v4-pro', 'deepseek-chat', 'deepseek-reasoner'],
  },
  {
    kind: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-5', 'gpt-5-mini', 'gpt-4.1', 'gpt-4o', 'o4-mini'],
    baseUrlHint: 'https://api.openai.com/v1',
  },
  {
    kind: 'anthropic',
    name: 'Anthropic',
    baseUrl: 'https://api.anthropic.com',
    models: ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-haiku-4-5'],
    keyPattern: /^sk-ant-/,
  },
  {
    kind: 'gemini',
    name: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    models: ['gemini-2.5-pro', 'gemini-2.5-flash'],
    keyPattern: /^AIza/,
  },
  {
    kind: 'openai',
    name: '月之暗面 Kimi',
    baseUrl: 'https://api.moonshot.cn/v1',
    models: ['kimi-k2-0905-preview', 'kimi-k2-turbo-preview', 'moonshot-v1-32k'],
  },
  {
    kind: 'openai',
    name: '通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: ['qwen-max', 'qwen-plus', 'qwen3-max', 'qwen3-235b-a22b'],
  },
  {
    kind: 'openai',
    name: '智谱 GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    models: ['glm-4.6', 'glm-4-plus', 'glm-4-flash'],
  },
  {
    kind: 'openai',
    name: 'SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    models: [],
  },
  {
    kind: 'openai',
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    models: [],
  },
]

/** 常见厂商候选地址：输入 Key 后并发探测，谁先返回模型列表就用谁 */
const PROBES: Array<Pick<ProviderPreset, 'kind' | 'name' | 'baseUrl'>> = [
  { kind: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com' },
  { kind: 'openai', name: '月之暗面 Kimi', baseUrl: 'https://api.moonshot.cn/v1' },
  {
    kind: 'openai',
    name: '通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  },
  { kind: 'openai', name: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4' },
  { kind: 'openai', name: 'SiliconFlow', baseUrl: 'https://api.siliconflow.cn/v1' },
  { kind: 'openai', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1' },
  { kind: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1' },
]

export const stripTrailingSlash = (value: string) => value.trim().replace(/\/+$/, '')

/** 规整用户填的地址：补 https、去尾斜杠；OpenAI 兼容网关缺省补 /v1 */
export const normalizeBaseUrl = (kind: ConnectionKind, input: string): string => {
  let value = stripTrailingSlash(input)
  if (!value) {
    return ''
  }
  if (!/^https?:\/\//i.test(value)) {
    value = `https://${value}`
  }
  if (kind === 'openai') {
    try {
      const url = new URL(value)
      if (url.pathname === '' || url.pathname === '/') {
        value = `${value}/v1`
      }
    } catch {
      // 非法地址留给请求阶段报错
    }
  }
  return value
}

export const createConnection = (
  preset: Pick<ProviderPreset, 'kind' | 'name' | 'baseUrl'> & { models?: string[] },
  apiKey: string
): Connection => ({
  id: createId(),
  kind: preset.kind,
  name: preset.name,
  baseUrl: normalizeBaseUrl(preset.kind, preset.baseUrl),
  apiKey: apiKey.trim(),
  models: [...(preset.models ?? [])],
  model: preset.models?.[0] ?? '',
})

/** 按预设名找预设（编辑连接时回填地址提示用） */
export const findPresetByName = (name: string) => PROVIDER_PRESETS.find((item) => item.name === name)

/** 根据 Key 前缀能直接确定的协议；其余只能靠探测 */
export const guessKindByKey = (apiKey: string): ConnectionKind | null => {
  const key = apiKey.trim()
  if (/^sk-ant-/i.test(key)) {
    return 'anthropic'
  }
  if (/^AIza/i.test(key)) {
    return 'gemini'
  }
  return null
}

const fetchJson = async (url: string, init: RequestInit, timeoutMs = 8000): Promise<unknown> => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    const text = await response.text()
    if (!response.ok) {
      let message = text.slice(0, 200)
      try {
        const body = JSON.parse(text) as { error?: { message?: string } }
        message = body.error?.message ?? message
      } catch {
        // 非 JSON 直接展示原文
      }
      throw new Error(`HTTP ${response.status}: ${message}`)
    }
    return text ? JSON.parse(text) : {}
  } finally {
    clearTimeout(timer)
  }
}

const readModelIds = (kind: ConnectionKind, body: unknown): string[] => {
  if (typeof body !== 'object' || body === null) {
    return []
  }
  if (kind === 'gemini') {
    const models = (body as { models?: Array<{ name?: string }> }).models
    if (!Array.isArray(models)) {
      return []
    }
    return models
      .map((item) => item.name?.replace(/^models\//, '') ?? '')
      .filter((id) => id !== '')
  }
  const data = (body as { data?: Array<{ id?: string }> }).data
  if (!Array.isArray(data)) {
    return []
  }
  return data.map((item) => item.id ?? '').filter((id) => id !== '')
}

/** 拉取某个连接的可用模型；失败时抛出带原因的 Error */
export const fetchModels = async (connection: Connection, signal?: AbortSignal): Promise<string[]> => {
  const base = stripTrailingSlash(connection.baseUrl)
  if (!base) {
    throw new Error('请先填写接口地址')
  }
  const key = connection.apiKey.trim()
  if (!key) {
    throw new Error('请先填写 API Key')
  }
  let url: string
  let init: RequestInit
  if (connection.kind === 'anthropic') {
    url = `${base}/v1/models`
    init = {
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      signal,
    }
  } else if (connection.kind === 'gemini') {
    url = `${base}/models?pageSize=100`
    init = { headers: { 'x-goog-api-key': key }, signal }
  } else {
    url = `${base}/models`
    init = { headers: { Authorization: `Bearer ${key}` }, signal }
  }
  const body = await fetchJson(url, init)
  return readModelIds(connection.kind, body)
}

export type DetectedConnection = Pick<Connection, 'kind' | 'name' | 'baseUrl' | 'models'>

/** 输入 Key 后自动识别：先按 Key 前缀精确判断，再并发探测常见厂商地址 */
export const detectConnection = async (apiKey: string): Promise<DetectedConnection> => {
  const key = apiKey.trim()
  if (!key) {
    throw new Error('请先填写 API Key')
  }
  const guessed = guessKindByKey(key)
  const candidates: Array<Pick<ProviderPreset, 'kind' | 'name' | 'baseUrl'>> = []
  if (guessed === 'anthropic') {
    candidates.push({ kind: 'anthropic', name: 'Anthropic', baseUrl: 'https://api.anthropic.com' })
  } else if (guessed === 'gemini') {
    candidates.push({
      kind: 'gemini',
      name: 'Google Gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    })
  }
  candidates.push(...PROBES)

  const attempt = async (candidate: (typeof candidates)[number]): Promise<DetectedConnection> => {
    const connection = createConnection(candidate, key)
    const models = await fetchModels(connection)
    if (models.length === 0) {
      throw new Error('模型列表为空')
    }
    return {
      kind: connection.kind,
      name: connection.name,
      baseUrl: connection.baseUrl,
      models,
    }
  }

  const errors: string[] = []
  const tasks = candidates.map((candidate) =>
    attempt(candidate).catch((error: unknown) => {
      errors.push(`${candidate.name}: ${error instanceof Error ? error.message : String(error)}`)
      return null
    })
  )
  const results = await Promise.all(tasks)
  const found = results.find((item): item is DetectedConnection => item !== null)
  if (found) {
    return found
  }
  throw new Error(`未能自动识别服务商。可以手动选择服务商并填写接口地址。\n${errors.slice(0, 3).join('\n')}`)
}

// ---------- 协议能力 ----------

export type Capabilities = {
  /** 是否支持展示思考内容 */
  reasoning: boolean
  /** 是否支持选择思考强度 */
  effort: boolean
  /** 服务端联网搜索（DeepSeek 专属） */
  search: boolean
  /** 文档附件走 Files API（DeepSeek 专属） */
  documentFiles: boolean
  /** 图片输入 */
  images: boolean
  /** 语音输入 / 朗读（DeepSeek 专属） */
  speech: boolean
  /** 支持在末尾 assistant 前缀上「继续生成」 */
  prefill: boolean
  /** 标题由服务端生成（DeepSeek）；否则本地截取生成 */
  serverTitle: boolean
}

const OPENAI_REASONING_MODEL = /(^|\/)(gpt-5|gpt-6|o[1-9]|o\d|.*reason|.*thinking|.*r1|qwq|.*-think)/i

/** 某个连接 + 模型支持哪些能力；用于控制界面开关与服务端字段 */
export const getCapabilities = (kind: ConnectionKind, model: string): Capabilities => {
  switch (kind) {
    case 'deepseek':
      return {
        reasoning: true,
        effort: true,
        search: true,
        documentFiles: true,
        images: true,
        speech: true,
        prefill: true,
        serverTitle: true,
      }
    case 'anthropic':
      return {
        reasoning: true,
        effort: true,
        search: false,
        documentFiles: false,
        images: true,
        speech: false,
        prefill: true,
        serverTitle: false,
      }
    case 'gemini':
      return {
        reasoning: true,
        effort: true,
        search: false,
        documentFiles: false,
        images: true,
        speech: false,
        prefill: false,
        serverTitle: false,
      }
    case 'openai':
    default: {
      const reasoning = OPENAI_REASONING_MODEL.test(model)
      return {
        reasoning,
        effort: reasoning,
        search: false,
        documentFiles: false,
        images: true,
        speech: false,
        prefill: false,
        serverTitle: false,
      }
    }
  }
}
