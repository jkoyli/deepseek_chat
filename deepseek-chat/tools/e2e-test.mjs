/**
 * 端到端验证：手机视口下，浏览器直连 DeepSeek API 的聊天是否真的可用。
 *
 * 做三件事：
 *   1. 用 iPhone 视口加载本地页面，注入 API Key（不打印 Key）
 *   2. 发一条普通消息，验证流式输出
 *   3. 打开「智能搜索」，验证服务端联网搜索 + 来源引用
 *
 * 运行：node tools/e2e-test.mjs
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

fs.mkdirSync(OUT, { recursive: true })

/** 从 DSH 凭据库读取 API Key（仅用于本地验证，绝不打印） */
const readApiKey = () => {
  const file = path.join(os.homedir(), '.dsh', '.credentials.yaml')
  const raw = fs.readFileSync(file, 'utf8')
  const m = raw.match(/sk-[A-Za-z0-9_-]{16,}/)
  if (!m) throw new Error('未在凭据库中找到 sk- 开头的 Key')
  return m[0]
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const apiCalls = []

const main = async () => {
  const apiKey = readApiKey()
  console.log('API Key 已读取（长度 ' + apiKey.length + '，不打印内容）')

  const browser = await puppeteer.launch({
    executablePath: EDGE,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--lang=zh-CN'],
  })

  const page = await browser.newPage()
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 })
  await page.setUserAgent(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
  )
  page.on('console', (msg) => {
    const t = msg.text()
    if (t.includes('error') || t.includes('Error')) console.log('  [console] ' + t.slice(0, 200))
  })
  page.on('response', async (res) => {
    const url = res.url()
    if (!url.includes('api.deepseek.com')) return
    const req = res.request()
    let body = ''
    try { body = req.postData() || '' } catch {}
    const hasSearch = body.includes('deepseek_web_search')
    apiCalls.push({ url: url.replace('https://api.deepseek.com', ''), status: res.status(), hasSearch, method: req.method() })
    console.log('  [API] ' + req.method() + ' ' + url.replace('https://api.deepseek.com', '') + ' -> ' + res.status() + (hasSearch ? ' [含联网搜索]' : ''))
  })

  const waitTextarea = () => page.waitForSelector('textarea', { timeout: 20000 })

  /** 等待一次回答结束：出现「停止生成」后消失，或文本长时间稳定 */
  const waitAnswerDone = async (label) => {
    let sawStop = false
    const started = Date.now()
    while (Date.now() - started < 180000) {
      const state = await page.evaluate(() => {
        const stop = !!document.querySelector('[aria-label="停止生成"]')
        const ta = document.querySelector('textarea')
        return { stop, disabled: ta ? ta.disabled : true, len: document.body.innerText.length }
      })
      if (state.stop) sawStop = true
      if (sawStop && !state.stop) { await sleep(800); return 'stopped' }
      if (!sawStop && !state.disabled && state.len > 0 && Date.now() - started > 6000) return 'idle'
      await sleep(500)
    }
    throw new Error('等待回答超时：' + label)
  }

  const ask = async (text) => {
    const ta = await page.$('textarea')
    await ta.click()
    await page.type('textarea', text, { delay: 12 })
    await page.keyboard.press('Enter')
    await waitAnswerDone(text)
  }

  const bodyText = () => page.evaluate(() => document.body.innerText)

  try {
    // ---------- 1. 首屏 ----------
    await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 30000 })
    await page.evaluate((key) => {
      localStorage.setItem('chat-demo:api-key', key)
      localStorage.setItem('chat-demo:locale', 'zh-CN')
      localStorage.setItem('chat-demo:thinking', 'false')
      localStorage.setItem('chat-demo:search', 'false')
    }, apiKey)
    await page.reload({ waitUntil: 'networkidle2' })
    await waitTextarea()
    await sleep(1200)
    await page.screenshot({ path: path.join(OUT, '01-首屏.png') })
    const hasInput = (await page.$('textarea')) !== null
    const home = await bodyText()
    console.log('[1] 首屏已加载，输入框: ' + hasInput + '，Key 状态: ' + (home.includes('API Key') ? '仍需填 Key' : '已进入对话'))

    // PWA 资源检查（添加到主屏幕所需）
    const assets = await page.evaluate(async (base) => {
      const out = []
      for (const f of ['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png']) {
        try {
          const r = await fetch(base + '/' + f, { cache: 'no-store' })
          out.push(f + ' -> ' + r.status)
        } catch (e) { out.push(f + ' -> ERR') }
      }
      return out
    }, BASE)
    console.log('    PWA 资源: ' + assets.join('  |  '))

    // ---------- 2. 普通对话（验证流式） ----------
    const t0 = Date.now()
    await ask('用一句话介绍你自己，并说明你是什么模型。')
    const reply = await bodyText()
    const firstReplyOk = /DeepSeek|deepseek/.test(reply)
    console.log('[2] 首轮回答耗时 ' + ((Date.now() - t0) / 1000).toFixed(1) + 's，屏幕上出现模型自述: ' + firstReplyOk)
    await page.screenshot({ path: path.join(OUT, '02-对话.png') })

    // ---------- 3. 智能搜索 + 引用 ----------
    await page.evaluate(() => {
      localStorage.setItem('chat-demo:search', 'true')
      localStorage.setItem('chat-demo:thinking', 'true')
    })
    await page.reload({ waitUntil: 'networkidle2' })
    await waitTextarea()
    await sleep(800)
    await ask('联网搜索：DeepSeek 最近一次模型发布是什么？用一句话说明并给出来源。')
    const searchReply = await bodyText()
    const cited = /来源|引用|deepseek\.com|http/.test(searchReply)
    console.log('[3] 搜索轮完成，回答中可见来源/链接: ' + cited)
    await page.screenshot({ path: path.join(OUT, '03-联网搜索.png') })

    // ---------- 4. 刷新后历史是否保留（侧边栏里） ----------
    await page.reload({ waitUntil: 'networkidle2' })
    await waitTextarea()
    await sleep(1500)
    const menu = await page.$('[aria-label="打开边栏"]')
    if (menu) {
      await menu.click()
      await sleep(1500)
    }
    const afterReload = await bodyText()
    const historyKept = /DeepSeek|自我介绍|模型发布/.test(afterReload)
    console.log('[4] 刷新后侧边栏仍保留历史会话: ' + historyKept)
    await page.screenshot({ path: path.join(OUT, '04-历史记录.png') })

    // ---------- 汇总 ----------
    console.log('\n===== API 调用汇总 =====')
    apiCalls.forEach((c, i) => console.log('  ' + (i + 1) + '. ' + c.method + ' ' + c.url + ' -> ' + c.status + (c.hasSearch ? ' [联网搜索]' : '')))
    const ok = apiCalls.length > 0 && apiCalls.every((c) => c.status >= 200 && c.status < 300)
    console.log('\n结果: ' + (ok ? '✅ 全部 API 调用成功' : '⚠️ 有非 2xx 响应'))
    console.log('截图已保存到: ' + OUT)
  } finally {
    await browser.close()
  }
}

main().catch((e) => {
  console.error('\n❌ 验证失败:', e.message)
  process.exit(1)
})
