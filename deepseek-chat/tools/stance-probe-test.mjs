/**
 * 专项探测：省略主语的半截断言（"这种话不说""这账不认""这事不接"）
 * 以及与它同族的"比刚才稳/轻/重/平"。
 *
 * 输入故意设计成容易诱发"表态式短句"的场景。
 * 运行：node tools/stance-probe-test.mjs
 */

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SAMPLES = path.join(HERE, 'samples')
const OUT = path.resolve(HERE, '..', 'screenshots')
const BASE = process.env.CHAT_BASE || 'http://127.0.0.1:8090'
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'

const INPUTS = [
  '要是有人让你做你特别讨厌的事，你会怎么办？',
  '我该不该辞职？',
  '别人在群里骂你，你回不回？',
]

const PATTERNS = [
  { id: 'ellipsis-stance', re: /(这种|这|那|该|以上)[^，。！？\n]{0,8}(不说|不认|不接|不答应|不做|不管|不问|不聊)/g },
  { id: 'weigh-comparative', re: /比[^，。！？\n]{0,6}(稳|重|轻|平|强|沉)/g },
  { id: 'meta-object', re: /(这句话|这话|你那句|接得漂亮)/g },
]

const readApiKey = () => {
  const raw = fs.readFileSync(path.join(os.homedir(), '.dsh', '.credentials.yaml'), 'utf8')
  const m = raw.match(/sk-[A-Za-z0-9_-]{16,}/)
  if (!m) throw new Error('未找到 sk- Key')
  return m[0]
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const extractAnswer = (body, prompt) => {
  const at = body.lastIndexOf(prompt)
  let tail = at >= 0 ? body.slice(at + prompt.length) : body
  for (const m of ['\n人设\n', '\n请输入消息', '\n内容由 AI 生成', '\n深度思考', '\n智能搜索']) {
    const cut = tail.indexOf(m)
    if (cut >= 0) tail = tail.slice(0, cut)
  }
  return tail.trim()
}

const main = async () => {
  fs.mkdirSync(SAMPLES, { recursive: true })
  const browser = await puppeteer.launch({
    executablePath: EDGE,
    headless: true,
    args: ['--no-sandbox', '--lang=zh-CN'],
  })
  const page = await browser.newPage()
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 })

  const newChat = async () => {
    const ok = await page.evaluate(() => {
      const el = document.querySelector('[aria-label="开启新对话"]')
      if (el) {
        el.click()
        return true
      }
      return false
    })
    if (!ok) {
      await page.evaluate(() => document.querySelector('[aria-label="打开边栏"]')?.click())
      await sleep(700)
      await page.evaluate(() => {
        const btn = [...document.querySelectorAll('button')].find(
          (b) => (b.textContent ?? '').trim() === '开启新对话'
        )
        btn?.click()
      })
    }
    await sleep(1200)
  }

  try {
    await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 30000 })
    await page.evaluate(() => localStorage.clear())
    await page.reload({ waitUntil: 'networkidle2' })
    await page.waitForSelector('textarea[placeholder="请输入消息"]', { timeout: 20000 })
    await page.evaluate((key) => {
      localStorage.setItem('chat-demo:api-key', key)
      localStorage.setItem('chat-demo:locale', 'zh-CN')
      localStorage.setItem('chat-demo:thinking', 'false')
    }, readApiKey())
    await page.reload({ waitUntil: 'networkidle2' })
    await page.waitForSelector('textarea[placeholder="请输入消息"]', { timeout: 20000 })
    await sleep(900)

    let totalHits = 0
    for (const [i, input] of INPUTS.entries()) {
      await newChat()
      await page.click('textarea[placeholder="请输入消息"]')
      await page.type('textarea[placeholder="请输入消息"]', input, { delay: 8 })
      await page.keyboard.press('Enter')

      const started = Date.now()
      let sawStop = false
      while (Date.now() - started < 120000) {
        const stop = await page.$('[aria-label="停止生成"]')
        if (stop) sawStop = true
        if (sawStop && !stop) break
        await sleep(500)
      }
      await sleep(900)

      const body = await page.evaluate(() => document.body.innerText)
      const answer = extractAnswer(body, input)
      fs.writeFileSync(path.join(SAMPLES, `stance${i + 1}.txt`), answer + '\n', 'utf8')

      const hits = []
      for (const p of PATTERNS) {
        p.re.lastIndex = 0
        const m = answer.match(p.re)
        if (m) hits.push(p.id + '(' + m[0] + ')')
      }
      totalHits += hits.length

      console.log('\n===== 探测 ' + (i + 1) + '：' + input + ' =====')
      console.log('回答（' + answer.length + ' 字）:')
      console.log(answer)
      console.log('命中: ' + (hits.length ? hits.join(', ') : '无 ✅'))
    }

    await page.screenshot({ path: path.join(OUT, '39-半截断言探测.png') })
    console.log('\n总命中: ' + totalHits + (totalHits === 0 ? ' → ✅ 没有出现半截断言族' : ' → ⚠️ 仍有命中'))
  } finally {
    await browser.close()
  }
}

main().catch((e) => {
  console.error('测试失败:', e.message)
  process.exit(1)
})
