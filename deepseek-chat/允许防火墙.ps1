# 允许手机访问：为 Windows 防火墙放行聊天工具的端口
#
# 为什么需要：Windows 默认拒绝外部设备访问本机端口。如果不放行，
#             手机打开 http://<电脑IP>:8090 会一直转圈或提示无法连接。
#
# 用法：右键本文件 →「使用 PowerShell 运行」，会自动弹出管理员授权（UAC），点「是」即可。
# 撤销：.\允许防火墙.ps1 -Remove   （同样需要管理员）

param(
  [int]$Port = 8090,
  [switch]$Remove
)

$ErrorActionPreference = 'Stop'
$ruleName = "DeepSeek-手机聊天-$Port"

function Test-Admin {
  $p = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
  return $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

if (-not (Test-Admin)) {
  Write-Host '需要管理员权限，正在请求提权...' -ForegroundColor Yellow
  $argsList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"", '-Port', $Port)
  if ($Remove) { $argsList += '-Remove' }
  Start-Process -FilePath 'powershell.exe' -ArgumentList $argsList -Verb RunAs
  exit 0
}

if ($Remove) {
  Remove-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
  Write-Host "已删除防火墙规则：$ruleName" -ForegroundColor Green
  exit 0
}

Remove-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
New-NetFirewallRule `
  -DisplayName $ruleName `
  -Direction Inbound `
  -Action Allow `
  -Protocol TCP `
  -LocalPort $Port `
  -Profile Private, Domain `
  -Description '手机在同一局域网访问本机 DeepSeek 聊天工具' | Out-Null

Write-Host "已放行 TCP 端口 $Port（仅私有/域网络，公网网络不放行）" -ForegroundColor Green
Write-Host "规则名：$ruleName" -ForegroundColor DarkGray
Write-Host ''
Write-Host '现在可以用手机打开启动脚本里显示的「手机访问」地址了。' -ForegroundColor Cyan
Start-Sleep -Seconds 3
