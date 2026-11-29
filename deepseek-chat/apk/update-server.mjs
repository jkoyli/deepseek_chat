/**
 * 局域网更新服务（给 APK 用）。
 *
 * 手机和电脑连同一个 Wi-Fi 时，APK 内「设置 → 应用更新」填上本机显示的地址即可：
 * 检查版本 → 下载 → 覆盖安装（签名一致，数据保留）。
 *
 * 同时提供一个网页，方便用手机浏览器直接下载 APK。
 *
 * 用法：node update-server.mjs [--port 8092]
 */

import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.join(HERE, 'dist')

const argv = process.argv.slice(2)
const getArg = (name, fallback) => {
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback
}
const PORT = Number(getArg('--port', process.env.UPDATE_PORT || 8092))
const HOST = getArg('--host', '0.0.0.0')

const json = (res, status, body) => {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
  })
  res.end(JSON.stringify(body))
}

/** 读取 make-apk.ps1 写下的 version.json；缺失时按目录里最新的 APK 兜底 */
const readManifest = () => {
  const versionFile = path.join(DIST, 'version.json')
  if (fs.existsSync(versionFile)) {
    const data = JSON.parse(fs.readFileSync(versionFile, 'utf8'))
    return { ...data, apkPath: data.apkPath }
  }
  const apks = fs.existsSync(DIST)
    ? fs.readdirSync(DIST).filter((f) => f.toLowerCase().endsWith('.apk') && !f.includes('debug'))
    : []
  if (apks.length === 0) {
    return null
  }
  const apkPath = apks[0]
  const apk = fs.statSync(path.join(DIST, apkPath))
  return { versionName: 'unknown', versionCode: 0, apkPath, size: apk.size, sha256: '' }
}

/** 通过反向代理 / 隧道访问时，靠 x-forwarded-proto 推断外部协议（cloudflared 会带上） */
const scheme = (req) => String(req.headers['x-forwarded-proto'] ?? 'http').split(',')[0].trim()

const lanAddresses = () =>
  Object.values(os.networkInterfaces())
    .flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal)
    .map((n) => n.address)

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost')
  const pathname = decodeURIComponent(url.pathname)

  // 更新清单
  if (pathname === '/update.json') {
    const manifest = readManifest()
    if (!manifest) {
      json(res, 404, { error: 'dist/ 下没有找到 APK，请先运行 make-apk.ps1' })
      return
    }
    const base = `${scheme(req)}://${req.headers.host}`
    json(res, 200, {
      versionName: manifest.versionName,
      versionCode: manifest.versionCode,
      size: manifest.size,
      sha256: manifest.sha256,
      notes: manifest.notes ?? '',
      publishedAt: manifest.publishedAt ?? 0,
      apkUrl: `${base}/${manifest.apkPath}`,
      apkPath: manifest.apkPath,
    })
    return
  }

  // 首页：给手机浏览器一个下载入口
  if (pathname === '/' || pathname === '/index.html') {
    const manifest = readManifest()
    const base = `${scheme(req)}://${req.headers.host}`
    const html = `<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#4d6bfe">
<title>DeepSeek 聊天 · 更新</title>
<style>
  :root { color-scheme: light dark; }
  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center;
         font: 16px/1.6 -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif; background:#f6f7fb; color:#1c1d21; }
  @media (prefers-color-scheme: dark) { body { background:#17171c; color:#e8e8ea; } .card{ background:#1f2027 } }
  .card { width:min(92vw,420px); background:#fff; border-radius:20px; padding:24px;
          box-shadow:0 10px 40px rgba(30,50,120,.12) }
  h1 { font-size:20px; margin:0 0 4px }
  p { margin:8px 0; color:#6b7280 }
  .btn { display:block; text-align:center; text-decoration:none; margin-top:16px; padding:14px;
         border-radius:14px; background:#4d6bfe; color:#fff; font-weight:600 }
  code { background:rgba(77,107,254,.1); padding:2px 6px; border-radius:6px; font-size:13px }
  .meta { font-size:13px; color:#9aa0aa; word-break:break-all }
</style></head>
<body><div class="card">
  <h1>DeepSeek 聊天 · 更新</h1>
  ${
    manifest
      ? `<p>最新版本 <strong>v${manifest.versionName}</strong>（${Math.round((manifest.size ?? 0) / 1024)} KB）</p>
         <a class="btn" href="/${encodeURIComponent(manifest.apkPath)}">下载并安装</a>
         ${manifest.notes ? `<p class="meta">${String(manifest.notes).replace(/</g, '&lt;')}</p>` : ''}`
      : `<p>还没有可用的 APK，请先在电脑上运行 make-apk.ps1</p>`
  }
  <p class="meta">安装器会提示覆盖安装；签名一致，聊天记录会保留。</p>
  <p class="meta">应用内更新地址：<code>${base.replace('http://', '')}</code></p>
</div></body></html>`
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(html)
    return
  }

  // 其余按静态文件返回（APK / JSON / 图标）
  const rel = pathname.replace(/^\/+/, '')
  const file = path.resolve(DIST, rel)
  if (!file.startsWith(DIST) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    json(res, 404, { error: 'not found' })
    return
  }
  const type = file.toLowerCase().endsWith('.apk')
    ? 'application/vnd.android.package-archive'
    : 'application/octet-stream'
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': fs.statSync(file).size,
    'Access-Control-Allow-Origin': '*',
    'Content-Disposition': `attachment; filename="${path.basename(file)}"`,
  })
  fs.createReadStream(file).pipe(res)
})

server.listen(PORT, HOST, () => {
  console.log('')
  console.log('  ============================================')
  console.log('   DeepSeek Chat - LAN update server')
  console.log('  ============================================')
  console.log('')
  const manifest = readManifest()
  console.log('   Serving : ' + DIST)
  console.log('   Version : ' + (manifest ? `v${manifest.versionName} (${manifest.versionCode})` : 'no apk yet'))
  console.log('')
  for (const ip of lanAddresses()) {
    console.log('   Phone   :  http://' + ip + ':' + PORT)
  }
  console.log('')
  console.log('   手机 App 里「设置 → 应用更新」填上面这个地址（去掉 http://）。')
  console.log('   Keep this window open. Press Ctrl+C to stop.')
  console.log('')
})

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error('Port ' + PORT + ' is already in use. Try --port 8093')
  } else {
    console.error('Failed to start: ' + err.message)
  }
  process.exit(1)
})
