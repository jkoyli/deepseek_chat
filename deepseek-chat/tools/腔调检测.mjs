#!/usr/bin/env node
/**
 * 腔调检测：扫一段文本，标出"格言腔 / 记账腔"候选句。
 *
 * 用法：
 *   node tools/腔调检测.mjs 文件.txt
 *   node tools/腔调检测.mjs 文件.txt --quiet   # 只看汇总
 *
 * 说明：这是候选筛查器，不是判据。命中分高说明"很像表情包里的说法"，
 * 用来对比两版提示词的输出，不追求零误判。权重在 RULES 里，可自行调。
 */

import { readFileSync } from 'node:fs'

const RULES = [
  {
    id: 'meta-object',
    weight: 3,
    desc: '拿"对话本身"当主语/宾语',
    re: /(这句话|这话|你那句|你这句话|这一句|接得漂亮|我不接|没接你|收回去|我收下)/g,
  },
  {
    id: 'ledger',
    weight: 2,
    desc: '记账/收纳式表态（记下、收下、留着、认账）',
    re: /(记下了|记住了|记着了|我记着|收下了|我留着|这话我留|这个账|认账|认得实|认这个|我认了|认下来)/g,
  },
  {
    id: 'weigh-comparative',
    weight: 2,
    desc: '给对话称重打分（比之前重/轻/稳/强）',
    re: /比(?:之前|刚才|谁都|谁)(?:都)?(?:重|轻|稳|强|沉|平|响)/g,
  },
  {
    id: 'weigh-bare',
    weight: 2,
    desc: '无宾语的单字评价成句',
    re: /(?:^|[，。！？、“”\s])(?:很稳|很平|很直|很重|很轻|稳|平)(?=[。！？、”]|$)/g,
  },
  {
    id: 'observe',
    weight: 2,
    desc: '把对方当观察对象',
    re: /(声音没抖|没抖|什么心思都写着|问别人还是问自己|看得出你)/g,
  },
  {
    id: 'posture',
    weight: 1.5,
    desc: '用姿态代替反应（守着/跟着/不拦/不催）',
    re: /(我守着|我跟着|我不拦|我不催|睡吧|回去睡|你自己掂量|你掂量)/g,
  },
  {
    id: 'ai-shell',
    weight: 1,
    desc: '先认后驳的套话壳',
    re: /(你说的对，?但是|你这话我|不得不说|说到底)/g,
  },
]

const splitSentences = (text) =>
  text
    .split(/(?<=[。！？!?…\n])/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0)

/** 返回 [{ rule, sentence, index }]，按出现顺序去重 */
const scan = (text) => {
  const sentences = splitSentences(text)
  const hits = []
  const seen = new Set()

  sentences.forEach((sentence) => {
    RULES.forEach((rule) => {
      rule.re.lastIndex = 0
      let match
      while ((match = rule.re.exec(sentence)) !== null) {
        const key = `${rule.id}:${sentence}:${match.index}`
        if (seen.has(key)) {
          rule.re.lastIndex = match.index + 1
          continue
        }
        seen.add(key)
        hits.push({ rule, sentence, hit: match[0] })
        if (match[0].length === 0) {
          rule.re.lastIndex += 1
        }
      }
    })
  })

  return { sentences, hits }
}

const main = () => {
  const args = process.argv.slice(2)
  const quiet = args.includes('--quiet')
  const file = args.find((item) => !item.startsWith('--'))

  if (!file) {
    console.error('用法: node tools/腔调检测.mjs <文件> [--quiet]')
    process.exit(1)
  }

  const text = readFileSync(file, 'utf8')
  const { sentences, hits } = scan(text)

  const score = hits.reduce((sum, item) => sum + item.rule.weight, 0)
  const density = sentences.length > 0 ? hits.length / sentences.length : 0

  if (!quiet) {
    const bySentence = new Map()
    hits.forEach((item) => {
      const list = bySentence.get(item.sentence) ?? []
      list.push(item)
      bySentence.set(item.sentence, list)
    })

    console.log('— 命中明细 —')
    for (const [sentence, list] of bySentence) {
      const tags = list.map((item) => `${item.rule.id}(${item.rule.weight})`)
      console.log(`  ${sentence}`)
      console.log(`    → ${tags.join(', ')}`)
    }
    console.log('')
  }

  const level = density >= 0.5 ? '高危' : density >= 0.25 ? '中' : '低'
  console.log('— 汇总 —')
  console.log(`  句子数: ${sentences.length}`)
  console.log(`  命中数: ${hits.length}`)
  console.log(`  加权分: ${score.toFixed(1)}`)
  console.log(`  腔调密度: ${density.toFixed(2)}（${level}）`)

  const byRule = new Map()
  hits.forEach((item) => byRule.set(item.rule.id, (byRule.get(item.rule.id) ?? 0) + 1))
  if (byRule.size > 0) {
    console.log('  分布:')
    for (const rule of RULES) {
      const count = byRule.get(rule.id)
      if (count) {
        console.log(`    ${rule.id}: ${count} 次 — ${rule.desc}`)
      }
    }
  }
}

main()
