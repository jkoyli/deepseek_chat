/**
 * 真机端到端测试（通过 adb 端口转发 + Chrome DevTools Protocol 驱动 Android WebView）
 *
 * 前置：
 *   adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>
 *   adb reverse tcp:8092 tcp:8092     （让手机能访问电脑上的更新服务）
 *
 * 运行：node tools/device-cdp-test.mjs
 */

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.resolve(HERE, '..', 'screenshots')
const ENDPOINT = process.env.CDP_ENDPOINT || 'ws://127.0.0.1:9222/devtools/browser'
const UPDATE_ADDR = process.env.UPDATE_ADDR || '127.0.0.1:8092'

const readApiKey = () => {
  const raw = fs.readFileSync(path.join(os.homedir(), '.dsh', '.credentials.yaml'), 'utf8')
  const m = raw.match(/sk-[A-Za-z0-9_-]{16,}/)
  if (!m) throw new Error('未找到 sk- Key')
  return m[0]
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const main = async () => {
  const browser = await puppeteer.connect({
    browserWSEndpoint: ENDPOINT,
    defaultViewport: null,
  })
  const pages = await browser.pages()
  const page = pages.find((p) => p.url().includes('localhost')) ?? pages[0]
  if (!page) throw new Error('没找到 WebView 页面')

  const errors = []
  const apiCalls = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('response', async (res) => {
    const url = res.url()
    if (!url.includes('api.deepseek.com')) return
    const req = res.request()
    let search = false
    try {
      search = (req.postData() ?? '').includes('deepseek_web_search')
    } catch {}
    apiCalls.push({ url: url.replace('https://api.deepseek.com', ''), status: res.status(), search })
  })

  const clickByAriaOrText = (label) =>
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
      throw new Error('找不到可点击元素: ' + text)
    }, label)

  /** React 受控输入需要原生 setter + input 事件 */
  const setInputValue = (selector, value) =>
    page.evaluate(
      (sel, val) => {
        const el = document.querySelector(sel)
        if (!el) throw new Error('找不到输入框: ' + sel)
        const proto =
          el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val)
        el.dispatchEvent(new Event('input', { bubbles: true }))
      },
      selector,
      value
    )

  const waitAnswer = async (timeout = 120000) => {
    const started = Date.now()
    let sawStop = false
    while (Date.now() - started < timeout) {
      const stop = await page.$('[aria-label="停止生成"]')
      if (stop) sawStop = true
      if (sawStop && !stop) {
        await sleep(800)
        return 'stopped'
      }
      if (!sawStop && Date.now() - started > 4000) return 'idle'
      await sleep(500)
    }
    return 'timeout'
  }

  // ---------- 1. 填 Key 并加载 ----------
  await page.evaluate((key) => {
    localStorage.setItem('chat-demo:api-key', key)
    localStorage.setItem('chat-demo:locale', 'zh-CN')
    localStorage.setItem('chat-demo:thinking', 'false')
    localStorage.setItem('chat-demo:search', 'false')
  }, readApiKey())
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.waitForSelector('textarea[placeholder="请输入消息"]', { timeout: 25000 })
  await sleep(1200)
  const home = await page.evaluate(() => document.body.innerText)
  console.log('[1] App 加载完成，进入对话界面: ' + !home.includes('输入 API Key 开始使用'))
  await page.screenshot({ path: path.join(OUT, '14-真机-已加载.png') })

  // ---------- 2. 真机发消息（真实 API） ----------
  const t0 = Date.now()
  await page.click('textarea[placeholder="请输入消息"]')
  await page.type('textarea[placeholder="请输入消息"]', '用一句话介绍你自己，并说明你是什么模型。', { delay: 15 })
  await page.keyboard.press('Enter')
  const state = await waitAnswer()
  const reply = await page.evaluate(() => document.body.innerText)
  const ok = /DeepSeek|deepseek/.test(reply)
  console.log('[2] 真机对话：' + state + '，耗时 ' + ((Date.now() - t0) / 1000).toFixed(1) + 's，出现模型自述: ' + ok)
  await page.screenshot({ path: path.join(OUT, '15-真机-对话.png') })

  // ---------- 3. 打开设置 → 应用更新 ----------
  const menu = await page.$('[aria-label="打开边栏"], [aria-label="收起边栏"]')
  if (menu) {
    await menu.click()
    await sleep(700)
  }
  await clickByAriaOrText('设置')
  await sleep(900)
  await clickByAriaOrText('应用更新')
  await sleep(900)

  const settingsText1 = await page.evaluate(() => document.body.innerText)
  const isNative = settingsText1.includes('当前版本')
  console.log('[3] 更新页在 APK 内可用（显示当前版本）: ' + isNative)
  const versionLine = settingsText1.split('\n').find((l, i, arr) => arr[i - 1]?.includes('当前版本')) ?? ''
  console.log('    当前版本: ' + versionLine.trim())

  // ---------- 4. 填电脑地址并检查更新 ----------
  await setInputValue('input[placeholder="192.168.1.5:8092"]', UPDATE_ADDR)
  await sleep(300)
  await clickByAriaOrText('检查更新')
  await sleep(2500)

  const settingsText2 = await page.evaluate(() => document.body.innerText)
  const latest = settingsText2.includes('已是最新版本')
  const available = /发现新版本/.test(settingsText2)
  const failed = /检查失败/.test(settingsText2)
  console.log('[4] 检查更新结果: ' + (latest ? '已是最新' : available ? '发现新版本' : failed ? '失败' : '未知'))
  if (failed) {
    const line = settingsText2.split('\n').find((l) => l.includes('检查失败'))
    console.log('    ' + (line ?? '').trim())
  }
  await page.screenshot({ path: path.join(OUT, '16-真机-更新页.png') })

  // ---------- 汇总 ----------
  console.log('\n===== API 调用 =====')
  apiCalls.forEach((c, i) => console.log('  ' + (i + 1) + '. POST ' + c.url + ' -> ' + c.status))
  console.log('\n运行时错误: ' + (errors.length ? errors.slice(0, 3).join(' | ') : '无'))
  console.log(
    '结论: ' +
      (ok && apiCalls.some((c) => c.status === 200) && (latest || available)
        ? '✅ 真机对话与更新检查均正常'
        : '⚠️ 有检查项未通过')
  )

  browser.disconnect()
}

main().catch((e) => {
  console.error('测试失败:', e.message)
  process.exit(1)
})
