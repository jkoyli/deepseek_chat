#!/usr/bin/env node
/**
 * 手机聊天工具 · 本地静态服务器
 *
 * 用途：把 chat-demo 构建产物 dist/ 以 HTTP 形式发布到局域网，
 *       手机在同一 Wi-Fi 下用浏览器访问即可使用（浏览器直接请求 DeepSeek API）。
 *
 * 用法：
 *   node serve.mjs                 # 默认 0.0.0.0:8090
 *   node serve.mjs --port 9000     # 换端口
 *   node serve.mjs --root ./dist   # 换目录
 *
 * 说明：服务器只分发静态文件，不接触 API Key，也不代理任何对话内容。
 */

import http from 'node:http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))

const argv = process.argv.slice(2)
const getArg = (name, fallback) => {
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback
}

const PORT = Number(getArg('--port', process.env.CHAT_PORT || 8090))
const HOST = getArg('--host', '0.0.0.0')
const ROOT = path.resolve(HERE, getArg('--root', path.join('chat-demo', 'dist')))

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
}

const sendFile = async (res, filePath, { cache }) => {
  const ext = path.extname(filePath).toLowerCase()
  const type = MIME[ext] || 'application/octet-stream'
  res.writeHead(200, {
    'Content-Type': type,
    'Cache-Control': cache ? 'public, max-age=3600' : 'no-cache',
    // 允许从其他源引用（例如未来接入隧道/反代），不影响本机使用
    'Access-Control-Allow-Origin': '*',
    'X-Content-Type-Options': 'nosniff',
  })
  createReadStream(filePath).pipe(res)
}

const server = http.createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' })
    res.end('Method Not Allowed')
    return
  }

  let urlPath
  try {
    urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
  } catch {
    res.writeHead(400).end('Bad Request')
    return
  }

  // 防目录穿越
  const rel = urlPath.replace(/^\/+/, '')
  let filePath = path.resolve(ROOT, rel)

  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403).end('Forbidden')
    return
  }

  try {
    let info = await stat(filePath)
    if (info.isDirectory()) {
      filePath = path.join(filePath, 'index.html')
      info = await stat(filePath)
    }
    // 静态资源长缓存，入口页不缓存，便于更新后刷新即生效
    const isEntry = filePath.endsWith('index.html')
    await sendFile(res, filePath, { cache: !isEntry })
  } catch {
    // SPA 回退
    try {
      await sendFile(res, path.join(ROOT, 'index.html'), { cache: false })
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Not Found')
    }
  }
})

const lanAddresses = () =>
  Object.values(os.networkInterfaces())
    .flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal)
    .map((n) => n.address)

server.listen(PORT, HOST, () => {
  // 注意：这里只用 ASCII 输出。Node 的 stdout 是 UTF-8，Windows PowerShell 5.1
  // 控制台默认按 GBK 解码，中文会变成乱码。中文提示统一由 start-chat.ps1 打印。
  console.log('')
  console.log('  ============================================')
  console.log('   DeepSeek Chat - static web server (no backend)')
  console.log('  ============================================')
  console.log('')
  console.log('   PC    :  http://127.0.0.1:' + PORT)
  for (const ip of lanAddresses()) {
    console.log('   Phone :  http://' + ip + ':' + PORT)
  }
  console.log('')
  console.log('   Keep this window open. Press Ctrl+C to stop.')
  console.log('')
})

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error('Port ' + PORT + ' is already in use. Start with a different port: --port 8091')
  } else {
    console.error('Failed to start: ' + err.message)
  }
  process.exit(1)
})
