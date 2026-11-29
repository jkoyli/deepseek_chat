/**
 * 验证「应用更新」设置在非 APK 环境（浏览器）下能正常渲染、不报错。
 * 运行：node tools/update-ui-test.mjs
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
  const browser = await puppeteer.launch({
    executablePath: EDGE,
    headless: true,
    args: ['--no-sandbox', '--lang=zh-CN'],
  })
  const page = await browser.newPage()
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 })

  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })

  const clickByText = (text) =>
    page.evaluate((t) => {
      const el = [...document.querySelectorAll('button')].find(
        (b) => (b.textContent ?? '').trim() === t
      )
      if (!el) throw new Error('找不到按钮: ' + t)
      el.click()
    }, text)

  try {
    await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 30000 })
    await page.evaluate((key) => {
      localStorage.setItem('chat-demo:api-key', key)
      localStorage.setItem('chat-demo:locale', 'zh-CN')
    }, readApiKey())
    await page.reload({ waitUntil: 'networkidle2' })
    await page.waitForSelector('textarea[placeholder="请输入消息"]', { timeout: 20000 })
    await sleep(800)

    // 移动端先打开侧边栏，再点「设置」
    const menu = await page.$('[aria-label="打开边栏"]')
    if (menu) {
      await menu.click()
      await sleep(600)
    }
    await clickByText('设置')
    await sleep(900)

    // 切到「应用更新」
    await clickByText('应用更新')
    await sleep(800)

    const text = await page.evaluate(() => document.body.innerText)
    const hasHint = text.includes('网页版不需要更新')
    console.log('[1] 应用更新页渲染: ' + (text.includes('应用更新') ? '正常' : '异常'))
    console.log('[2] 浏览器环境提示「网页版不需要更新」: ' + hasHint)
    console.log('[3] 运行时错误: ' + (errors.length ? errors.slice(0, 3).join(' | ') : '无'))

    await page.screenshot({ path: path.join(OUT, '11-应用更新-网页版.png') })
    console.log('截图: ' + path.join(OUT, '11-应用更新-网页版.png'))
  } finally {
    await browser.close()
  }
}

main().catch((e) => {
  console.error('验证失败:', e.message)
  process.exit(1)
})
