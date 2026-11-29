/**
 * 端到端验证「人设 / 提示词注入」：
 *   1. 新会话首屏点开人设弹窗，填写并保存
 *   2. 发出的请求 system 里包含人设提示词（且保留内置身份说明）
 *   3. 之后的「新会话」自动继承默认人设
 *   4. 单个会话可改人设，只影响该会话后续请求
 *
 * 运行：node tools/persona-test.mjs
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

const PERSONA_A = {
  name: '严谨技术顾问',
  prompt: '你是一位严谨的技术顾问。所有回答都必须以【顾问】两个字开头。',
}
const PERSONA_B = {
  name: '简洁编辑',
  prompt: '你是一位简洁的编辑。所有回答都必须以【编辑】两个字开头。',
}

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

  const systems = []
  page.on('request', (req) => {
    if (req.url().includes('/anthropic/v1/messages') && req.method() === 'POST') {
      try {
        const body = JSON.parse(req.postData())
        systems.push(body.system ?? '')
      } catch {}
    }
  })

  const clickByText = (text) =>
    page.evaluate((t) => {
      const btn = [...document.querySelectorAll('button')].find(
        (b) => (b.textContent ?? '').trim() === t
      )
      if (!btn) throw new Error('找不到按钮: ' + t)
      btn.click()
    }, text)

  const openPersonaDialog = async () => {
    const bar = await page.$('button[aria-label="设置人设"], button[aria-label^="人设:"]')
    if (!bar) throw new Error('找不到人设入口')
    await bar.click()
    await page.waitForSelector('input[placeholder*="严谨"], textarea', { timeout: 8000 })
    await sleep(400)
  }

  const fillAndApply = async ({ name, prompt }, applyText) => {
    // React 受控组件必须走原生 value setter + input 事件，直接改 .value 不会同步状态
    await page.evaluate(() => {
      const setValue = (el, value) => {
        if (!el) return
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set
        setter.call(el, value)
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }
      setValue(document.querySelector('input[placeholder*="严谨"]'), '')
      setValue(document.querySelector('textarea[placeholder*="描述角色"]'), '')
    })
    await page.type('input[placeholder*="严谨"]', name, { delay: 5 })
    await page.type('textarea[placeholder*="描述角色"]', prompt, { delay: 5 })
    await sleep(300)
    await clickByText(applyText)
    await sleep(600)
  }

  const sendMessage = async (text) => {
    const before = systems.length
    await page.click('textarea[placeholder="请输入消息"]')
    await page.type('textarea[placeholder="请输入消息"]', text, { delay: 8 })
    await page.keyboard.press('Enter')
    const started = Date.now()
    while (Date.now() - started < 120000) {
      const stop = await page.$('[aria-label="停止生成"]')
      if (!stop && Date.now() - started > 2500) break
      await sleep(500)
    }
    await sleep(1000)
    return systems.length > before ? systems[systems.length - 1] : null
  }

  try {
    await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 30000 })
    // 清空历史数据，保证测试从零开始
    await page.evaluate((key) => {
      localStorage.clear()
      localStorage.setItem('chat-demo:api-key', key)
      localStorage.setItem('chat-demo:locale', 'zh-CN')
      localStorage.setItem('chat-demo:thinking', 'false')
      localStorage.setItem('chat-demo:search', 'false')
    }, apiKey)
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          const req = indexedDB.deleteDatabase('chat-demo')
          req.onsuccess = req.onerror = req.onblocked = () => resolve(null)
        })
    )
    await page.reload({ waitUntil: 'networkidle2' })
    await page.waitForSelector('textarea[placeholder="请输入消息"]', { timeout: 20000 })
    await sleep(800)

    // ---------- 1. 首屏设置人设 ----------
    const barBefore = await page.$('button[aria-label="设置人设"]')
    console.log('[1] 首屏无人设时显示「设置人设」入口: ' + (barBefore !== null))
    await openPersonaDialog()
    await page.screenshot({ path: path.join(OUT, '08-人设弹窗.png') })
    await fillAndApply(PERSONA_A, '用于新会话')

    const stored = await page.evaluate(() => ({
      personas: JSON.parse(localStorage.getItem('chat-demo:personas') ?? '[]'),
      defaultId: localStorage.getItem('chat-demo:default-persona'),
    }))
    console.log(
      '[2] 保存后：人设库 ' +
        stored.personas.length +
        ' 条，默认已设置: ' +
        (stored.defaultId !== null) +
        '，名称: ' +
        (stored.personas[0]?.name ?? '')
    )
    const barAfter = await page.$(`button[aria-label="人设: ${PERSONA_A.name}"]`)
    console.log('[3] 首屏人设入口显示名称: ' + (barAfter !== null))
    await page.screenshot({ path: path.join(OUT, '09-人设已设置.png') })

    // ---------- 2. 发消息，检查 system ----------
    const system1 = await sendMessage('你好，介绍一下你自己。')
    const hasA = system1?.includes(PERSONA_A.prompt) ?? false
    const keepsBase = system1?.includes('DeepSeek') ?? false
    console.log('[4] 首轮请求 system 含人设: ' + hasA + '，仍含内置身份说明: ' + keepsBase)
    if (system1) console.log('    system = ' + JSON.stringify(system1.slice(0, 80)) + '...')
    await page.screenshot({ path: path.join(OUT, '10-人设生效回答.png') })

    // ---------- 3. 新会话继承默认人设 ----------
    const newChatBtn = await page.$('[aria-label="开启新对话"]')
    if (newChatBtn) await newChatBtn.click()
    else await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => (b.textContent ?? '').includes('开启新对话'))?.click())
    await sleep(1200)
    const inherited = await page.$(`button[aria-label="人设: ${PERSONA_A.name}"]`)
    console.log('[5] 新建会话自动继承默认人设: ' + (inherited !== null))

    const system2 = await sendMessage('再说一句。')
    console.log('[6] 新会话请求 system 含人设: ' + (system2?.includes(PERSONA_A.prompt) ?? false))

    // ---------- 4. 单会话改人设，不影响其他会话 ----------
    await openPersonaDialog()
    const checkbox = await page.$('input[type="checkbox"]')
    if (checkbox) await checkbox.click() // 取消「同时设为默认」
    await fillAndApply(PERSONA_B, '应用到本会话')
    const system3 = await sendMessage('继续。')
    const hasB3 = system3?.includes(PERSONA_B.prompt) ?? false
    const noA3 = !(system3?.includes(PERSONA_A.prompt) ?? false)
    console.log('[7] 改人设后本会话请求换成新人设: ' + hasB3 + '，不含旧人设: ' + noA3)
    if (system3) console.log('    system3 = ' + JSON.stringify(system3.slice(0, 120)) + '...')

    const finalState = await page.evaluate(() => ({
      personas: JSON.parse(localStorage.getItem('chat-demo:personas') ?? '[]').map((p) => p.name),
      defaultId: localStorage.getItem('chat-demo:default-persona'),
    }))
    console.log('[8] 人设库最终: ' + finalState.personas.join(' / ') + '，默认仍是 A: ' + (finalState.defaultId !== null))

    // ---------- 汇总 ----------
    const ok =
      barBefore !== null &&
      barAfter !== null &&
      hasA &&
      keepsBase &&
      inherited !== null &&
      (system2?.includes(PERSONA_A.prompt) ?? false) &&
      hasB3 &&
      noA3
    console.log('\n结果: ' + (ok ? '✅ 人设创建、注入、继承、单会话覆盖全部通过' : '⚠️ 有检查项未通过'))
    console.log('截图: ' + OUT)
  } finally {
    await browser.close()
  }
}

main().catch((e) => {
  console.error('验证失败:', e.message)
  process.exit(1)
})
