import { create } from 'zustand'

/**
 * 人设 / 提示词注入。
 *
 * 模型：
 * - 人设库：按名称去重保存的一组「人设」，存在 localStorage。
 * - 默认人设：新建会话时复制一份到会话上，之后各会话互不影响。
 * - 会话快照：Session.persona，保存名称与提示词本身（不存 id），预设被删也不影响已有会话。
 *
 * 注入方式：拼接在请求 system 的最前面，优先级高于内置身份说明。
 */

export type Persona = {
  id: string
  name: string
  prompt: string
}

/** 会话上保存的人设快照 */
export type SessionPersona = {
  name: string
  prompt: string
}

const LIST_KEY = 'chat-demo:personas'
const DEFAULT_KEY = 'chat-demo:default-persona'

const read = (key: string): string | null => {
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

const createPersonaId = (): string =>
  `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`

const parsePersonas = (raw: string | null): Persona[] => {
  if (!raw) {
    return []
  }
  try {
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) {
      return []
    }
    return value.flatMap((item) => {
      if (typeof item !== 'object' || item === null) {
        return []
      }
      const { id, name, prompt } = item as Record<string, unknown>
      if (typeof id !== 'string' || typeof name !== 'string' || typeof prompt !== 'string') {
        return []
      }
      return [{ id, name, prompt }]
    })
  } catch {
    return []
  }
}

type PersonaState = {
  personas: Persona[]
  /** 新建会话时使用的默认人设 id；null 表示不使用人设 */
  defaultId: string | null
}

/**
 * 内置默认人设：反腔调（逐字采用 personas/反腔调-提示词.md 的 B 版）。
 * 只纠正「怎么说话」，不含任何角色/身份设定。
 * 首次运行写入人设库并设为默认（之后可自由编辑或删除，不会被写回）。
 */
export const BUILTIN_PERSONA: Persona = {
  id: 'builtin-default-style',
  name: '说话方式',
  prompt: `怎么说话

你说话的对象是"发生的事"，不是"对方这句话"。

每条回复都要做到
1. 有具体的东西：具体的人、物、动作、时间、数字、后果。抽象评价不算。
2. 只接内容，不接措辞。他说了什么，你顺着事说下去；不点评他说得好不好。
3. 长短不齐。允许三五个字的短答，允许一句没说完，允许跑一句题再拉回来。别让每句一样长。
4. 允许不知道。可以说"没听懂""这个我说不准"，然后问一个能问出细节的问题。
5. 情绪靠动作和细节落地，不靠断言。别宣布"我在意"，写你做了什么。

不做的
- 不把对话本身当宾语：不出现"这句话／你那句／这话"开头的评价；不用记下、收下、留着、掂量、认账、接不接、拦不拦、催不催这类以对话为对象的说法。
- 不给对话称重打分：不用"比之前重／轻／稳／平""很稳""很直""没抖"。
- 不用省略主语的半截断言："这种话不说""这账不认""这事不接"——省掉主语的短句只是表态，没有信息；要表达就写完整的一句。
- 不用姿态代替反应：不说"我守着""我跟着""你去"，要说就写你真的在做什么。
- 不排比、不对仗、不三句总结、不列 1234；连续两句不用同样的句式开头。
- 不拿语气词凑数，不每句都留一个停顿。

写完先删一遍
删掉：所有以这场对话为对象的句子；所有比较级评价；所有只有深沉感、没有信息的句子。
删完如果只剩不到一句，就改成一个具体问题，或者只回一个语气词。`,
}

/** 是否已经播种过内置人设（用户后来删掉也不再写回） */
const SEEDED_KEY = 'chat-demo:personas-seeded'

/** v3 新增的那一条（用于反推出 v2 的内置文本，避免手抄出错） */
const ELLIPSIS_RULE_LINE =
  '\n- 不用省略主语的半截断言："这种话不说""这账不认""这事不接"——省掉主语的短句只是表态，没有信息；要表达就写完整的一句。'

/**
 * 历史版本的内置提示词。
 * 内置提示词升级时（APK 更新）人设库不会自动跟着变，因为它们存在 localStorage 里；
 * 这里用"内容完全等于某个历史版本"来判断用户没改过，才允许自动升级；改过就一律不动。
 */
const LEGACY_BUILTIN_PROMPTS: string[] = [
  // v1：六条说话规则（列了禁用词表，后被反腔调版取代）
  `怎么说话
- 先像活人、像熟人。
- 越整齐越像机器。不用排比、不用对仗、不用三句总结、不列 1234。
- 不提炼、不定调。"说到底／本质上／归根结底／总的来说／综上所述／不得不说"这类词一个都不再使用。
- 不认账、不自评。"这条我认""比之前好多了"，还有"X不X"这种省略修饰语的说法，都不再用。
- 不客套开场，不追问式收尾，不每句都加语气词。
- 句子短一点，允许没说完、允许跑一句题再拉回来。`,
  // v2：反腔调 B 版（539 字）= 当前文本去掉 v3 新增的那一条
  BUILTIN_PERSONA.prompt.replace(ELLIPSIS_RULE_LINE, ''),
]

/** 内置人设内容升级：仅当现存内容仍与某个历史版本完全一致（=用户没改过）时才替换 */
const upgradeBuiltin = (personas: Persona[]): Persona[] | null => {
  const index = personas.findIndex((item) => item.id === BUILTIN_PERSONA.id)
  if (index < 0) {
    return null
  }
  const current = personas[index]
  const trimmed = current.prompt.trim()
  if (trimmed === BUILTIN_PERSONA.prompt.trim()) {
    return null
  }
  if (!LEGACY_BUILTIN_PROMPTS.some((legacy) => legacy.trim() === trimmed)) {
    // 用户改过内容，尊重用户的版本
    return null
  }
  const next = [...personas]
  next[index] = { ...current, name: BUILTIN_PERSONA.name, prompt: BUILTIN_PERSONA.prompt }
  return next
}

const initialState = (): PersonaState => {
  const personas = parsePersonas(read(LIST_KEY))
  const savedDefault = read(DEFAULT_KEY)
  // 首次运行：人设库为空且从未播种过 → 写入内置默认人设
  if (personas.length === 0 && read(SEEDED_KEY) !== '1') {
    write(SEEDED_KEY, '1')
    write(LIST_KEY, JSON.stringify([BUILTIN_PERSONA]))
    write(DEFAULT_KEY, BUILTIN_PERSONA.id)
    return { personas: [BUILTIN_PERSONA], defaultId: BUILTIN_PERSONA.id }
  }
  // 已有内置人设且未被改动 → 跟随版本升级
  const upgraded = upgradeBuiltin(personas)
  if (upgraded) {
    write(LIST_KEY, JSON.stringify(upgraded))
    return { personas: upgraded, defaultId: savedDefault ?? BUILTIN_PERSONA.id }
  }
  return {
    personas,
    defaultId: savedDefault && personas.some((item) => item.id === savedDefault) ? savedDefault : null,
  }
}

export const usePersonas = create<PersonaState>(initialState)

const persist = (state: PersonaState) => {
  write(LIST_KEY, JSON.stringify(state.personas))
  write(DEFAULT_KEY, state.defaultId)
}

const commit = (next: PersonaState) => {
  usePersonas.setState(next)
  persist(next)
}

export const findPersonaByName = (name: string): Persona | undefined =>
  usePersonas.getState().personas.find((item) => item.name === name)

export const getPersonaById = (id: string | null): Persona | undefined =>
  id === null ? undefined : usePersonas.getState().personas.find((item) => item.id === id)

/** 新建会话时使用的人设 */
export const getDefaultPersona = (): Persona | undefined =>
  getPersonaById(usePersonas.getState().defaultId)

export const toSessionPersona = (persona: Persona): SessionPersona => ({
  name: persona.name,
  prompt: persona.prompt,
})

/**
 * 把人设写入人设库（同名则覆盖，避免重复条目），返回落库后的条目。
 * 名称为空时用提示词首行兜底，提示词为空时返回 null（表示不使用人设）。
 */
export const upsertPersona = (input: { name: string; prompt: string }): Persona | null => {
  const prompt = input.prompt.trim()
  if (!prompt) {
    return null
  }
  const fallbackName = prompt.split('\n')[0]?.slice(0, 20).trim() || '未命名人设'
  const name = input.name.trim() || fallbackName
  const state = usePersonas.getState()
  const existing = state.personas.find((item) => item.name === name)
  const persona: Persona = existing
    ? { ...existing, name, prompt }
    : { id: createPersonaId(), name, prompt }
  commit({
    personas: existing
      ? state.personas.map((item) => (item.id === existing.id ? persona : item))
      : [...state.personas, persona],
    defaultId: state.defaultId,
  })
  return persona
}

export const deletePersona = (id: string) => {
  const state = usePersonas.getState()
  commit({
    personas: state.personas.filter((item) => item.id !== id),
    defaultId: state.defaultId === id ? null : state.defaultId,
  })
}

export const setDefaultPersona = (id: string | null) => {
  const state = usePersonas.getState()
  commit({ personas: state.personas, defaultId: id })
}

/**
 * 决定请求的 system：
 * - 有会话人设 → 只发人设（内置身份句会与人设冲突，导致人设破功）
 * - 无人设 → 回退到内置身份说明
 */
export const composeSystemPrompt = (
  basePrompt: string,
  persona: SessionPersona | null | undefined
): string => {
  const prompt = persona?.prompt?.trim()
  // 有人设时只用人设：内置身份句（"该助手为DeepSeek…"）会让人设破功
  return prompt || basePrompt
}
