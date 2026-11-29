/**
 * 验证工具前端：附件与「智能搜索」可以同时开启，且同一轮里两者都生效。
 * 用浏览器版跑（与 APK 内是同一份前端代码）。
 *
 * 运行：node tools/web-file-search-test.mjs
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
const SECRET = '紫荆-7391'

const readApiKey = () => {
  const raw = fs.readFileSync(path.join(os.homedir(), '.dsh', '.credentials.yaml'), 'utf8')
  const m = raw.match(/sk-[A-Za-z0-9_-]{16,}/)
  if (!m) throw new Error('未找到 sk- Key')
  return m[0]
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const main = async () => {
  const notePath = path.join(HERE, '..', 'screenshots', 'attach-note.txt')
  fs.writeFileSync(notePath, `内部资料（测试用）\n本文件的口令是：${SECRET}\n`, 'utf8')

  const browser = await puppeteer.launch({
    executablePath: EDGE,
    headless: true,
    args: ['--no-sandbox', '--lang=zh-CN'],
  })
  const page = await browser.newPage()
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 })

  const apiCalls = []
  page.on('request', (req) => {
    if (!req.url().includes('api.deepseek.com')) return
    let body = ''
    try {
      body = req.postData() ?? ''
    } catch {}
    apiCalls.push({
      url: req.url().replace('https://api.deepseek.com', ''),
      method: req.method(),
      hasSearch: body.includes('deepseek_web_search'),
      hasDocument: body.includes('"document"'),
    })
  })

  try {
    await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 30000 })
    await page.evaluate((key) => {
      localStorage.setItem('chat-demo:api-key', key)
      localStorage.setItem('chat-demo:locale', 'zh-CN')
      localStorage.setItem('chat-demo:thinking', 'false')
      localStorage.setItem('chat-demo:search', 'false')
    }, readApiKey())
    await page.reload({ waitUntil: 'networkidle2' })
    await page.waitForSelector('textarea[placeholder="请输入消息"]', { timeout: 20000 })
    await sleep(800)

    // 1) 先开「智能搜索」
    await page.click('[aria-label="智能搜索"]')
    await sleep(400)
    const searchOn = await page.$eval('[aria-label="智能搜索"]', (el) => el.getAttribute('aria-pressed'))
    console.log('[1] 开启智能搜索: aria-pressed=' + searchOn)

    // 2) 再附加文件
    const input = await page.$('input[type="file"]')
    await input.uploadFile(notePath)
    // 等附件上传完成（附件卡片出现、发送按钮可用）
    await sleep(5000)
    const afterAttach = await page.$eval('[aria-label="智能搜索"]', (el) => el.getAttribute('aria-pressed'))
    const pageText = await page.evaluate(() => document.body.innerText)
    console.log('[2] 附加文件后，智能搜索仍开启: ' + (afterAttach === 'true'))
    console.log('    附件是否出现在输入框: ' + pageText.includes('attach-note.txt'))

    // 3) 发问：既要读文件又要联网
    await page.click('textarea[placeholder="请输入消息"]')
    await page.type(
      'textarea[placeholder="请输入消息"]',
      '附件里的口令是什么？另外联网查一下今天杭州的天气。',
      { delay: 8 }
    )
    await page.keyboard.press('Enter')

    const started = Date.now()
    let sawStop = false
    while (Date.now() - started < 180000) {
      const stop = await page.$('[aria-label="停止生成"]')
      if (stop) sawStop = true
      if (sawStop && !stop) break
      await sleep(600)
    }
    await sleep(1200)

    const reply = await page.evaluate(() => document.body.innerText)
    const readSecret = reply.includes(SECRET)
    const cited = /来源|引用|20 个网页|个网页|deepseek\.com|http/.test(reply)

    console.log('[3] 同一轮请求里：')
    const mainCall = apiCalls.filter((c) => c.url.includes('/messages') && c.method === 'POST').pop()
    if (mainCall) {
      console.log('    请求同时含 search 工具: ' + mainCall.hasSearch)
      console.log('    请求同时含 document 块: ' + mainCall.hasDocument)
    }
    console.log('    回答读到文件口令: ' + readSecret)
    console.log('    回答带联网来源: ' + cited)
    await page.screenshot({ path: path.join(OUT, '32-文件加联网同时生效.png') })

    const ok = afterAttach === 'true' && readSecret && mainCall?.hasSearch && mainCall?.hasDocument
    console.log('\n结论: ' + (ok ? '✅ 本工具支持「附件 + 联网搜索」同时开启，且同一轮都生效' : '⚠️ 有检查项未通过'))
  } finally {
    await browser.close()
  }
}

main().catch((e) => {
  console.error('测试失败:', e.message)
  process.exit(1)
})
