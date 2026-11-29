# 一键启动：DeepSeek 手机聊天工具（局域网）
#
# 用法：右键「使用 PowerShell 运行」，或在终端执行
#   powershell -ExecutionPolicy Bypass -File .\start-chat.ps1
#
# 作用：在 8090 端口发布 chat-demo 构建产物，手机连同一 Wi-Fi 后打开提示的地址即可。

param(
  [int]$Port = 8090
)

$ErrorActionPreference = 'Stop'

# 让 Node 的 UTF-8 中文输出在 Windows PowerShell 5.1 下不乱码
try {
  chcp 65001 | Out-Null
  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
  $OutputEncoding = [System.Text.Encoding]::UTF8
} catch { }

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$dist = Join-Path $here 'chat-demo\dist'

if (-not (Test-Path $dist)) {
  Write-Host '未找到构建产物 dist/，先执行构建...' -ForegroundColor Yellow
  Push-Location (Join-Path $here 'chat-demo')
  try {
    if (-not (Test-Path 'node_modules')) { pnpm install }
    $env:NODE_ENV = 'production'
    pnpm exec rspack build -c rspack.config.ts
  } finally {
    Pop-Location
  }
}

# 端口占用检查
$inUse = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($inUse) {
  Write-Host "端口 $Port 已被占用（PID: $($inUse.OwningProcess)）。请换端口：.\start-chat.ps1 -Port 8091" -ForegroundColor Yellow
  exit 1
}

Write-Host ''
Write-Host '  DeepSeek 手机聊天工具 正在启动' -ForegroundColor Cyan
Write-Host "  服务目录: $dist" -ForegroundColor DarkGray
Write-Host ''
Write-Host '  手机请连接同一 Wi-Fi，然后打开下面的 Phone 地址。' -ForegroundColor Gray
Write-Host '  首次使用需在设置里填写 DeepSeek API Key。' -ForegroundColor DarkGray
Write-Host ''

node (Join-Path $here 'serve.mjs') --port $Port
