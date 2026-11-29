/**
 * 端到端验证「思考强度」下拉：
 *   1. 深度思考关闭时，下拉不出现
 *   2. 打开深度思考后，下拉出现并可选择
 *   3. 选择「最高」后，请求体真的带上 output_config.effort = "max"
 *   4. 该设置被持久化到 localStorage
 *
 * 运行：node tools/effort-test.mjs
 */

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.resolve(HERE, '..', 'screenshots')
const BASE = process.env.CHAT_BASE || 'http://127.0.0.1:8090'
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'

const readApiKey = () => {
  const raw = fs.readFileSync(path.join(os.homedir(), '.dsh', '.credentials.yaml'), 'utf8')
  const m = raw.match(/sk-[A-Za-z0-9_-]{16,}/)
  if (!m) throw new Error('未找到 sk- Key')
  return m[0]
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const main = async () => {
  const apiKey = readApiKey()
  const browser = await puppeteer.launch({
    executablePath: EDGE,
    headless: true,
    args: ['--no-sandbox', '--lang=zh-CN'],
  })
  const page = await browser.newPage()
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 })

  /** 抓取对话请求体 */
  const bodies = []
  page.on('request', (req) => {
    if (req.url().includes('/anthropic/v1/messages') && req.method() === 'POST') {
      try {
        bodies.push(JSON.parse(req.postData()))
      } catch {}
    }
  })

  const waitTextarea = () => page.waitForSelector('textarea', { timeout: 20000 })
  const waitDone = async () => {
    const started = Date.now()
    while (Date.now() - started < 150000) {
      const stop = await page.$('[aria-label="停止生成"]')
      if (!stop && Date.now() - started > 2000) return
      await sleep(500)
    }
  }

  try {
    await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 30000 })
    // 只注入 key，保持深度思考默认关闭
    await page.evaluate((key) => {
      localStorage.setItem('chat-demo:api-key', key)
      localStorage.setItem('chat-demo:locale', 'zh-CN')
      localStorage.setItem('chat-demo:thinking', 'false')
      localStorage.setItem('chat-demo:effort', 'high')
    }, apiKey)
    await page.reload({ waitUntil: 'networkidle2' })
    await waitTextarea()
    await sleep(1000)

    // 1) 思考关闭时不应出现下拉
    const before = await page.$('[aria-label="思考强度"]')
    console.log('[1] 深度思考关闭时，下拉存在: ' + (before !== null) + '（应为 false）')
    await page.screenshot({ path: path.join(OUT, '05-思考关闭.png') })

    // 2) 打开深度思考
    await page.click('[aria-label="深度思考"]')
    await sleep(800)
    const after = await page.$('[aria-label="思考强度"]')
    console.log('[2] 打开深度思考后，下拉出现: ' + (after !== null) + '（应为 true）')

    // 3) 选「最高」
    await page.select('[aria-label="思考强度"]', 'max')
    await sleep(400)
    const stored = await page.evaluate(() => localStorage.getItem('chat-demo:effort'))
    console.log('[3] 选择后 localStorage 中的强度: ' + stored + '（应为 max）')
    await page.screenshot({ path: path.join(OUT, '06-思考强度下拉.png') })

    // 4) 发一条消息，检查请求体
    await page.click('textarea')
    await page.type('textarea', '简单说一下什么是二分查找。', { delay: 10 })
    await page.keyboard.press('Enter')
    await waitDone()
    await sleep(1200)

    console.log('\n[4] 抓到的对话请求：')
    let ok = false
    for (const b of bodies) {
      const t = b.thinking?.type
      const e = b.output_config?.effort
      console.log('    thinking=' + t + '  output_config.effort=' + e)
      if (t === 'enabled' && e === 'max') ok = true
    }
    console.log('\n结果: ' + (ok ? '✅ 请求体确实带上了 effort=max' : '❌ 未带上 effort=max'))
    await page.screenshot({ path: path.join(OUT, '07-带强度回答.png') })

    // 5) 关闭思考后再发一条，应不再带 output_config
    await page.click('[aria-label="深度思考"]')
    await sleep(500)
    const bodiesBefore = bodies.length
    await page.click('textarea')
    await page.type('textarea', '再简单说一句。', { delay: 10 })
    await page.keyboard.press('Enter')
    await waitDone()
    await sleep(1000)
    if (bodies.length > bodiesBefore) {
      const b = bodies[bodies.length - 1]
      console.log('[5] 关闭思考后的请求: thinking=' + b.thinking?.type + '  output_config=' + JSON.stringify(b.output_config ?? null) + '（应为 disabled / null）')
    }
  } finally {
    await browser.close()
  }
}

main().catch((e) => {
  console.error('验证失败:', e.message)
  process.exit(1)
})
