# 手机端「独立 Agent」方案调研

> 调研时间：2026-11-25　｜　目标场景：DeepSeek 官网 App / 网页端使用受限，想用手机直接连 API 干活（不只是聊天）
> 调研环境：Windows + `@deepseek-ai/dsh` v0.2.0-rc.2（本机 `dsh web` 已跑通）

---

## 0. 结论先行

先区分两个容易混淆的目标，它们对应完全不同的技术路线：

| | 目标 | 手机的角色 | 能力上限 |
|---|---|---|---|
| **A 类** | 手机**直连 DeepSeek API** 对话 | 纯客户端，模型在云上 | 聊天 + 联网搜索 + 文件 + 语音；**不能改代码、不能跑命令** |
| **B 类** | 手机**遥控一台跑着 Agent 的机器** | 遥控器 / 瘦客户端 | 完整 Agent：改文件、执行命令、多智能体、跑测试 |
| **C 类** | Agent **跑在手机本地** | 宿主 | 受手机算力/系统限制，仅 Android 可行 |

你目录名叫「手机端DSH」、本机又已经在跑 DSH —— **你要的是 B 类，而这已经有成熟现成方案，不用从零写**。

**三条推荐（按省力程度排序）：**

1. **`dsh-bridge` 插件**（最贴合你，一装全有）——局域网扫码直连 + Cloudflare 公网隧道 + PWA 全屏 App + 微信/QQ/飞书/Telegram 机器人矩阵 + 访问密码门禁。MIT，v2.17.10（3 天前更新），README 明确声明兼容 `0.2.0-rc.2`（正是你的版本）。
2. **`deepseek-harness-mobile`**（Android 原生 App，Kotlin/Compose）——功能对齐 Web GUI：会话、目标、计划审批、子代理、后台任务、通知推送。配 `dsh-relay` 可外网加密访问。
3. **官方 `chat-demo` 静态前端**（如果你确实只想要「手机直连 API」的轻量方案）——纯浏览器端，key 存本地，自带联网搜索、文件、URL 阅读、语音读写、历史导入导出。

---

## 1. 关键事实：API 侧现在是什么状态

这一步很重要 —— **API 和官网/App 是两套系统**，官网限流不等于 API 受限。

### 1.1 官方在 2026-11-13 放开了「App 全套能力」

DeepSeek 官方公告《The full DeepSeek App experience, now via API》宣布，App 里的能力现在都能通过 API 调用，且**工具调用与上下文拼装全部在服务端完成**：

- 联网搜索（`deepseek_web_search`，带引用）
- 深度思考搜索（思考模式下多步搜索 + 读页面）
- 文件输入（PDF / Office / 图片解析进上下文）
- URL 阅读（`deepseek_read_url`，自动抓取消息里的链接）
- 内容安全审查（`safety_check`，返回 refusal 标记）
- 会话标题生成、语音合成（TTS）、语音识别（ASR）

→ 也就是说：**「在手机上复刻一个 DeepSeek App」这件事，官方已经给了半成品和示例代码。**

- 公告：https://api-docs.deepseek.com/news/news261113/
- 构建指南：https://api-docs.deepseek.com/guides/build_a_chatbot
- 官方 Demo：https://cdn.deepseek.com/chat-demo
- Demo 源码：https://github.com/deepseek-ai/chat-demo

### 1.2 模型与价格（api-docs.deepseek.com/quick_start/pricing）

| | `deepseek-flash` | `deepseek-v4-pro` |
|---|---|---|
| 版本 | V4.1-Flash-1017 | V4-Pro-0813 |
| 上下文 / 最大输出 | 1M / 384K | 1M / 384K |
| 图片输入 | ✅ | ❌ |
| 工具调用 / Responses / Anthropic 协议 | ✅ | ✅ |
| 输入（缓存未命中，闲时/高峰） | $0.15 / $0.30 每 1M | $0.66 / $1.32 每 1M |
| 输出（闲时/高峰） | $0.60 / $1.20 每 1M | $1.98 / $3.96 每 1M |

两个要点：

- **服务端搜索/抓取自 2026-11-18 起不再单独计费**，搜索结果按普通 token 计入上下文。
- 闲时是高峰的一半；高峰为 UTC 周一至周五 01:00–04:00、06:00–10:00。
- 粗算：手机上一轮问答（20K 输入 + 2K 输出，flash 闲时）约 **$0.004 ≈ 3 分钱**；每天 50 轮 ≈ 1.5 元/天。个人使用成本几乎可忽略。

### 1.3 三套协议，意味着「生态里现成的 Agent 都能直接接」

| 协议 | Endpoint |
|---|---|
| OpenAI Chat Completions | `https://api.deepseek.com/chat/completions` |
| OpenAI Responses | `https://api.deepseek.com/responses` |
| **Anthropic Messages** | `https://api.deepseek.com/anthropic` |

Anthropic 兼容这一条尤其关键：**任何 Anthropic API 生态的 Agent 工具（Claude Code、OpenCode、各种 agent CLI）改两个环境变量就能跑 DeepSeek 模型**，官方甚至写了逐个工具的接入文档：

`DeepSeek Harness`、`Claude Code`、`Codex`、`OpenCode`、`OpenClaw`、`Hermes`、`Reasonix`、`WorkBuddy/CodeBuddy`、`Qoder`

- 总入口：https://api-docs.deepseek.com/quick_start/agent_integrations/claude_code/
- Claude Code 接入示例：
  ```powershell
  $env:ANTHROPIC_BASE_URL="https://api.deepseek.com/anthropic"
  $env:ANTHROPIC_AUTH_TOKEN="<your DeepSeek API Key>"
  $env:ANTHROPIC_MODEL="deepseek-flash[1m]"
  ```

> ⚠️ 注：v4-pro 不支持图片输入，会被替换成 `[Unsupported Image]`；需要看图就用 flash。

---

## 2. 方案全景

### 方案一：官方 `chat-demo`（纯前端，手机浏览器直接用）

官方开源的演示聊天客户端，纯浏览器端运行：

- API Key、会话、上传的图片**只存在浏览器本地**，没有后端
- 已实现：联网搜索、深度思考搜索、URL 阅读、图片/文档上传、内容安全、会话标题、编辑重发、重新生成、朗读、语音输入、语言/位置设置、历史导入导出、Mermaid 渲染、中英双语、明暗主题
- 支持**导入从 DeepSeek 官方 App/网页导出的聊天历史**继续对话

**优点**：零部署、零后端、官方维护、能力最贴近原生 App。
**缺点**：这是**聊天工具不是 Agent** —— 不能读写你的文件、不能执行命令、不能多智能体；key 在浏览器里，换手机要重新填。
**适合**：你要的就是「一个能联网搜索的 DeepSeek 对话框」，且只在手机上用。

---

### 方案二：DSH + 远程接入插件（**推荐，B 类路线**）

你已经在本机跑 `dsh web`，DSH 的 Web 前端本身已是 PWA 形态（`index.html` 带 `viewport` + `manifest.webmanifest`），缺的只是「让手机连上来」这一层。社区已经把这个缺口填满了：

#### 2.1 `dsh-bridge`（功能最全，首选）

仓库：https://github.com/wenbin-wb/dsh-bridge ｜ 文档站：https://dshbase.com/zh/plugins/dsh-bridge/
npm：`@wenbin_wb/dsh-bridge` v2.17.10（2026-11-22）｜ 236★ ｜ MIT

一装全有：

| 能力 | 说明 |
|---|---|
| **局域网扫码直连** | 同 Wi-Fi 下手机相机扫码即进；自动识别物理网卡（避开 WSL/VMware/Docker 虚拟网卡） |
| **Cloudflare 公网隧道** | 免登录临时 `*.trycloudflare.com` 域名；或绑固定域名 + Token 随 DSH 自启；还支持自建隧道 |
| **移动端 UI + PWA 全屏** | 顶栏/抽屉/工具栏按手机重排，防重叠；「添加到主屏幕」= 独立全屏 App，无地址栏 |
| **远程工作区选择器** | 手机上用手指浏览电脑目录来添加工作区（远程无法弹系统文件框） |
| **微信 / QQ / 飞书 / Telegram 机器人** | 微信走 ClawBot/iLink 扫码登录个人号；飞书扫码一键建应用（免公网）；支持 Markdown 流式、审批卡片、文件双向传输 |
| **安全门禁** | 二维码内置 256-bit Token 免密 + 访客密码 + 后台管理密码 + 白名单；`127.0.0.1` 物理机免密兜底；忘密码可 `touch ~/.dsh/dsh-bridge/reset-auth` 救急 |
| **运维面板** | CPU/内存/Uptime、网络诊断、配置备份导出、一键平滑重启、版本检查 |

README 明确列出兼容矩阵，`0.2.0-rc.2`（Web profile）= ✅ 已实机验收移动端 UI。

安装：

```powershell
dsh plugin --profile web add @wenbin_wb/dsh-bridge
# 装完重启 dsh web，在 设置 → 远程访问 里开启
```

**优点**：功能最全、维护活跃（3 天前发版）、已经把移动端适配和鉴权这两个最难的点做完了。
**缺点**：功能多 = 攻击面大；引入 cloudflared 二进制；第三方代码权限等同你本机 shell（见第 4 节）。

#### 2.2 `deepseek-harness-mobile`（Android 原生 App）

仓库：https://github.com/sorsama/deepseek-harness-mobile ｜ 240★ ｜ MIT ｜ Kotlin + Compose

一个**功能对齐 DSH Web GUI 的安卓原生伴侣 App**（不是浏览器套壳）：

- 连法四种：**局域网扫描**（带就绪握手/存活探测/记忆主机）、**Relay 中继**（外网加密 + 证书固定，需装 `dsh-relay` 插件）、自己的 HTTPS 反代、USB `adb reverse`
- 功能对齐度很高：流式回合 + 思考折叠、工具卡片（终端/diff/读文件/搜索/联网）、**权限审批按钮**、用户提问应答、计划审批、目标（暂停/恢复/编辑）、待办、**子代理目录（可追问/中断）**、后台任务、队列编辑、工作区面板（文本/Markdown/图片/PDF/HTML 预览）、原生 xterm 终端、斜杠命令与技能、会话搜索、trajectory 用量账本
- **通知推送**：回合完成、目标阻塞、等你审批时推送；前台服务保活
- 11 种语言、明暗主题、Discord 式边缘手势

**优点**：原生 App 体验（通知、手势、后台保活）是 PWA 比不了的；覆盖面最接近「手机上的 DSH」。
**缺点**：仅 Android；需要装配套 `dsh-relay` 插件才方便外网；要求 host ≥ `0.2.1-alpha.2` 才能用全部管理功能（对 `0.2.0-rc.1`/`0.1.7` 有降级兼容）。

#### 2.3 同赛道其他选择

| 插件 | 定位 | 备注 |
|---|---|---|
| `ds-harness-remote`（liguobao）1279★ | P2P 优先的端到端加密多端远程（PC/Android/Web），也能遥控 CodeX | dshbase 标「未验证」，需自行评估 |
| `saya-ch-dsh-mobile` 714★ | 移动端方案 | 已验证可装 |
| `dsh-remote` 299★ | 轻量远程 | 已验证可装 |
| `pi2dsh` 217★ | — | 已验证可装 |
| `hi-wenw/dsh-telegram-channel` 16★ | 只做 Telegram，但做得专注：手机**附着实机正在跑的 Web 会话**，与电脑同轨迹双向可见，支持 `/sessions` `/model` `/last` `/unbind`；有 Windows 一键安装脚本 | 已验证可装 |
| `@feiyang666/dsh-mobile-remote` v2.0.1 | 移动远程 | npm 包 |
| `dsh-mobile` / `dsh-mobile-gate` | 移动 PWA + 远程访问网关（装到主屏幕 + 安全网关） | npm 包，v0.8.16 |

---

### 方案三：通用自托管客户端（不依赖 DSH）

把现成的开源聊天前端部署到 VPS / NAS / 家里电脑，手机浏览器或 PWA 访问，后台填 DeepSeek API：

| 产品 | 特点 | 手机端 |
|---|---|---|
| **Open WebUI** | 最流行的自托管 ChatGPT 替代，RAG、工具、多用户、Docker 一键 | 响应式 + PWA，体验好 |
| **LobeChat** | 现代 UI、插件生态、知识库、多模态、Artifacts | PWA，桌面/移动都优化过 |
| **NextChat** | 极轻量、纯前端可部署、PWA 成熟 | PWA 是它强项 |
| **LibreChat** | 多用户、多模型、Agent 与 MCP 支持较好 | 响应式 |
| **Chatbox / Cherry Studio** | 桌面客户端为主 | 各有手机版/网页版 |
| **Dify / FastGPT / n8n** | 工作流/Agent 编排平台，适合「复杂自动化」而非纯对话 | Web 响应式 |

**优点**：成熟、文档多、不锁定 DSH；Open WebUI / NextChat 的 PWA 体验确实不错。
**缺点**：多数是「聊天 + RAG」定位，**真正的 Agent 能力（改文件、跑命令、多智能体）弱于 DSH / Claude Code 这类 harness**；要自己维护服务器与升级；工具调用与 DeepSeek 服务端内置工具（`deepseek_web_search` 等）的适配参差不齐。

---

### 方案四：Agent CLI 跑在服务器，手机只当终端

思路：在 VPS / 家里电脑上跑 `Claude Code` / `Codex` / `OpenCode` / `OpenClaw`（全部支持接 DeepSeek 的 Anthropic 端点），手机通过 **SSH（Termius）** 或 **web 终端（ttyd/gotty）** 连上去操作。

**优点**：几乎零开发；Agent 能力是「满血」的（完整文件系统 + 命令执行）。
**缺点**：手机 SSH 敲命令体验差，流式输出和审批按钮在终端里很难用；iOS 后台容易被杀；本质上没解决「手机友好」。
**适合**：临时救急、或你本来就是重度终端用户。

---

### 方案五：Agent 跑在手机本地

| 平台 | 方案 | 现实性 |
|---|---|---|
| Android | **Termux** 装 Node/Python，跑 OpenCode / Aider / 自写 agent | 可行，需自己配环境；后台保活、耗电、发热是主要问题 |
| Android | 官方 App + DeepSeek API 的第三方套壳 | 同上但更轻 |
| iOS | a-Shell / iSH / Pythonista / 快捷指令 | **严重受限**：无进程保活、无文件系统访问、无法跑常驻服务 → 基本不可行 |

**优点**：不依赖任何服务器，数据不出手机。
**缺点**：手机算力和系统限制决定它只能做「轻 Agent」；iOS 基本排除；维护成本高。

---

### 方案六：完全自研（PWA + 后端代理 + 工具调用）

如果现有方案都不合适，自研的技术栈大致是：

```
手机 PWA (React/Vue + IndexedDB 会话 + SSE 流式渲染)
        │  HTTPS + 自己的鉴权（短期 token / 设备绑定）
        ▼
后端代理 (Node/Python)  ← API Key 只放这里，绝不下发前端
        │  OpenAI/Anthropic/Responses 任一协议
        ▼
DeepSeek API（+ 服务端内置工具 deepseek_web_search / deepseek_read_url）
        │  自建工具：MCP server / 本地 shell / 文件读写 / 浏览器
        ▼
你的电脑或 VPS
```

关键工程点：SSE 流式在移动端断线重连、API Key 隔离、审批（危险操作二次确认）、上下文裁剪与成本控制、会话多端同步。
**优点**：完全可控、可按需裁剪。
**缺点**：3~4 周起步，且 90% 的工作（移动端适配、鉴权、隧道、审批 UI）已经有插件做完了 —— **除非你有明确的产品化需求，不建议从零写**。

---

## 3. 横向对比

| 方案 | 手机体验 | Agent 能力 | 部署成本 | 出门可用 | 成熟度 | 适合谁 |
|---|---|---|---|---|---|---|
| 官方 chat-demo | ★★★★ | ★（仅聊天+搜索） | 0 | ✅ | ★★★★★ | 只要一个能联网的对话框 |
| **dsh-bridge** | ★★★★ | ★★★★★ | 低（一条命令） | ✅ 隧道/Bot | ★★★★☆ | **你（本机已有 DSH）** |
| **dsh-mobile (Android)** | ★★★★★ | ★★★★★ | 中（装 App+relay） | ✅ | ★★★★ | 想要原生 App 体验 |
| Open WebUI | ★★★★ | ★★ | 中（Docker） | ✅ | ★★★★★ | 想要通用自托管平台 |
| LobeChat | ★★★★ | ★★★ | 中 | ✅ | ★★★★★ | 想要现代 UI + 插件 |
| Claude Code + SSH | ★ | ★★★★★ | 低 | ✅ | ★★★★★ | 终端党救急 |
| Termux 本地 | ★★ | ★★ | 中 | ✅ | ★★★ | 极客、无服务器 |
| 完全自研 | 取决于投入 | ★★★★★ | 高（3~4 周） | ✅ | ★ | 有产品化需求 |

---

## 4. 必须知道的坑（比选型更重要）

### 4.1 安全：远程接入 = 把你的电脑 shell 交出去

DSH 官方文档与 `deepseek-harness-mobile` 的 SECURITY.md 都明说：**登录一台 DSH 的设备的权限，等同于在该机器上拥有一个 shell**，因为 Agent 本身就会执行命令。所以：

- 隧道一旦暴露且无密码，任何知道地址的人 = 拿到你电脑
- 必须开「访问密码 / 二维码 Token」，并**只对公网隧道开启认证**（局域网可免密）
- 用完就关隧道，或改用固定域名 + 强密码
- IM bot 必须开**白名单**（dsh-bridge 默认非白名单消息直接丢弃，不进 LLM、不耗 token）

### 4.2 API Key 存放

- **纯前端方案（chat-demo / NextChat）**：key 存在浏览器 localStorage —— 换设备要重填、手机丢失或被 XSS 就泄露。**务必单独开一个限额 key**（platform.deepseek.com 可设额度）
- **有后端的方案**：key 只存服务端（DSH 存在 `~/.dsh/.credentials.yaml`，且页面只能看到脱敏描述符，是 write-only 的，这点 DSH 做得对）
- 永远不要把 key 提交进 git 或贴进群

### 4.3 国内网络现实

| 通道 | 可用性 |
|---|---|
| 局域网（同 Wi-Fi） | ✅ 最稳，零配置，但只能在家 |
| Cloudflare `trycloudflare.com` 临时域名 | ⚠️ 国内可达性波动，适合临时用 |
| Cloudflare 固定域名（Named Tunnel） | ⚠️ 相对稳，仍需自备域名 + 托管 DNS |
| 自建 VPS 隧道 | ✅ 最稳，需要一台 VPS |
| 飞书 Bot | ✅ 长连接，**免公网 IP / 免域名 / 免备案**，国内最省心 |
| 微信 Bot（ClawBot/iLink） | ✅ 走腾讯官方服务器，无需公网 |
| QQ Bot | ✅ 官方开放平台 |
| Telegram Bot | ⚠️ `api.telegram.org` 需代理（插件内可填 `http://127.0.0.1:7890`） |

> 结论：**国内主力用飞书 Bot 或微信 Bot 最稳；局域网扫码做日常；Cloudflare 隧道做应急。**

### 4.4 合规边界

- **纯自用**：无问题。
- **给他人用 / 公开提供服务**：按官方文档要求，必须开启 `safety_check`，并自行完成内容安全审核、大模型登记、AI 生成内容标识等义务；国内还涉及备案。dsh-bridge 的访问密码门禁解决的是「谁能访问」，不解决合规。

### 4.5 成本控制

- 手机 agent 一轮可能吃几万 token（尤其带思考 + 联网搜索），注意设置 `max_tokens` 与上下文上限
- 闲时价格是高峰的一半：非紧急任务可错峰
- 给 key 设**月度额度上限**，防止隧道泄露被人盗刷

---

## 5. 建议的三步走

### 第 1 步（今天，30 分钟）：局域网 + PWA，先验证体验

```powershell
# 备份现有 profile 配置（重要）
Copy-Item "$env:USERPROFILE\.dsh\profiles\web\cordis.patch.yml" `
          "$env:USERPROFILE\.dsh\profiles\web\cordis.patch.yml.bak"

# 安装远程访问插件
dsh plugin --profile web add @wenbin_wb/dsh-bridge

# 重启 dsh web（当前会话会被中断，注意先保存工作）
dsh web
```

然后：设置 → 远程访问 → 开「安全认证」设访问密码 → 手机连同一 Wi-Fi → 扫码 → 浏览器菜单「添加到主屏幕」。

**验收标准**：手机上新建会话、让它改一个文件、点一次权限审批，全程不碰电脑。

### 第 2 步（出差/通勤想用）：选一条外网通道

- 首选 **飞书 Bot**（扫码一键建应用，免公网免域名，国内最稳）
- 或 **Cloudflare 固定域名隧道**（需自备域名托管在 Cloudflare）

### 第 3 步（不满意再升级）：原生 App

装 `deepseek-harness-mobile` APK + `dsh-relay` 插件，获得通知推送、手势、后台保活、子代理查看、原生终端。

### 备选（如果你其实只想「手机直连 API 聊天」）

直接用官方 `https://cdn.deepseek.com/chat-demo`，或把 `chat-demo` 部署到 Vercel/GitHub Pages 自己的域名下，再考虑 Open WebUI / LobeChat。

---

## 6. 参考链接

**官方**
- 完整 App 能力 API 公告：https://api-docs.deepseek.com/news/news261113/
- 构建聊天机器人：https://api-docs.deepseek.com/guides/build_a_chatbot
- 官方 Demo：https://cdn.deepseek.com/chat-demo ｜ 源码：https://github.com/deepseek-ai/chat-demo
- 模型与价格：https://api-docs.deepseek.com/quick_start/pricing
- Anthropic 协议兼容：https://api-docs.deepseek.com/guides/anthropic_api
- Claude Code 接入：https://api-docs.deepseek.com/quick_start/agent_integrations/claude_code/
- 联网搜索/URL 阅读：https://api-docs.deepseek.com/guides/web_tools
- 内容安全：https://api-docs.deepseek.com/guides/safety

**DSH 远程部署**
- DSH 公网部署（反代/public-url/TLS）：https://deepseek-harness.github.io/deepseek-harness/en/guide/public-deployments
- DSH 模型配置：https://deepseek-harness.github.io/deepseek-harness/en/guide/providers

**手机接入插件**
- dsh-bridge：https://github.com/wenbin-wb/dsh-bridge ｜ https://dshbase.com/zh/plugins/dsh-bridge/
- deepseek-harness-mobile：https://github.com/sorsama/deepseek-harness-mobile
- dsh-relay：https://github.com/sorsama/deepseek-harness-relay
- dsh-telegram-channel：https://github.com/hi-wenw/dsh-telegram-channel
- ds-harness-remote：https://github.com/liguobao/ds-harness-remote
- 插件目录：https://dshbase.com/zh/plugins/directory/ ｜ https://dsh-plugins.tech/directory/remote
