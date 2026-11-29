/**
 * 说话风格实测：内置「说话方式」人设生效后，模型的输出是否真的去掉了 AI 腔。
 * 检查：禁用词、结构化痕迹（列表/编号）、排比式总结。
 *
 * 运行：node tools/style-test.mjs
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

const BANNED = [
  '说到底',
  '本质上',
  '归根结底',
  '总的来说',
  '综上所述',
  '不得不说',
  '首先',
  '其次',
  '最后',
  '总之',
  '值得一提的是',
  '这条我认',
  '比之前好',
]

const PROMPTS = ['介绍一下杭州', '我最近有点焦虑', '为什么天空是蓝色的']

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
        systems.push(JSON.parse(req.postData()).system ?? '')
      } catch {}
    }
  })

  const assistantText = () =>
    page.evaluate(() => {
      const nodes = [...document.querySelectorAll('[class*="message"], [class*="reply"], article')]
      return nodes.map((n) => n.innerText ?? '').join('\n')
    })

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

    for (const [index, prompt] of PROMPTS.entries()) {
      const before = systems.length
      await page.click('textarea[placeholder="请输入消息"]')
      await page.type('textarea[placeholder="请输入消息"]', prompt, { delay: 8 })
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

      const full = await page.evaluate(() => document.body.innerText)
      // 取最后一轮回答：从最后一条用户消息之后的内容里截
      const tail = full.slice(full.lastIndexOf(prompt) + prompt.length)
      const answer = tail.split('内容由 AI 生成')[0].trim()
      const hits = BANNED.filter((w) => answer.includes(w))
      const hasList = /(^|\n)\s*(\d+[.、)]|[-*•])\s/.test(answer)
      const hasHeading = /(^|\n)#{1,4}\s/.test(answer)
      const sentences = answer.split(/[。！？\n]/).filter((s) => s.trim())
      const avgLen = sentences.length
        ? Math.round(sentences.reduce((n, s) => n + s.trim().length, 0) / sentences.length)
        : 0

      console.log('\n===== 场景 ' + (index + 1) + '：' + prompt + ' =====')
      console.log('  字数: ' + answer.length + '  平均句长: ' + avgLen + ' 字')
      console.log('  含列表/编号: ' + hasList + '  含标题: ' + hasHeading)
      console.log('  命中禁用词: ' + (hits.length ? hits.join('、') : '无'))
      console.log('  system 是否带人设: ' + (systems[before]?.includes('怎么说话') ?? false))
      console.log('  回答:\n' + answer.slice(0, 500))
    }

    await page.screenshot({ path: path.join(OUT, '35-说话方式-三场景.png') })
    console.log('\n截图: ' + path.join(OUT, '35-说话方式-三场景.png'))
  } finally {
    await browser.close()
  }
}

main().catch((e) => {
  console.error('测试失败:', e.message)
  process.exit(1)
})
