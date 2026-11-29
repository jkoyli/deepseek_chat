/**
 * 真机原地升级测试（第二阶段）：检查更新 → 下载并安装。
 *
 * 前置：手机已装同签名旧版本；电脑跑着更新服务且有更高版本的 APK。
 * 运行：node tools/device-upgrade-test.mjs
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const clickIfFound = (page, label) =>
  page.evaluate((text) => {
    const byAria = document.querySelector(`[aria-label="${text}"]`)
    if (byAria) {
      byAria.click()
      return true
    }
    const btn = [...document.querySelectorAll('button')].find(
      (b) => (b.textContent ?? '').trim() === text
    )
    if (btn) {
      btn.click()
      return true
    }
    return false
  }, label)

const setInputValue = (page, selector, value) =>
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

const main = async () => {
  const browser = await puppeteer.connect({ browserWSEndpoint: ENDPOINT, defaultViewport: null })
  const pages = await browser.pages()
  const page = pages.find((p) => p.url().includes('localhost')) ?? pages[0]
  if (!page) throw new Error('没找到 WebView 页面')

  const before = await page.evaluate(() => document.body.innerText)
  const inChat = before.includes('请输入消息')
  console.log('[0] 升级前界面: ' + before.split('\n').slice(0, 3).join(' / ').slice(0, 60))
  console.log('    聊天记录（升级前，用于对比）: ' + (before.match(/DeepSeek/g)?.length ?? 0) + ' 处提及')
  await page.screenshot({ path: path.join(OUT, '17-升级前.png') })

  // 打开设置 → 应用更新
  await clickIfFound(page, '打开边栏')
  await sleep(700)
  await clickIfFound(page, '设置')
  await sleep(900)
  await clickIfFound(page, '应用更新')
  await sleep(900)

  await setInputValue(page, 'input[placeholder="192.168.1.5:8092"]', UPDATE_ADDR)
  await sleep(300)
  await clickIfFound(page, '检查更新')
  await sleep(2500)

  const txt = await page.evaluate(() => document.body.innerText)
  const found = txt.match(/发现新版本\s*([\d.]+)/)
  console.log('[1] 检查更新: ' + (found ? '发现新版本 ' + found[1] : '未发现新版本'))
  await page.screenshot({ path: path.join(OUT, '18-发现新版本.png') })

  if (!found) {
    console.log('    页面文本片段: ' + txt.replace(/\n/g, ' | ').slice(0, 200))
    browser.disconnect()
    process.exit(2)
  }

  // 下载并安装
  const clicked = await clickIfFound(page, '下载并安装')
  console.log('[2] 点击「下载并安装」: ' + clicked)
  await sleep(1200)
  const during = await page.evaluate(() => document.body.innerText)
  const pct = during.match(/下载中\s*(\d+)%/)
  console.log('[3] 下载状态: ' + (pct ? pct[1] + '%' : '已进入安装阶段 / 已完成'))
  await page.screenshot({ path: path.join(OUT, '19-下载中.png') })

  await sleep(4000)
  const after = await page.evaluate(() => document.body.innerText).catch(() => '')
  const err = after.split('\n').find((l) => l.includes('检查失败') || l.includes('失败'))
  if (err) console.log('[4] 错误信息: ' + err.trim())
  console.log('[4] 预计系统安装器已弹出（下一步用 adb 截图确认）')

  browser.disconnect()
}

main().catch((e) => {
  console.error('升级测试失败:', e.message)
  process.exit(1)
})
