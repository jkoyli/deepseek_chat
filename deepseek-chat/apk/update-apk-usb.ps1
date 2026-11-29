# 用 USB（或已配对的无线调试）把最新 APK 覆盖安装到手机
#
# 用法：
#   .\update-apk-usb.ps1                     # 装 dist 里最新的 release 版
#   .\update-apk-usb.ps1 -Apk path\to.apk    # 指定 APK
#   .\update-apk-usb.ps1 -Connect 192.168.1.5:5555   # 先 adb 连接无线调试
#   .\update-apk-usb.ps1 -Launch             # 装完自动拉起 App
#
# 前置：
#   - 手机开启「开发者选项 → USB 调试」，数据线连接电脑后首次会弹授权，点允许
#   - 无线的场景：手机「无线调试」里配对后，用 -Connect 连上
#
# 说明：adb install -r 是覆盖安装，签名一致 → 聊天记录、人设、设置全部保留。

param(
  [string]$Apk = '',
  [string]$Connect = '',
  [switch]$Launch
)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'

if (-not (Test-Path $adb)) {
  throw "未找到 adb：$adb（需要 Android SDK platform-tools）"
}

# 选 APK
if ($Apk) {
  $apkPath = (Resolve-Path $Apk).Path
} else {
  $dist = Join-Path $here 'dist'
  $latest = Get-ChildItem $dist -Filter '*.apk' -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -notlike '*-debug.apk' } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
  if (-not $latest) { throw "dist 里没有 APK，请先运行 .\make-apk.ps1" }
  $apkPath = $latest.FullName
}
Write-Host "待安装：$apkPath" -ForegroundColor Cyan
Write-Host ("版本清单：" + $(if (Test-Path (Join-Path $here 'dist\version.json')) { (Get-Content (Join-Path $here 'dist\version.json') -Raw).Trim() } else { '无' })) -ForegroundColor DarkGray

# 可选：先连无线调试
if ($Connect) {
  Write-Host "adb connect $Connect ..." -ForegroundColor Cyan
  & $adb connect $Connect
}

# 等设备
& $adb start-server | Out-Null
$devices = (& $adb devices) | Select-Object -Skip 1 | Where-Object { $_ -match '\tdevice$' }
if (-not $devices) {
  Write-Host ''
  Write-Host '没有检测到已授权设备。请检查：' -ForegroundColor Yellow
  Write-Host '  1) 数据线已连接，手机「开发者选项 → USB 调试」已打开'
  Write-Host '  2) 手机上弹出的「允许 USB 调试」已点确定'
  Write-Host '  3) 无线：先手机开「无线调试」配对，再用 -Connect <IP:端口>'
  Write-Host ''
  & $adb devices
  exit 1
}

Write-Host '设备列表：' -ForegroundColor Cyan
$devices | ForEach-Object { Write-Host "  $_" }

# 覆盖安装
Write-Host ''
Write-Host '正在覆盖安装（保留数据）...' -ForegroundColor Cyan
$output = & $adb install -r "$apkPath" 2>&1
$output | ForEach-Object { Write-Host $_ }

if ($LASTEXITCODE -ne 0 -or ($output -join "`n") -match 'Failure') {
  Write-Host ''
  Write-Host '安装失败。常见原因：' -ForegroundColor Yellow
  Write-Host '  - 签名不一致（不是用同一个 keystore 构建的）→ 只能卸载重装，数据会丢'
  Write-Host '  - 版本号没递增，但系统仍会覆盖；若报 INSTALL_FAILED_VERSION_DOWNGRADE，请用 -Bump 重新构建'
  Write-Host '  - 手机空间不足'
  exit 1
}

Write-Host ''
Write-Host '✅ 覆盖安装完成，聊天记录与人设都保留了' -ForegroundColor Green

if ($Launch) {
  Write-Host '正在启动 App...' -ForegroundColor Cyan
  & $adb shell am start -n 'com.luoxi.deepseekchat/.MainActivity' | Out-Null
}
