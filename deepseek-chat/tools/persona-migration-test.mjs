/**
 * 验证「内置人设自动升级」：
 *   1. 存的是旧版内置文本（v1 六条规则 / v2 反腔调）→ 升级为当前版本
 *   2. 用户改过的内容 → 保持不动
 *
 * 运行：node tools/persona-migration-test.mjs
 */

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const BASE = process.env.CHAT_BASE || 'http://127.0.0.1:8090'
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'

const V1 = `怎么说话
- 先像活人、像熟人。
- 越整齐越像机器。不用排比、不用对仗、不用三句总结、不列 1234。
- 不提炼、不定调。"说到底／本质上／归根结底／总的来说／综上所述／不得不说"这类词一个都不再使用。
- 不认账、不自评。"这条我认""比之前好多了"，还有"X不X"这种省略修饰语的说法，都不再用。
- 不客套开场，不追问式收尾，不每句都加语气词。
- 句子短一点，允许没说完、允许跑一句题再拉回来。`

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const setPersona = (page, prompt) =>
  page.evaluate(
    (text) => {
      const id = 'builtin-default-style'
      localStorage.setItem(
        'chat-demo:personas',
        JSON.stringify([{ id, name: '说话方式', prompt: text }])
      )
      localStorage.setItem('chat-demo:default-persona', id)
      localStorage.setItem('chat-demo:personas-seeded', '1')
    },
    prompt
  )

const readPersona = (page) =>
  page.evaluate(() => {
    const list = JSON.parse(localStorage.getItem('chat-demo:personas') ?? '[]')
    return { prompt: list[0]?.prompt ?? '', name: list[0]?.name ?? '' }
  })

const main = async () => {
  const browser = await puppeteer.launch({
    executablePath: EDGE,
    headless: true,
    args: ['--no-sandbox', '--lang=zh-CN'],
  })
  const page = await browser.newPage()
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
  await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 30000 })
  await page.evaluate(() => localStorage.clear())
  await page.reload({ waitUntil: 'networkidle2' })
  await page.waitForSelector('textarea[placeholder="请输入消息"]', { timeout: 20000 })

  const current = await readPersona(page)
  console.log('[0] 当前内置人设: ' + current.name + '，' + current.prompt.length + ' 字，含半截断言规则: ' + current.prompt.includes('半截断言'))

  // ---- 用例 1：v1 旧版 ----
  await setPersona(page, V1)
  await page.reload({ waitUntil: 'networkidle2' })
  await sleep(800)
  const afterV1 = await readPersona(page)
  console.log(
    '[1] v1 旧文本 → 升级: ' +
      (afterV1.prompt.includes('半截断言') && afterV1.prompt.length === current.prompt.length ? '✅' : '❌') +
      '（' + afterV1.prompt.length + ' 字）'
  )

  // ---- 用例 2：v2 旧版（当前文本去掉新增那条）----
  const v2 = current.prompt.replace(
    '\n- 不用省略主语的半截断言："这种话不说""这账不认""这事不接"——省掉主语的短句只是表态，没有信息；要表达就写完整的一句。',
    ''
  )
  await setPersona(page, v2)
  await page.reload({ waitUntil: 'networkidle2' })
  await sleep(800)
  const afterV2 = await readPersona(page)
  console.log(
    '[2] v2 旧文本 → 升级: ' +
      (afterV2.prompt.includes('半截断言') && afterV2.prompt.length === current.prompt.length ? '✅' : '❌') +
      '（' + afterV2.prompt.length + ' 字，旧版 ' + v2.length + ' 字）'
  )

  // ---- 用例 3：用户自己改过的内容 ----
  const custom = '这是我自己改的人设，不要动它。'
  await setPersona(page, custom)
  await page.reload({ waitUntil: 'networkidle2' })
  await sleep(800)
  const afterCustom = await readPersona(page)
  console.log('[3] 用户自定义内容 → 保持不动: ' + (afterCustom.prompt === custom ? '✅' : '❌') + '（' + afterCustom.prompt.slice(0, 12) + '…）')

  browser.disconnect()
}

main().catch((e) => {
  console.error('测试失败:', e.message)
  process.exit(1)
})
