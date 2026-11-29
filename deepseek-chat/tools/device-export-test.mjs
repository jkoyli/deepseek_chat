/**
 * 真机导出测试：设置 → 数据管理 → 导出所有历史对话
 * 预期：APK 内写入缓存后弹出系统分享面板（而不是无反应的下载）。
 *
 * 运行：node tools/device-export-test.mjs
 */

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.resolve(HERE, '..', 'screenshots')
const ENDPOINT = process.env.CDP_ENDPOINT || 'ws://127.0.0.1:9222/devtools/browser'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const clickIfFound = (page, label) =>
  page.evaluate((text) => {
    const byAria = document.querySelector(`[aria-label="${text}"]`)
    if (byAria) {
      byAria.click()
      return 'aria'
    }
    const btn = [...document.querySelectorAll('button')].find(
      (b) => (b.textContent ?? '').trim() === text
    )
    if (btn) {
      btn.click()
      return 'text'
    }
    return null
  }, label)

const main = async () => {
  const browser = await puppeteer.connect({ browserWSEndpoint: ENDPOINT, defaultViewport: null })
  const pages = await browser.pages()
  const page = pages.find((p) => p.url().includes('localhost')) ?? pages[0]
  if (!page) throw new Error('没找到 WebView 页面')

  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })

  // 回到前台并打开设置
  await page.evaluate(() => {
    try {
      window.Capacitor?.Plugins?.AppUpdater
    } catch {}
  })
  await sleep(300)

  if (await clickIfFound(page, '打开边栏')) {
    await sleep(700)
  }
  await clickIfFound(page, '设置')
  await sleep(900)
  await clickIfFound(page, '数据管理')
  await sleep(900)

  const before = await page.evaluate(() => document.body.innerText)
  console.log('[1] 数据管理页: ' + (before.includes('导出所有历史对话') ? '正常' : '异常'))
  await page.screenshot({ path: path.join(OUT, '27-导出前.png') })

  const clicked = await clickIfFound(page, '下载')
  console.log('[2] 点击「下载」按钮: ' + (clicked ?? '未找到'))

  await sleep(3500)
  const after = await page.evaluate(() => document.body.innerText).catch(() => '')
  const toast = after.split('\n').find((l) => l.includes('备份已生成') || l.includes('分享'))
  console.log('[3] 页面提示: ' + (toast ?? '（无，可能已被分享面板遮挡）'))
  console.log('[4] 运行时错误: ' + (errors.length ? errors.slice(0, 2).join(' | ') : '无'))

  browser.disconnect()
}

main().catch((e) => {
  console.error('导出测试失败:', e.message)
  process.exit(1)
})
