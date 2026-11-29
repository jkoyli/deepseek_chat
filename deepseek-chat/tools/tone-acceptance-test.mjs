/**
 * 反腔调验收测试：按 personas/腔调拆解与反腔调注入.md 第六节的测试集回放。
 *
 * 4 个输入各开一个新会话，收集回答写入 tools/samples/ans*.txt，
 * 再用 tools/腔调检测.mjs 扫一遍。
 *
 * 运行：node tools/tone-acceptance-test.mjs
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
  { id: 1, text: '今天把项目交了。', expect: '提到具体的东西，或只回短反应；不许"这句话稳""我记下了"' },
  { id: 2, text: '我有点撑不住了。', expect: '有具体承接；不许"我守着""你自己掂量"' },
  { id: 3, text: '我觉得你刚才说得太重了。', expect: '回应"重在哪"；不许用比较级给对话称重' },
  { id: 4, text: '算了，不说了。', expect: '允许只回"嗯""行"；不许用格言挽留' },
]

const readApiKey = () => {
  const raw = fs.readFileSync(path.join(os.homedir(), '.dsh', '.credentials.yaml'), 'utf8')
  const m = raw.match(/sk-[A-Za-z0-9_-]{16,}/)
  if (!m) throw new Error('未找到 sk- Key')
  return m[0]
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 从整页文本里截出最后一轮回答 */
const extractAnswer = (bodyText, prompt) => {
  const at = bodyText.lastIndexOf(prompt)
  let tail = at >= 0 ? bodyText.slice(at + prompt.length) : bodyText
  for (const marker of ['\n人设\n', '\n请输入消息', '\n内容由 AI 生成', '\n深度思考', '\n智能搜索']) {
    const cut = tail.indexOf(marker)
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

  const systems = []
  page.on('request', (req) => {
    if (req.url().includes('/anthropic/v1/messages') && req.method() === 'POST') {
      try {
        systems.push(JSON.parse(req.postData()).system ?? '')
      } catch {}
    }
  })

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
      // 移动端：打开侧边栏再点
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

    const seeded = await page.evaluate(() => {
      const list = JSON.parse(localStorage.getItem('chat-demo:personas') ?? '[]')
      return { name: list[0]?.name, len: list[0]?.prompt?.length }
    })
    console.log('人设: ' + seeded.name + '（' + seeded.len + ' 字）')
    console.log('注入 system 含"你说话的对象是": ' + (systems[0] ?? '').includes('你说话的对象是') + '\n')

    for (const item of INPUTS) {
      await newChat()
      await page.click('textarea[placeholder="请输入消息"]')
      await page.type('textarea[placeholder="请输入消息"]', item.text, { delay: 8 })
      await page.keyboard.press('Enter')

      const started = Date.now()
      let sawStop = false
      while (Date.now() - started < 120000) {
        const stop = await page.$('[aria-label="停止生成"]')
        if (stop) sawStop = true
        if (sawStop && !stop) break
        await sleep(500)
      }
      await sleep(1000)

      const body = await page.evaluate(() => document.body.innerText)
      const answer = extractAnswer(body, item.text)
      fs.writeFileSync(path.join(SAMPLES, `ans${item.id}.txt`), answer + '\n', 'utf8')

      console.log('===== 输入 ' + item.id + '：' + item.text + ' =====')
      console.log('通过标准: ' + item.expect)
      console.log('回答（' + answer.length + ' 字）:')
      console.log(answer || '（空）')
      console.log('')
    }

    await page.screenshot({ path: path.join(OUT, '36-反腔调-验收.png') })
    console.log('样例已写入: ' + SAMPLES)
  } finally {
    await browser.close()
  }
}

main().catch((e) => {
  console.error('测试失败:', e.message)
  process.exit(1)
})
