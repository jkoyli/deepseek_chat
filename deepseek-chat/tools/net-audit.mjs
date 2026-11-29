/**
 * 网络审计：这个工具运行时到底请求了哪些主机？
 *
 * 目的：确认它是「自包含」的 —— 除了 DeepSeek API，不依赖任何 CDN / 第三方服务。
 * 运行：node tools/net-audit.mjs
 */

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'

const HERE = path.dirname(fileURLToPath(import.meta.url))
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

  /** @type {Map<string, {count:number, urls:Set<string>}>} */
  const hosts = new Map()
  page.on('request', (req) => {
    let host = ''
    let pathname = ''
    try {
      const u = new URL(req.url())
      host = u.origin
      pathname = u.pathname
    } catch {
      host = req.url().slice(0, 40) // data: / blob: 等
      pathname = ''
    }
    if (!hosts.has(host)) hosts.set(host, { count: 0, urls: new Set() })
    const h = hosts.get(host)
    h.count++
    if (pathname && h.urls.size < 6) h.urls.add(pathname)
  })

  try {
    await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 30000 })
    await page.evaluate((key) => {
      localStorage.setItem('chat-demo:api-key', key)
      localStorage.setItem('chat-demo:locale', 'zh-CN')
      localStorage.setItem('chat-demo:search', 'true')
      localStorage.setItem('chat-demo:thinking', 'false')
    }, apiKey)
    await page.reload({ waitUntil: 'networkidle2' })
    await page.waitForSelector('textarea', { timeout: 20000 })
    await sleep(800)

    // 发起一轮带联网搜索的对话，覆盖流式 + 搜索路径
    await page.click('textarea')
    await page.type('textarea', '联网搜索：用一句话说明今天有什么科技新闻。', { delay: 10 })
    await page.keyboard.press('Enter')

    const started = Date.now()
    while (Date.now() - started < 150000) {
      const stop = await page.$('[aria-label="停止生成"]')
      if (!stop) break
      await sleep(600)
    }
    await sleep(1500)

    console.log('\n===== 运行时实际请求的主机 =====')
    const rows = [...hosts.entries()].sort((a, b) => b[1].count - a[1].count)
    for (const [host, info] of rows) {
      console.log('  ' + host + '   请求 ' + info.count + ' 次')
      for (const u of info.urls) console.log('      ' + u)
    }

    const external = rows.filter(([h]) => !h.startsWith(BASE) && !h.startsWith('data:') && !h.startsWith('blob:'))
    console.log('\n结论：')
    console.log('  本地静态资源请求: ' + rows.filter(([h]) => h.startsWith(BASE)).length + ' 个主机')
    console.log('  外部主机: ' + (external.length ? external.map(([h]) => h).join(', ') : '无（除 API 外无任何第三方依赖）'))
  } finally {
    await browser.close()
  }
}

main().catch((e) => {
  console.error('审计失败:', e.message)
  process.exit(1)
})
