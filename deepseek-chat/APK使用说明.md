# DeepSeek 聊天 · 独立 Android 应用（APK）

> 不依赖电脑、不需要局域网、不需要服务器：APK 内置全部前端资源，**手机自己直连各家 LLM API**（DeepSeek / OpenAI 兼容 / Anthropic / Gemini），出门用流量也能跑。
> 同时预留了**原地升级通道**：同局域网或 USB 连接时直接覆盖安装，**不卸载、不丢数据**。

| | 安装包 |
|---|---|
| 正式版（已签名，推荐） | `apk/dist/DeepSeekChat-v1.0.18.apk` |
| 调试版（可接 Chrome 远程调试） | `apk/dist/DeepSeekChat-v1.0.18-debug.apk` |
| 更新清单（给应用内更新用） | `apk/dist/version.json` |

- 包名：`com.luoxi.deepseekchat`
- 版本：`1.0.18`（versionCode 19）
- 最低系统：Android 7.0（API 24）｜目标 API 36
- 权限：`INTERNET`、`RECORD_AUDIO`（语音输入）、`REQUEST_INSTALL_PACKAGES`（应用内更新）

> **GitHub 直接下载（可复制到手机浏览器）**：
> `https://github.com/jkoyli/deepseek_chat/raw/main/deepseek-chat/apk/dist/DeepSeekChat-v1.0.18.apk`
> 仓库主页也提供下载入口：https://github.com/jkoyli/deepseek_chat

---

## 一、安装（手机端，只需一次）

1. 把 `DeepSeekChat-v1.0.2.apk` 传到手机（微信文件传输助手 / 数据线 / 网盘均可）
2. 手机上点开 APK
3. 系统提示「未知来源应用」时允许一次
4. 桌面出现「**DeepSeek 聊天**」图标

## 二、首次使用

1. 打开 App → 弹出「输入 API Key 开始使用」
2. 粘贴 DeepSeek Key（`sk-` 开头），保存
3. 开始聊天

Key 存在 App 私有存储（WebView 的 localStorage），不会上传给除 DeepSeek API 外的任何第三方。

---

## 三、更新通道（不卸载、不丢数据）⭐

**原理**：Android 允许「同包名 + 同签名」的 APK 覆盖升级。我们始终用同一个 `keystore.jks` 签名，所以升级时系统会原地替换程序本体，**聊天记录、人设、设置、API Key 全部保留**。

提供三条通道，按场景选：

### 通道 A：同局域网，App 内一键更新（推荐）

**电脑端（每次要更新时）：**

```powershell
cd "C:\Users\luoxi\Desktop\java\手机端DSH\deepseek-chat\apk"
.\启动更新服务.ps1
```

窗口会打印手机要用的地址，例如 `192.168.1.5:8092`。

> 首次使用需要在电脑上放行端口（管理员运行一次）：
> `C:\Users\luoxi\Desktop\java\手机端DSH\deepseek-chat\允许防火墙.ps1 -Port 8092`

**手机端（只需填一次地址）：**

1. 手机连**和电脑同一个 Wi-Fi**
2. App → 设置 → **应用更新**
3. 「电脑地址」填 `192.168.1.5:8092`（只填 IP:端口，不用 `http://`）
4. 点「检查更新」→ 发现新版本 → 点「下载并安装」
5. 首次会提示「允许安装未知应用」→ 点「去授权」打开系统设置，允许后返回再点一次
6. 系统安装器弹出 → 确认安装 → 完成（数据全部保留）

界面会显示：当前版本、是否有新版、下载百分比、失败原因。

### 通道 B：USB 连接，一条命令

手机开「开发者选项 → USB 调试」，插上数据线（首次弹授权点允许），电脑执行：

```powershell
cd "C:\Users\luoxi\Desktop\java\手机端DSH\deepseek-chat\apk"
.\update-apk-usb.ps1                 # 覆盖安装 dist 里最新的 release 版
.\update-apk-usb.ps1 -Launch         # 装完顺便拉起 App
```

无线调试也可以：

```powershell
# 手机：无线调试 → 使用配对码配对 → 记下 IP:端口
.\update-apk-usb.ps1 -Connect 192.168.1.5:37000
```

比应用内更新更可靠（不受防火墙、安装权限影响），适合调试期。

### 通道 C：直接传 APK

把新 APK 传到手机点开安装即可 —— 同签名同样会覆盖升级。适合偶尔更新、或在外地远程让家人操作。

### 版本管理

每次构建新版本时用 `-Bump`，会自动递增 `versionCode` 与版本号补丁位：

```powershell
.\make-apk.ps1 -Bump
```

- `versionCode` 必须递增，否则 Android 会拒绝降级安装
- 构建完会同时生成 `dist/version.json`（版本名、versionCode、SHA256、大小），应用内更新就是拿它比对
- 可在 `apk/update-notes.txt` 里写更新说明，会显示在更新界面和下载页

> ⚠️ **签名不能换**。一旦丢失 `apk/android/keystore.jks` 或改密码，就只能卸载重装，数据会丢。已有完整备份记录见第七节。

---

## 四、功能对照

| 能力 | 状态 |
|---|---|
| 流式对话、深度思考、**思考强度（低/高/最高）** | ✅ |
| 智能搜索（服务端联网）+ 来源引用 | ✅ |
| **人设 / 提示词注入**（每会话、后续会话默认） | ✅ |
| 文件与图片上传（PDF/Word/PPT/图片） | ✅ 调用系统文件选择器 |
| Markdown / 代码高亮 / 公式 / Mermaid | ✅ |
| 多会话、历史记录、自动标题 | ✅ 存在 App 内，重启不丢 |
| **语音输入** | ✅ 首次使用请求麦克风权限 |
| 朗读回答（TTS） | ✅ |
| 点击来源链接 | ✅ 用系统浏览器打开，不会顶掉 App |
| **应用内更新** | ✅ 同局域网一键覆盖升级 |
| **导出聊天记录（ZIP）** | ✅ 写入缓存后调系统分享，可存到「文件」或发微信/QQ |
| **内置默认人设「说话方式」** | ✅ 反腔调 B 版（539 字），首次运行自动写入并设为默认；验收测试集 4/4 腔调密度 0.00 |

## 五、数据与备份

- 数据位置：App 私有目录（WebView 的 localStorage + IndexedDB）
- 重启手机、**覆盖升级都不会丢**；只有「清除应用数据」或卸载才会清空
- 覆盖升级后首次启动若发现数据在，属正常（同包名同签名，系统保留数据目录）

### 导出备份（已支持）

设置 → 数据管理 → **导出所有历史对话** → 点「下载」：

1. App 把 ZIP 写到自己的缓存目录
2. 自动弹出**系统分享面板**
3. 选择去向：**保存**（存到手机文件/网盘）、**微信 / QQ / 钉钉** 发送、蓝牙等

导出文件名形如 `deepseek_data-2026-11-25.zip`，内容为 `manifest.json` + `chat_session_index.json` + `chat_sessions/*.json`（与官方 chat-demo 导出格式一致，可再次导入）。

> 导入仍然走「上传」：调起系统文件选择器选 ZIP，确认覆盖后导入。

## 六、已知限制

| 限制 | 说明 | 规避方式 |
|---|---|---|
| 应用内更新需授权一次 | Android 8+ 要求「安装未知应用」 | 更新页有「去授权」按钮直接跳转 |
| 局域网更新受防火墙影响 | Windows 默认拦入站 | 管理员运行一次 `允许防火墙.ps1 -Port 8092` |
| 返回键直接退出 App | 没做返回栈拦截 | 弹窗用右上角 × 关闭 |
| 不能自动后台更新 | 无应用商店 | 更新需手动点一次（系统强制） |
| 首次安装有未知来源提示 | 未上架商店 | 允许一次 |

## 七、重新构建（电脑上）

环境（本机已装好）：

- JDK 21：脚本自动探测 `C:\Program Files\Microsoft\jdk-21`，其次 `C:\Java\jdk-21`
- Android SDK：`%LOCALAPPDATA%\Android\Sdk`（platforms;android-36 / build-tools;36.0.0）

```powershell
cd "C:\Users\luoxi\Desktop\java\手机端DSH\deepseek-chat\apk"
.\make-apk.ps1 -Bump        # 改完代码后：自动升版本 + 构建
.\make-apk.ps1 -SkipWeb     # 只改了原生代码，跳过前端构建
.\make-apk.ps1 -DebugOnly   # 只出 debug 版
```

脚本会：构建前端 → 同步 `www` → `cap sync` → Gradle 编译 → 复制到 `dist/` → 写 `version.json`。

### 已踩过并解决的坑

1. **工程路径含中文**：`gradle.properties` 里设了 `android.overridePathCheck=true`，可直接在中文路径构建。
   （改用目录联接映射到 ASCII 路径反而会让 Gradle 解析 `:capacitor-android` 变体失败，已放弃该方案。）
2. **`~/.gradle/gradle.properties` 把 JDK 固定成 17**：Capacitor 8 需要 21。脚本用独立 `GRADLE_USER_HOME=apk\gradle-home` 隔离，`caches`/`wrapper` 通过目录联接共享 `~/.gradle`，不重复下载。
3. **`.ps1` 必须存成 UTF-8 BOM**：否则 Windows PowerShell 5.1 按 ANSI 解析，中文会破坏语法。

## 八、签名信息（务必妥善保存）

| 项 | 值 |
|---|---|
| Keystore | `apk/android/keystore.jks` |
| Alias | `deepseekchat` |
| 密码 | `deepseekchat2026` |
| 证书 | `CN=DeepSeek Chat, OU=Personal, O=Personal, L=Unknown, ST=Unknown, C=CN` |
| SHA-256 指纹 | `d66239cdabf0d47731a0e579c97213ca80a11b6c7448da01cb30249c15bb9854` |
| 签名方案 | APK Signature Scheme v2 |
| 有效期 | 10000 天 |

> 同时记录在 `apk/android/keystore.properties`。**备份 `keystore.jks` 与密码**，否则以后无法发布可覆盖升级的版本。

## 九、文件与目录

```
apk/
  dist/                          # 产物：APK + version.json
  www/                           # 由 chat-demo/dist 复制
  capacitor.config.json
  make-apk.ps1                   # 一键构建（-Bump 升版本）
  update-server.mjs              # 局域网更新服务
  启动更新服务.ps1               # 更新服务启动入口
  update-apk-usb.ps1             # USB / 无线调试覆盖安装
  update-notes.txt               # （可选）更新说明
  gradle-home/                   # 隔离的 Gradle 用户目录（JDK 21）
  android/
    keystore.jks / keystore.properties
    app/build.gradle             # 版本号、签名
    app/src/main/java/com/luoxi/deepseekchat/
      MainActivity.java          # 注册自定义插件
      AppUpdaterPlugin.java      # 应用内更新：原生下载 + 校验 + 调起安装器
    app/src/main/AndroidManifest.xml
```

## 十、校验记录（v1.0.10 及更早真机实测；v1.0.11~1.0.12 真机更新实测；v1.0.13 多服务商见下）

| 检查项 | 结果 |
|---|---|
| 包名 / 版本 / 标签 | `com.luoxi.deepseekchat` / 1.0.18（code 19）/ `DeepSeek 聊天` |
| 权限 | INTERNET、RECORD_AUDIO、REQUEST_INSTALL_PACKAGES |
| 签名 | v2 通过，证书 SHA-256 与最初版本一致（可覆盖升级） |
| 原生插件 | `classes.dex` 中包含 `AppUpdaterPlugin` |
| 更新清单 | `dist/version.json` 含 versionName/Code/sha256/size |
| 更新服务 | `/update.json`、首页下载页、APK 下载（`application/vnd.android.package-archive`）均 200 |
| WebView CORS | `Origin: https://localhost` 预检 200，放行 `x-api-key` |

**真机实测（HONOR AAK-AN00，Android 16，USB 连接）：**

| 验证项 | 结果 |
|---|---|
| 安装 / 启动 | ✅ `adb install` 成功，WebView 正常加载，无崩溃 |
| 首次引导 | ✅ 弹出「输入 API Key 开始使用」 |
| 真实对话 | ✅ 真机 WebView 直连 API，2 次请求均 200，正常流式回答 |
| WebView 源 | ✅ `https://localhost`（安全上下文，语音可用） |
| 更新页 | ✅ APK 内显示「当前版本 v1.0.2 (3)」 |
| 检查更新 | ✅ 通过 `adb reverse` 访问电脑更新服务，正确识别新版本 1.0.3 / 1.0.4 |
| 安装权限门禁 | ✅ 未授权时显示「去授权」并给出说明；授权后按钮变为「下载并安装」 |
| **原地升级** | ✅ 1.0.3 → 1.0.4 覆盖安装成功，`firstInstallTime` 不变、`lastUpdateTime` 更新 |
| **数据保留** | ✅ 升级后无需重填 Key，历史会话「DeepSeek自我介绍」仍在 |
| 升级后功能 | ✅ 正式版发消息正常（hi → Hello! How can I help you today?） |
| 人设功能 | ✅ 真机点开人设弹窗正常 |
| **导出备份** | ✅ 点「下载」后弹出系统分享面板，文件 `deepseek_data-2026-11-25.zip`（2.56 KB） |
| **导出 ZIP 有效性** | ✅ 从设备缓存取出后解压成功：`manifest.json` + `chat_session_index.json` + 2 个 `chat_sessions/*.json` |
| 原生插件注册 | ✅ APK 内 `capacitor.plugins.json` 含 filesystem / share |
| 二次原地升级 | ✅ 1.0.4 → 1.0.5（code 6）覆盖成功，历史会话「Greeting」「DeepSeek自我介绍」保留 |
| **默认人设（1.0.8 真机）** | ✅ 新会话自动带「人设 说话方式 已注入提示词」 |
| **反腔调效果（真机）** | ✅ 发 "hi"，回答「嗯，在。你说。」——短、无 AI 腔 |
| 1.0.5 → 1.0.8 USB 覆盖升级 | ✅ 版本升到 1.0.8（code 9），`firstInstallTime` 不变、数据保留 |
| 1.0.9 → 1.0.10 内置人设迁移 | ✅ 真机人设 539 字 → 603 字（含半截断言规则），API Key 与会话保留 |
| **1.0.11 逐字渲染**（Chromium 390×844 实测） | ✅ 正文/思考按帧小步增长：更新间隔 p50 25ms、单次 2~10 字（长回答 p90 23 字），无「一次一大段」 |
| **1.0.11 选择文字** | ✅ 消息下方出现「选择文字」；弹窗只含该条消息正文，复制全部/复制所选可用 |
| **1.0.11 断流续写 / 失败轮次记忆** | ✅ 单元测试：出错轮次进入下一轮请求上下文；有部分内容时自动前缀续写（逻辑验证，未构造真实断网） |
| **1.0.12 USB 覆盖升级** | ✅ 1.0.10（code 11）→ 1.0.12（code 13）：`firstInstallTime` 保持 2026-11-25 15:47:29，`lastUpdateTime` 更新；全程未卸载，见 `screenshots/50~53` |
| **1.0.12 升级后数据保留** | ✅ 无需重填 Key、人设「严谨的顾问与助手」仍在、历史会话列表完整；直接发 "hi" 请求成功，模型还引用了上一轮会话内容（上下文也保留），见 `screenshots/54` |
| **1.0.12 新功能真机验证** | ✅ 每条消息出现「选择文字」，弹窗只含该条正文（`screenshots/55`）；应用更新页显示「当前版本 v1.0.12 (13)」（`screenshots/57`） |
| **1.0.12 应用内更新全流程** | ✅ 设置→应用更新→检查更新→发现 1.0.12→下载并安装→系统安装器确认→版本变为 1.0.12（code 13），数据同样保留，见 `screenshots/60~65` |
| **更新服务地址** | ✅ 用 `adb reverse tcp:8092` 模拟局域网；实测后已在手机上把地址改回电脑当前 IP（`screenshots/66`） |
| **1.0.13 多服务商（mock 验证）** | ✅ OpenAI 兼容 / Anthropic 原生 / Gemini 三个适配器用本地 mock SSE 验证：思考内容、正文、结束原因、usage 均正确归一；浏览器实测 OpenAI 兼容路径可正常对话并显示思考 |
| **1.0.13 旧 Key 迁移** | ✅ 旧版单个 `chat-demo:api-key` 自动迁移成 DeepSeek 连接（model=deepseek-flash，Key 保留，默认连接已设置） |
| **1.0.13 设置页与模型选择** | ✅ 设置新增「模型与接口」：服务商列表、添加/编辑/删除、自动识别、测试连接；输入框模型胶囊可切换当前会话模型，弹窗列出各服务商模型 |
| **1.0.13 DeepSeek 回归** | ✅ headless 浏览器 + 真实 API：DeepSeek 通道发消息正常、无报错，思考开关/联网/语音入口按能力显示 |
| **1.0.14 真机安装与工具栏** | ✅ USB 覆盖安装 1.0.13→1.0.14（code 15），`firstInstallTime` 不变；真机「模型与接口」显示旧 Key 已迁移为 DeepSeek 默认连接；新会话标题/回复/思考正常；窄屏工具栏模型胶囊不再与语音/发送按钮重叠 |
| **1.0.15 会话级模型入口** | ✅ headless 浏览器 + 真机：会话右侧「⋯」新增「模型：…」，打开选择器可为该会话单独切换模型，菜单标签即时更新（`screenshots/80~82`）；输入框工具栏不再放模型胶囊 |
| **1.0.15 侧栏滑动手势** | ✅ 左边缘向右滑打开、抽屉内向左滑关闭（headless 触摸事件 + 真机实测，`screenshots/78~79`）；抽屉带滑入动画 |
| **1.0.15 语音授权修复** | ✅ 根因：AndroidManifest 缺 `MODIFY_AUDIO_SETTINGS`，Capacitor 请求麦克风时连带该权限被拒 → WebView 直接拒绝且不弹窗。补齐后真机点麦克风可正常进入录音（波形显示，`screenshots/76`）；权限被拒时界面提供「去系统设置」 |
| **1.0.16 滑动手感调整** | ✅ 真机 USB 覆盖安装（code 17，`firstInstallTime` 保持 2026-11-25 15:47:29）：从左侧约 1 指宽内向右滑可稳定打开侧栏，避开 Android 系统返回手势区 |
| **1.0.17 区域滑动改版** | ✅ 真机 USB 覆盖安装（code 18，`firstInstallTime` 不变）：左侧 40% 区域内任意起点向右滑都能打开（实测起滑点约 37/77/107/147 CSS px 全部命中）；短滑约 52px 也触发；区域外（≈215px）不误触（`screenshots/83`） |
| **1.0.18 跟手抽屉动画** | ✅ headless 采样：拖动时 `transition:none` 跟手、`pointer-events:none` 半开不可点；松手在 40% 放回、70% 拉出；按钮打开动画中间帧（60ms 时 −97px、120ms 时 −3px）、点遮罩动画收回。真机：超过抽屉一半拉出、不到一半放回；抽屉内左拖约 40% 收回（`screenshots/84`；打开动画中间帧 `screenshots/87~89`） |

### 真机测试中发现并修复的问题

| 问题 | 原因 | 修复 |
|---|---|---|
| 检查更新报 `Cleartext HTTP traffic not permitted` | Android 9+ 默认禁止明文 HTTP | Manifest 加 `android:usesCleartextTraffic="true"`（局域网更新必需） |
| 授权后按钮仍是「去授权」 | 权限状态只在组件挂载时读取一次 | 「检查更新」时同时刷新安装权限状态 |
| 调试版无法连 Chrome 调试 | 配置里显式关掉了 WebView 调试 | 移除该显式配置，改为 Capacitor 默认（debug 开、release 关） |
| debug 与 release 签名不同，无法互相覆盖 | debug 默认用调试签名 | `build.gradle` 让 debug 也使用正式 keystore |

> 真机测试通过 USB + `adb reverse tcp:8092 tcp:8092` 模拟局域网访问更新服务；实际使用时把手机与电脑连同一 Wi-Fi 即可。
