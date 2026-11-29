/**
 * 质量/成本对照实验：思考强度（effort）与模型选择，对同一个推理题的影响。
 *
 * 目的：回答「API 能不能避免官方端的降智」——把不可见的参数变成可见的数字。
 * 运行：node tools/bench-quality.mjs
 *
 * 注意：会真实产生少量 API 费用（总计约几分钱）。
 */

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const API = 'https://api.deepseek.com/anthropic/v1/messages'

const readApiKey = () => {
  const raw = fs.readFileSync(path.join(os.homedir(), '.dsh', '.credentials.yaml'), 'utf8')
  const m = raw.match(/sk-[A-Za-z0-9_-]{16,}/)
  if (!m) throw new Error('未找到 sk- Key')
  return m[0]
}

const KEY = readApiKey()

// 有唯一正确答案的推理题：答案应为 6 小时
const QUESTION = `一个水池有甲乙两个进水管。甲管单独注满水池需要 6 小时，乙管单独注满需要 12 小时。
若两管同时打开 2 小时后关闭甲管，乙管继续注水，问还需要多少小时才能注满？
请给出计算过程和最终答案。`

/** 价格（每 1M token，美元；闲时价） */
const PRICE = {
  'deepseek-flash': { in: 0.15, out: 0.6 },
  'deepseek-v4-pro': { in: 0.66, out: 1.98 },
}

const CASES = [
  { name: 'flash · 不思考', model: 'deepseek-flash', thinking: false, effort: null },
  { name: 'flash · 思考 low', model: 'deepseek-flash', thinking: true, effort: 'low' },
  { name: 'flash · 思考 high(默认)', model: 'deepseek-flash', thinking: true, effort: null },
  { name: 'flash · 思考 max', model: 'deepseek-flash', thinking: true, effort: 'max' },
  { name: 'v4-pro · 思考 max', model: 'deepseek-v4-pro', thinking: true, effort: 'max' },
]

const runOne = async (c) => {
  const body = {
    model: c.model,
    max_tokens: 8192,
    thinking: { type: c.thinking ? 'enabled' : 'disabled' },
    messages: [{ role: 'user', content: QUESTION }],
  }
  if (c.effort) body.output_config = { effort: c.effort }

  const t0 = Date.now()
  const res = await fetch(API, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify(body),
  })
  const ms = Date.now() - t0

  if (!res.ok) {
    return { ...c, error: 'HTTP ' + res.status + ' ' + (await res.text()).slice(0, 200) }
  }
  const json = await res.json()
  const blocks = json.content || []
  const thinking = blocks.filter((b) => b.type === 'thinking').map((b) => b.thinking).join('')
  const text = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('')
  const u = json.usage || {}

  const price = PRICE[c.model]
  const cost = ((u.input_tokens || 0) / 1e6) * price.in + ((u.output_tokens || 0) / 1e6) * price.out

  // 判分：最终回答中出现的最后一个 “数字+小时” 是否为 6
  // 用 \D{0,12} 容忍 LaTeX 写法（如 `6\ \text{小时}`、`\(6\)小时`）
  const hours = [...text.matchAll(/(\d+)\D{0,12}小时/g)].map((m) => Number(m[1]))
  const lastHours = hours.length ? hours[hours.length - 1] : null
  const correct = lastHours === 6

  return {
    ...c,
    ms,
    thinkingChars: thinking.length,
    textChars: text.length,
    inputTokens: u.input_tokens,
    outputTokens: u.output_tokens,
    costUsd: cost,
    correct,
    answer: text.replace(/\s+/g, ' ').slice(-180),
    lastHours,
    thinkingHead: thinking.replace(/\s+/g, ' ').slice(0, 120),
  }
}

const main = async () => {
  console.log('题目：' + QUESTION.split('\n')[0])
  console.log('（正确答案：还需 6 小时）\n')

  const results = []
  for (const c of CASES) {
    process.stdout.write(c.name + ' ... ')
    try {
      const r = await runOne(c)
      results.push(r)
      if (r.error) console.log('失败 ' + r.error)
      else console.log(r.correct ? '✅ 正确' : '❌ 未判为正确', r.ms + 'ms')
    } catch (e) {
      console.log('异常 ' + e.message)
      results.push({ ...c, error: e.message })
    }
  }

  console.log('\n===== 结果对照 =====')
  const pad = (s, n) => String(s).padEnd(n)
  console.log(pad('配置', 22) + pad('耗时', 9) + pad('思考字数', 10) + pad('输出token', 11) + pad('费用', 12) + '正确')
  console.log('-'.repeat(78))
  for (const r of results) {
    if (r.error) {
      console.log(pad(r.name, 22) + 'ERROR ' + r.error.slice(0, 40))
      continue
    }
    console.log(
      pad(r.name, 22) +
        pad((r.ms / 1000).toFixed(1) + 's', 9) +
        pad(r.thinkingChars, 10) +
        pad(r.outputTokens, 11) +
        pad('$' + r.costUsd.toFixed(5) + ' ≈' + (r.costUsd * 7.1).toFixed(3) + '元', 18) +
        (r.correct ? '✅' : '❌')
    )
  }

  const withThink = results.filter((r) => !r.error && r.thinkingChars > 0)
  if (withThink.length) {
    console.log('\n思考过程摘要（各配置开头）：')
    for (const r of withThink) console.log('  [' + r.name + '] ' + r.thinkingHead + '...')
  }
  console.log('\n各配置的最终回答（末尾 180 字）：')
  for (const r of results) console.log('  [' + r.name + ']' + (r.error ? ' ERROR' : ' 「...' + r.answer + '」'))

  const total = results.reduce((s, r) => s + (r.costUsd || 0), 0)
  console.log('\n本次实验总费用：$' + total.toFixed(5) + ' ≈ ' + (total * 7.1).toFixed(3) + ' 元')
}

main().catch((e) => {
  console.error('实验失败:', e.message)
  process.exit(1)
})
