/**
 * 真机检查：读取 App 内 localStorage 的人设内容，确认版本与是否含新规则。
 * 前置：已安装 debug 版；adb forward tcp:9222...
 *
 * 运行：node tools/check-device-persona.mjs
 */

import puppeteer from 'puppeteer-core'

const ENDPOINT = process.env.CDP_ENDPOINT || 'ws://127.0.0.1:9222/devtools/browser'

const main = async () => {
  const browser = await puppeteer.connect({ browserWSEndpoint: ENDPOINT, defaultViewport: null })
  const pages = await browser.pages()
  const page = pages.find((p) => p.url().includes('localhost')) ?? pages[0]
  if (!page) throw new Error('没找到 WebView 页面')

  const info = await page.evaluate(() => {
    const list = JSON.parse(localStorage.getItem('chat-demo:personas') ?? '[]')
    return {
      count: list.length,
      name: list[0]?.name,
      len: list[0]?.prompt?.length,
      hasEllipsisRule: (list[0]?.prompt ?? '').includes('半截断言'),
      defaultId: localStorage.getItem('chat-demo:default-persona'),
      seeded: localStorage.getItem('chat-demo:personas-seeded'),
      apiKeySet: Boolean(localStorage.getItem('chat-demo:api-key')),
    }
  })

  console.log('人设条数: ' + info.count)
  console.log('名称: ' + info.name)
  console.log('提示词字数: ' + info.len)
  console.log('含「半截断言」规则: ' + info.hasEllipsisRule)
  console.log('默认人设: ' + info.defaultId)
  console.log('已播种标记: ' + info.seeded)
  console.log('API Key 仍在: ' + info.apiKeySet)

  browser.disconnect()
}

main().catch((e) => {
  console.error('检查失败:', e.message)
  process.exit(1)
})
