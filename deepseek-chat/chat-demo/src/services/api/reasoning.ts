import type { Connection } from './connections.js'
import { stripTrailingSlash } from './connections.js'

/** 应用内统一的思考强度档位 */
export type Effort = 'low' | 'high' | 'max'

export type ReasoningSetting = { enabled: boolean; effort: Effort }

const hostOf = (baseUrl: string): string => {
  try {
    return new URL(stripTrailingSlash(baseUrl)).hostname.toLowerCase()
  } catch {
    return ''
  }
}

/** Anthropic 老世代按 max_tokens 比例给预算，保证 budget < max_tokens */
const anthropicBudget = (effort: Effort, maxTokens: number) => {
  const ratio = effort === 'low' ? 0.2 : effort === 'high' ? 0.5 : 0.8
  return Math.max(1024, Math.min(Math.round(maxTokens * ratio), maxTokens - 1024))
}

/** 判断是否新世代 Claude（支持 adaptive + output_config.effort） */
const isModernClaude = (model: string) => /claude-(?:sonnet|opus|haiku)-?(?:4|5|6|7|8|9)/i.test(model)

/** OpenAI 官方 reasoning_effort：内部三档降级到官方常用档位 */
const OPENAI_LEVEL: Record<Effort, string> = { low: 'low', high: 'medium', max: 'high' }

/**
 * OpenAI Chat Completions 兼容协议的思考开关/强度写法。
 * 参考 docs/multi-provider-api-research.md：
 * - OpenAI 官方：顶层 reasoning_effort 字符串
 * - OpenRouter：reasoning:{effort}
 * - 通义 DashScope：enable_thinking + reasoning_effort
 * - 智谱 / Kimi K2：thinking:{type}
 * - SiliconFlow / Ollama：reasoning_effort / think
 * 未识别的网关退回最常见的顶层 reasoning_effort。
 */
export const mapOpenAIReasoning = (
  connection: Connection,
  _model: string,
  reasoning: ReasoningSetting
): Record<string, unknown> => {
  if (!reasoning.enabled) {
    return {}
  }
  const host = hostOf(connection.baseUrl)
  const level = OPENAI_LEVEL[reasoning.effort]
  if (host.endsWith('openai.com') || host.includes('siliconflow.cn')) {
    return { reasoning_effort: level }
  }
  if (host.includes('openrouter.ai')) {
    return { reasoning: { effort: reasoning.effort === 'max' ? 'high' : reasoning.effort } }
  }
  if (host.includes('aliyuncs.com')) {
    // 通义千问兼容模式：enable_thinking + reasoning_effort（max→xhigh）
    return {
      enable_thinking: true,
      reasoning_effort: reasoning.effort === 'max' ? 'xhigh' : reasoning.effort,
    }
  }
  if (host.includes('bigmodel.cn') || host.includes('moonshot.cn')) {
    // 智谱 GLM / Kimi K2.x：thinking.type
    return { thinking: { type: 'enabled' } }
  }
  if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') {
    // Ollama 风格
    return { think: true }
  }
  return { reasoning_effort: level }
}

/**
 * Anthropic 原生 extended thinking：
 * - 新世代：thinking.adaptive + output_config.effort（低/高/最高 → low/high/max）
 * - 老世代：thinking.enabled + budget_tokens，且 budget 必须 < max_tokens
 */
export const anthropicThinking = (
  model: string,
  reasoning: ReasoningSetting,
  maxTokens: number
): Record<string, unknown> => {
  if (!reasoning.enabled) {
    return { max_tokens: maxTokens }
  }
  if (isModernClaude(model)) {
    return {
      thinking: { type: 'adaptive', display: 'summarized' },
      output_config: { effort: reasoning.effort },
      max_tokens: maxTokens,
    }
  }
  const budget = anthropicBudget(reasoning.effort, maxTokens)
  return {
    thinking: { type: 'enabled', budget_tokens: budget },
    max_tokens: Math.max(maxTokens, budget + 8192),
  }
}

/** Gemini thinkingConfig：新模型用 thinkingLevel，旧模型用 -1（动态预算，避免踩到逐模型区间） */
export const geminiThinking = (
  model: string,
  reasoning: ReasoningSetting
): Record<string, unknown> => {
  if (!reasoning.enabled) {
    return { thinkingConfig: { thinkingBudget: 0, includeThoughts: false } }
  }
  if (/^gemini-(?:3|4)/i.test(model)) {
    return {
      thinkingConfig: {
        thinkingLevel:
          reasoning.effort === 'low' ? 'LOW' : reasoning.effort === 'high' ? 'MEDIUM' : 'HIGH',
        includeThoughts: true,
      },
    }
  }
  return { thinkingConfig: { thinkingBudget: -1, includeThoughts: true } }
}

/** Gemini 流式 part 的思考标记 */
export type GeminiPart = { text?: string; thought?: boolean }
