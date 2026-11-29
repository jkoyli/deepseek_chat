# 一键构建 Android APK（并可自动递增版本号）
#
# 用法（在 apk 目录下）：
#   .\make-apk.ps1                # 构建 release（已签名）+ debug
#   .\make-apk.ps1 -Bump          # 先把 versionCode +1、版本号补丁位 +1，再构建
#   .\make-apk.ps1 -SkipWeb       # 网页源码没改，跳过前端构建
#   .\make-apk.ps1 -DebugOnly     # 只构建 debug
#
# 产物：
#   apk\dist\DeepSeekChat-v<版本>.apk     ← 装到手机 / 用于覆盖升级
#   apk\dist\version.json                 ← 局域网更新服务读取的版本清单
#
# 说明：
# - Android Gradle 插件不接受含中文的工程路径，脚本会用目录联接（junction）
#   把工程映射到 C:\dsh-apk-build 再构建。
# - 需要 JDK 21 与 Android SDK（platforms;android-36 / build-tools;36.0.0）。

param(
  [switch]$SkipWeb,
  [switch]$DebugOnly,
  [switch]$Bump
)

$ErrorActionPreference = 'Stop'
# gradlew 会往 stderr 打警告（如 SDK XML 版本提示）。PowerShell 7 默认把原生命令的
# stderr/非零退出当成错误，配合 Stop 会让脚本在构建中途直接中断；这里显式关掉。
$PSNativeCommandUseErrorActionPreference = $false

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$repo = Split-Path -Parent $here
$web = Join-Path $repo 'chat-demo'
$dist = Join-Path $here 'dist'
$projectDir = Join-Path $here 'android'
$gradleFile = Join-Path $projectDir 'app\build.gradle'
$utf8 = New-Object System.Text.UTF8Encoding($false)

# ---------- 构建环境 ----------

# JDK 21：优先用系统安装的，其次用脚本下载的
$jdkCandidates = @(
  'C:\Program Files\Microsoft\jdk-21',
  'C:\Java\jdk-21'
)
$env:JAVA_HOME = $null
foreach ($candidate in $jdkCandidates) {
  if (Test-Path (Join-Path $candidate 'bin\java.exe')) { $env:JAVA_HOME = $candidate; break }
}
if (-not $env:JAVA_HOME) {
  throw '未找到 JDK 21：请安装到 C:\Program Files\Microsoft\jdk-21'
}

$env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
if (-not (Test-Path (Join-Path $env:ANDROID_HOME 'platforms\android-36\android.jar'))) {
  throw "未找到 Android SDK（platforms;android-36）。请先安装：android sdk install platforms;android-36"
}

# 用户级 ~/.gradle/gradle.properties 可能把 java.home 固定成 JDK 17（Capacitor 8 需要 21），
# 因此用独立的 GRADLE_USER_HOME 隔离；caches/wrapper 通过目录联接共享，不重复下载。
$gradleHome = Join-Path $here 'gradle-home'
New-Item -ItemType Directory -Force -Path $gradleHome | Out-Null
$jdkForGradle = $env:JAVA_HOME.Replace('\', '/')
[System.IO.File]::WriteAllText((Join-Path $gradleHome 'gradle.properties'), @"
org.gradle.java.home=$jdkForGradle
org.gradle.java.installations.auto-download=false
org.gradle.jvmargs=-Xmx3g -Dfile.encoding=UTF-8
org.gradle.parallel=true
org.gradle.caching=true
"@, $utf8)
foreach ($sub in @('caches', 'wrapper')) {
  $src = Join-Path $env:USERPROFILE ".gradle\$sub"
  $dst = Join-Path $gradleHome $sub
  if ((Test-Path $src) -and -not (Test-Path $dst)) {
    cmd /c mklink /J "`"$dst`"" "`"$src`"" | Out-Null
  }
}
$env:GRADLE_USER_HOME = $gradleHome

# ---------- 可选：递增版本 ----------

function Read-Version {
  $content = [System.IO.File]::ReadAllText($gradleFile, [System.Text.Encoding]::UTF8)
  $code = [int]([regex]::Match($content, 'versionCode\s+(\d+)').Groups[1].Value)
  $name = [regex]::Match($content, 'versionName\s+"([^"]+)"').Groups[1].Value
  return @{ Code = $code; Name = $name; Content = $content }
}

if ($Bump) {
  $current = Read-Version
  $parts = $current.Name.Split('.')
  while ($parts.Count -lt 3) { $parts += '0' }
  $parts[$parts.Count - 1] = [string]([int]$parts[$parts.Count - 1] + 1)
  $newName = $parts -join '.'
  $newCode = $current.Code + 1
  $updated = $current.Content `
    -replace 'versionCode\s+\d+', "versionCode $newCode" `
    -replace 'versionName\s+"[^"]+"', "versionName `"$newName`""
  [System.IO.File]::WriteAllText($gradleFile, $updated, $utf8)
  Write-Host "版本已递增：versionCode $($current.Code) -> $newCode，versionName $($current.Name) -> $newName" -ForegroundColor Yellow
}

# ---------- 1) 构建网页产物 ----------

if (-not $SkipWeb) {
  Write-Host '构建网页产物...' -ForegroundColor Cyan
  Push-Location $web
  try {
    if (-not (Test-Path 'node_modules')) { pnpm install }
    if (Test-Path 'dist') { Remove-Item -Recurse -Force 'dist' }
    $env:NODE_ENV = 'production'
    pnpm exec rspack build -c rspack.config.ts
    if ($LASTEXITCODE -ne 0) { throw "前端构建失败（退出码 $LASTEXITCODE）" }
  } finally {
    Pop-Location
  }
}

# ---------- 2) 同步到 Capacitor 的 www ----------

Write-Host '同步网页资源...' -ForegroundColor Cyan
$www = Join-Path $here 'www'
if (Test-Path $www) { Remove-Item -Recurse -Force $www }
New-Item -ItemType Directory -Force -Path $www | Out-Null
Copy-Item -Path (Join-Path $web 'dist\*') -Destination $www -Recurse -Force

Push-Location $here
try {
  npx cap sync android
} finally {
  Pop-Location
}

# ---------- 3) 构建目录 ----------
# 工程路径含中文也可以构建：android/gradle.properties 里已设 android.overridePathCheck=true。
# （早前用目录联接映射到 ASCII 路径会导致 Gradle 解析 :capacitor-android 变体失败，故不再使用。）
$buildDir = $projectDir


# ---------- 4) Gradle 构建 ----------

$tasks = if ($DebugOnly) { @('assembleDebug') } else { @('assembleDebug', 'assembleRelease') }
Push-Location $buildDir
try {
  Write-Host ("执行 gradlew " + ($tasks -join ' ')) -ForegroundColor Cyan
  # Windows PowerShell 5.1 下 gradlew 往 stderr 打警告（如 SDK XML 版本提示）时，
  # $ErrorActionPreference = 'Stop' 会让脚本在构建中途直接中断；这里临时放宽，只看退出码。
  $previousErrorAction = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & .\gradlew.bat @tasks --no-daemon --console=plain
    $gradleExitCode = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $previousErrorAction
  }
  if ($gradleExitCode -ne 0) { throw "Gradle 构建失败（退出码 $gradleExitCode）" }
} finally {
  Pop-Location
}

# ---------- 5) 收集产物 + 写版本清单 ----------

New-Item -ItemType Directory -Force -Path $dist | Out-Null
$outputs = Join-Path $projectDir 'app\build\outputs\apk'
$version = Read-Version
$copied = @()
$releaseApk = $null
foreach ($variant in @('release', 'debug')) {
  $src = Join-Path $outputs "$variant\app-$variant.apk"
  if (Test-Path $src) {
    $suffix = if ($variant -eq 'release') { '' } else { '-debug' }
    $target = Join-Path $dist "DeepSeekChat-v$($version.Name)$suffix.apk"
    Copy-Item $src $target -Force
    $copied += $target
    if ($variant -eq 'release') { $releaseApk = $target }
  }
}

if ($releaseApk) {
  # 清掉旧版本的 release APK，避免 dist 里堆一堆；debug 版保留最新
  Get-ChildItem $dist -Filter 'DeepSeekChat-v*.apk' |
    Where-Object { $_.FullName -ne $releaseApk -and $_.Name -notlike '*-debug.apk' } |
    Remove-Item -Force -ErrorAction SilentlyContinue

  $notesFile = Join-Path $here 'update-notes.txt'
  $notes = if (Test-Path $notesFile) { [System.IO.File]::ReadAllText($notesFile, [System.Text.Encoding]::UTF8).Trim() } else { '' }
  $manifest = [ordered]@{
    versionName = $version.Name
    versionCode = $version.Code
    apkPath     = (Split-Path $releaseApk -Leaf)
    size        = (Get-Item $releaseApk).Length
    sha256      = (Get-FileHash $releaseApk -Algorithm SHA256).Hash.ToLower()
    publishedAt = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    notes       = $notes
  }
  $json = $manifest | ConvertTo-Json
  [System.IO.File]::WriteAllText((Join-Path $dist 'version.json'), $json, $utf8)
}

Write-Host ''
Write-Host '构建完成：' -ForegroundColor Green
foreach ($file in $copied) {
  $size = [math]::Round((Get-Item $file).Length / 1MB, 2)
  Write-Host ("  $file  ($size MB)") -ForegroundColor Green
}
if ($releaseApk) {
  Write-Host ''
  Write-Host '覆盖升级方式（数据都会保留）：' -ForegroundColor Cyan
  Write-Host '  1) 同局域网：.\启动更新服务.ps1，手机 App → 设置 → 应用更新'
  Write-Host '  2) USB 连接：.\update-apk-usb.ps1'
  Write-Host '  3) 直接传 APK 到手机，点开安装（同签名会覆盖升级）'
}
