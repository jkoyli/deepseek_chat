# 启动局域网更新服务（手机与电脑连同一个 Wi-Fi 时使用）
#
# 用法：右键本文件 →「使用 PowerShell 运行」
# 或：powershell -ExecutionPolicy Bypass -File .\启动更新服务.ps1
#
# 启动后：
#   1. 手机和电脑连同一个 Wi-Fi
#   2. 手机 App → 设置 → 应用更新 → 填脚本里显示的地址（如 192.168.1.5:8092）
#   3. 点「检查更新 → 下载并安装」，覆盖安装会保留数据
#
# 也可以直接用手机浏览器打开这个地址，点按钮下载 APK。

param(
  [int]$Port = 8092
)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path

# 让 Node 的 ASCII 输出正常显示，PowerShell 自己的中文提示也不乱码
try {
  chcp 65001 | Out-Null
  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
  $OutputEncoding = [System.Text.Encoding]::UTF8
} catch { }

$dist = Join-Path $here 'dist'
if (-not (Test-Path $dist)) {
  Write-Host "还没有 APK：先运行 .\make-apk.ps1 构建" -ForegroundColor Yellow
  exit 1
}

$apks = Get-ChildItem $dist -Filter '*.apk' -ErrorAction SilentlyContinue
if (-not $apks) {
  Write-Host "dist 目录里没有 APK：先运行 .\make-apk.ps1 构建" -ForegroundColor Yellow
  exit 1
}

$inUse = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($inUse) {
  Write-Host "端口 $Port 已被占用（PID: $($inUse.OwningProcess)），换端口：.\启动更新服务.ps1 -Port 8093" -ForegroundColor Yellow
  exit 1
}

Write-Host ''
Write-Host '  正在启动局域网更新服务' -ForegroundColor Cyan
Write-Host "  发布目录: $dist" -ForegroundColor DarkGray
Write-Host '  手机与电脑需连同一个 Wi-Fi；首次使用若连不上，请放行防火墙端口。' -ForegroundColor Gray
Write-Host ''

node (Join-Path $here 'update-server.mjs') --port $Port
