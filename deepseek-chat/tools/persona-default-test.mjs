/**
 * 验证「内置默认人设」：
 *   1. 首次运行自动写入人设库并设为默认
 *   2. 反复刷新不会重复写入
 *   3. 请求的 system 只含人设，不再拼接内置身份句
 *
 * 运行：node tools/persona-default-test.mjs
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

  const systems = []
  page.on('request', (req) => {
    if (req.url().includes('/anthropic/v1/messages') && req.method() === 'POST') {
      try {
        const body = JSON.parse(req.postData())
        systems.push(body.system ?? '')
      } catch {}
    }
  })

  try {
    await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 30000 })
    // 模拟首次运行：清掉人设相关存储
    await page.evaluate(() => {
      localStorage.clear()
    })
    await page.reload({ waitUntil: 'networkidle2' })
    await page.waitForSelector('textarea[placeholder="请输入消息"]', { timeout: 20000 })
    await sleep(800)

    const seeded = await page.evaluate(() => ({
      personas: JSON.parse(localStorage.getItem('chat-demo:personas') ?? '[]'),
      defaultId: localStorage.getItem('chat-demo:default-persona'),
      seededFlag: localStorage.getItem('chat-demo:personas-seeded'),
    }))
    console.log(
      '[1] 首次运行自动播种: ' +
        (seeded.personas.length === 1 && seeded.personas[0].name === '说话方式' && seeded.defaultId === seeded.personas[0].id
          ? '✅ 写入「说话方式」并设为默认'
          : '❌ 未正确播种: ' + JSON.stringify(seeded).slice(0, 200))
    )
    console.log('    提示词长度: ' + (seeded.personas[0]?.prompt?.length ?? 0) + ' 字')

    // 再刷新两次，确认不重复
    await page.reload({ waitUntil: 'networkidle2' })
    await sleep(600)
    await page.reload({ waitUntil: 'networkidle2' })
    await sleep(600)
    const again = await page.evaluate(
      () => JSON.parse(localStorage.getItem('chat-demo:personas') ?? '[]').length
    )
    console.log('[2] 重复刷新后人设条数: ' + again + (again === 1 ? ' ✅ 未重复' : ' ❌ 重复播种'))

    // 首屏应显示人设入口「鱼」
    const barLabel = await page.evaluate(() => {
      const el = document.querySelector('button[aria-label^="人设:"]')
      return el?.getAttribute('aria-label') ?? null
    })
    console.log('[3] 首屏人设入口: ' + (barLabel ?? '未找到') + (barLabel?.includes('说话方式') ? ' ✅' : ' ❌'))
    await page.screenshot({ path: path.join(OUT, '33-默认人设-首屏.png') })

    // 发消息，检查 system
    await page.evaluate((key) => {
      localStorage.setItem('chat-demo:api-key', key)
      localStorage.setItem('chat-demo:locale', 'zh-CN')
    }, readApiKey())
    await page.reload({ waitUntil: 'networkidle2' })
    await page.waitForSelector('textarea[placeholder="请输入消息"]', { timeout: 20000 })
    await sleep(800)

    await page.click('textarea[placeholder="请输入消息"]')
    await page.type('textarea[placeholder="请输入消息"]', '你好，今天想吃什么？', { delay: 8 })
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

    const system = systems[systems.length - 1] ?? ''
    const hasPersona = system.includes('怎么说话')
    const hasBuiltin = system.includes('由深度求索公司创造')
    console.log('[4] 请求 system 含人设: ' + hasPersona)
    console.log('[5] 请求 system 含内置身份句: ' + hasBuiltin + (hasBuiltin ? ' ❌ 应去掉' : ' ✅ 已跳过'))
    console.log('    system 开头: ' + JSON.stringify(system.slice(0, 40)) + '…')
    console.log('    system 结尾: ' + JSON.stringify(system.slice(-40)))

    const reply = await page.evaluate(() => document.body.innerText)
    console.log('[6] 回答节选: ' + reply.split('\n').filter((l) => l.trim()).slice(-4).join(' | ').slice(0, 160))
    await page.screenshot({ path: path.join(OUT, '34-默认人设-对话.png') })

    const ok = seeded.personas[0]?.name === '说话方式' && again === 1 && hasPersona && !hasBuiltin
    console.log('\n结论: ' + (ok ? '✅ 默认人设生效，内置身份句已跳过' : '⚠️ 有检查项未通过'))
  } finally {
    await browser.close()
  }
}

main().catch((e) => {
  console.error('测试失败:', e.message)
  process.exit(1)
})
