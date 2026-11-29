/**
 * 实测：同一个请求里同时使用「文件输入」和「联网搜索」是否被 API 允许。
 *
 * 步骤：
 *   1. 上传一个纯文本文件（purpose=user_data），拿到 file_id
 *   2. 发一条消息：document 块 + 提问（既要读文件,又要联网）
 *      tools 同时声明 deepseek_web_search + deepseek_read_url
 *   3. 观察 HTTP 状态、回答里是否包含文件内容、是否有联网搜索的 server_tool_use 块
 *
 * 运行：node tools/file-search-test.mjs
 */

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const BASE = 'https://api.deepseek.com'
const FILES_BETA = 'files-api-2025-04-14'

const readApiKey = () => {
  const raw = fs.readFileSync(path.join(os.homedir(), '.dsh', '.credentials.yaml'), 'utf8')
  const m = raw.match(/sk-[A-Za-z0-9_-]{16,}/)
  if (!m) throw new Error('未找到 sk- Key')
  return m[0]
}
const KEY = readApiKey()

const SECRET = '紫荆-7391'

const main = async () => {
  // ---------- 1. 上传文件 ----------
  const text = `内部资料（测试用）\n本文件的口令是：${SECRET}\n注意：这是一个只存在于文件里的暗号。\n`
  const form = new FormData()
  form.append('purpose', 'user_data')
  form.append('file', new Blob([text], { type: 'text/plain' }), 'secret-note.txt')

  const res = await fetch(`${BASE}/anthropic/v1/files`, {
    method: 'POST',
    headers: {
      'x-api-key': KEY,
      'anthropic-beta': FILES_BETA,
    },
    body: form,
  })
  const uploaded = await res.json()
  console.log('[1] 上传文件: HTTP ' + res.status)
  if (!res.ok) {
    console.log('    响应: ' + JSON.stringify(uploaded).slice(0, 300))
    process.exit(1)
  }
  const fileId = uploaded.id
  console.log('    file_id = ' + fileId)

  // ---------- 2. 同时声明文件 + 联网搜索 ----------
  const question =
    '第一，读附件里的文件，告诉我里面的口令是什么。' +
    '第二，联网搜索一下今天杭州的天气。两件事都要回答。'

  const body = {
    model: 'deepseek-flash',
    thinking: { type: 'enabled' },
    tools: [
      { type: 'deepseek_web_search', name: 'deepseek_web_search' },
      { type: 'deepseek_read_url', name: 'deepseek_read_url' },
    ],
    safety_check: { level: 'high' },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'document', source: { type: 'file', file_id: fileId } },
          { type: 'text', text: question },
        ],
      },
    ],
    stream: false,
  }

  const res2 = await fetch(`${BASE}/anthropic/v1/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': KEY,
      'anthropic-beta': FILES_BETA,
    },
    body: JSON.stringify(body),
  })
  const payload = await res2.json()
  console.log('\n[2] 文件 + 联网搜索 同时请求: HTTP ' + res2.status)

  if (!res2.ok) {
    console.log('    ❌ 被拒绝: ' + JSON.stringify(payload).slice(0, 500))
    process.exit(2)
  }

  const blocks = payload.content ?? []
  const kinds = blocks.map((b) => b.type + (b.kind ? `(${b.kind})` : ''))
  const answer = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n')
  const searched = blocks.some((b) => b.type === 'server_tool_use')
  const readSecret = answer.includes(SECRET)

  console.log('    内容块: ' + kinds.join(' → '))
  console.log('    使用了联网搜索: ' + (searched ? '是' : '否'))
  console.log('    读到了文件里的口令: ' + (readSecret ? '是' : '否'))
  console.log('    引用数量: ' + blocks.reduce((n, b) => n + (b.citations?.length ?? 0), 0))
  console.log('    用量: in=' + payload.usage?.input_tokens + ' out=' + payload.usage?.output_tokens)
  console.log('\n    回答节选: ' + answer.replace(/\s+/g, ' ').slice(0, 260))

  console.log(
    '\n结论: ' +
      (readSecret && searched
        ? '✅ 文件输入 + 联网搜索可以在同一请求内共存，且两者都生效'
        : searched
          ? '⚠️ 搜索生效，但文件内容未被使用（可能模型判断不需要）'
          : '⚠️ 请求成功但本次未触发联网搜索（模型自行判断）')
  )
}

main().catch((e) => {
  console.error('测试失败:', e.message)
  process.exit(1)
})
