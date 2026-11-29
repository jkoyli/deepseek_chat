# DSH 插件内置与「随时回退」方案调研

> 调研时间：2026-11-29　｜　目标：把 DSH 插件（以 `dsh-turn-rewind` 的「随时回退」能力为代表）内置到「手机端DSH」项目里
> 调研环境：Windows + `@deepseek-ai/dsh` v0.2.0-rc.2（本机 `web` profile 已装 `@anionex/dsh-turn-rewind`）
> 说明：本次只调研，未改任何文件；结论附了可执行的落地步骤。

---

## 0. 结论先行

**一句话：DSH 插件不能「编译进 dsh 安装包」，但能「内置进项目/发行包」——标准做法是把 profile 变成项目资产，必要时再让项目自带一个 `DSH_HOME`。**

三个必须先分清的事实：

| 事实 | 含义 |
|---|---|
| 插件 = npm 包 + cordis 补丁层 | 由 profile 的 `dsh.profile.bundles` 在运行时组合，不是 dsh 源码的一部分 |
| profile 在用户目录 | 默认 `~/.dsh/profiles/<name>`；可用 `DSH_HOME` 换到项目目录 → 这才是「出厂内置」 |
| Web 客户端插件由 host 运行时下发 | 手机浏览器/WebView 打开同一个 DSH Web 就自动带上，**手机端不需要内置任何东西** |

**「随时回退」能力在不同载体上的结论：**

| 载体 | 能否用 turn-rewind | 说明 |
|---|---|---|
| 手机浏览器 / WebView 打开 DSH Web | ✅ 直接可用 | 插件 UI 注入在 DSH Web 客户端，手机访问即生效 |
| 微信 / QQ Bot 桥接 | ⚠️ 只能部分复用 | 插件 UI 是 Web 的；Bot 侧要自己调 host 服务/命令，或换纯消息级插件 |
| `deepseek-chat` 的 Android APK（直连 DeepSeek API） | ❌ 不可用 | 没有 DSH runtime；但「回退」可以原生实现（App 已有消息分支模型） |

**三条推荐（按省力程度排序）：**

1. **把 `web` profile 资产化**（把 `package.json` + `pnpm-lock.yaml` + `cordis.patch.yml` 作为项目文件，配一键安装/重启脚本）——今天就能做完，约 30 分钟。
2. **项目自带 `DSH_HOME`**（`DSH_HOME=<项目>/dsh-home dsh web`），插件、会话、回退快照全部装进项目目录，可打包分发——半天 POC。
3. **不碰 DSH 插件，改成原生「回到某一轮」**（如果最终产品还是 `deepseek-chat` 那种直连 API 的 App）。

---

## 1. 关键事实：DSH 插件机制

### 1.1 扩展模型：profile 是「分层补丁堆」

`dsh` 命令本身只是 launcher，真正的扩展点是 profile：

```text
$DSH_HOME/profiles/<name>/
├─ package.json        # dependencies（插件包）+ dsh.profile.bundles（有序的 bundle 列表）
├─ pnpm-lock.yaml      # 依赖锁定
├─ pnpm-workspace.yaml
├─ cordis.patch.yml    # 用户自己的覆盖层（禁启用、改配置、插入插件）
└─ node_modules/       # pnpm 装进来的插件
```

组合顺序（官方 README 明示）：

```text
bundles 列表顺序的 patch → profile/cordis.patch.yml → $DSH_HOME/cordis.patch.yml → --patch 覆盖
```

安装方式（官方 CLI）：

```powershell
dsh plugin --profile web add @anionex/dsh-turn-rewind
dsh --profile web --dump-config | findstr turn-rewind   # 验证是否进了组合树
```

`dsh plugin` 只是把参数转发给 profile 目录里的 pnpm。**装完必须重启对应 profile 才生效**（HMR 监听的是 patch/manifest，已装包的代码更新建议重启）。

### 1.2 插件包长什么样（以 turn-rewind 为例）

`package.json` 里的三个关键字段：

```jsonc
{
  "name": "@anionex/dsh-turn-rewind",
  "dsh": {
    "bundle": { "patch": "./cordis.patch.yml" },      // host 侧：挂 cordis 服务
    "client": {                                        // web 客户端：向 DSH Web 注入 UI
      "platform": "web",
      "inject": ["@deepseek-ai/dsh-client-ui-renderer", "..."]
    },
    "compatibility": {
      "dsh": ">=0.1.0-rc.8 <0.2.0 || ... || 0.2.0-rc.2 || ...",
      "profiles": ["web"]                              // 只声明兼容 web profile
    }
  }
}
```

- **host 侧**：`ctx.changeLedger` 服务 + `/turn-rewind` 同源 HTTP 端点；
- **客户端侧**：DSH Web 前端运行时加载的 bundle，给每条用户消息加回退按钮/回退弹窗；
- 所以「手机能不能看到回退按钮」只取决于**手机是否访问这个 DSH Web**，与手机型号、App 都无关。

### 1.3 本机现状（调研时的真实状态）

| 项 | 现状 |
|---|---|
| DSH 版本 | `0.2.0-rc.2` |
| `web` profile 依赖 | `@anionex/dsh-turn-rewind: github:Anionex/dsh-turn-rewind`（锁到 commit `c06b1908`，实装 v0.3.14）、`dsh-orb`、`dsh-whale-widget`、`@local/...` |
| bundles 列表 | `dsh-base` → `dsh-web-app` → `dsh-experimental-agent-team-profile` → `@anionex/dsh-turn-rewind` |
| 插件最新版 | npm `0.3.15`（声明兼容 `0.2.0-rc.2` ✅） |
| 生效方式 | 手动重启脚本 `~/.dsh/restart-web-turn-rewind.ps1`（说明「装完自动生效」还没做） |
| 回退快照存储 | `~/.dsh/change-ledger`，当前已 **161 MB** |

### 1.4 turn-rewind 的能力边界

- 每条**用户消息**下方多一个回退图标，三个模式：
  1. 恢复文件 + 从这条消息之前重新开始；
  2. 只恢复文件；
  3. 只回退消息（不动工作区文件）。
- 底层是 Change Ledger：内容寻址快照、救援点、过期计划检测、二次确认、哈希校验、失败回滚；**不会**自动 commit/stash/reset/改 Git 索引。
- 支持 Git worktree 和普通目录（排除 `.git` / `node_modules`，支持 `.dsh-rewindignore`）。
- 对**手机远程**场景的关键点：这是「远程修改电脑工作区文件」的操作，安全门禁比功能本身更重要（见第 4.6 节）。

### 1.5 同赛道插件（选型参考）

| 插件 | 定位 | 会话回退 | 文件回退 | 许可 |
|---|---|---|---|---|
| `@anionex/dsh-turn-rewind` v0.3.15 | 最完整：Web UI + Change Ledger 服务 | ✅ | ✅ | BSD-3 |
| `dsh-session-rewind` v1.6.1 | 回合分支 + 文件恢复，轻量（20 个文件） | ✅ | ✅ | MIT |
| `@jochenyang/dsh-rewind-plugin` v0.4.5 | 消息召回：截断上下文 + 原文放回输入框 | ✅ | ❌ | MIT |
| `dsh-message-rewind` v1.4.1 | 编辑已发消息并回滚后续回合 | ✅ | 可选 | MIT |
| `@netcatty/dsh-rewind` / `dsh-checkpoint-rewind` / `@heixui/dsh-session-suite` | 同类，带时间线/检查点 | ✅ | 部分 | MIT/Apache-2.0 |

> 只是「手机端随时撤回上一轮对话」的话，**消息级插件就够**，不需要 worktree 快照，风险和磁盘成本都小一个量级。

---

## 2. 方案全景

### 方案一：预装到现有 profile（L0，现状）

就是现在这样：插件装进 `~/.dsh/profiles/web`，重启 `dsh web` 生效，手机浏览器访问同一个地址即可用。

**优点**：官方支持、零改造、验证最快。
**缺点**：不可复现（换了机器/重装 DSH 就没了）；依赖写的是 GitHub 分支，未锁 npm 版本；生效靠手动重启脚本；profile 属于「用户环境」，不属于项目。
**适合**：只是自己现在用。

---

### 方案二：profile 资产化（L1，推荐先做）

把 `web` profile 变成项目里的可复现资产：

```text
deepseek-chat/
└─ dsh-profile/
   ├─ web/
   │  ├─ package.json          # 依赖 + dsh.profile.bundles
   │  ├─ pnpm-lock.yaml        # 锁版本（把 github: 改成 npm 精确版本更好）
   │  └─ cordis.patch.yml      # 用户覆盖层（模型、主题、插件配置）
   └─ setup.ps1                # 安装/校验/重启一条龙
```

`setup.ps1` 大致做三件事：

```powershell
# 1) 备份现有 profile
Copy-Item "$env:USERPROFILE\.dsh\profiles\web\cordis.patch.yml" "$env:USERPROFILE\.dsh\profiles\web\cordis.patch.yml.bak"

# 2) 锁版本安装（优先 npm 精确版本，而不是 GitHub 分支）
dsh plugin --profile web add @anionex/dsh-turn-rewind@0.3.15

# 3) 重启 dsh web 并等待就绪
#    （现有 ~/.dsh/restart-web-turn-rewind.ps1 就是这段逻辑，可收编进项目脚本）
```

**优点**：可复现、可评审 diff、换机器可一键还原；插件版本可控；不改变 DSH 的扩展模型。
**缺点**：仍然装在用户目录（`~/.dsh`），不是「项目自带」；离线安装需要 vendored 包或 npm 缓存。
**适合**：本机长期使用 + 想纳入版本管理。

---

### 方案三：项目自带 `DSH_HOME`（L2，真正的「出厂内置」）

DSH 支持用 `DSH_HOME` 环境变量替换默认的 `~/.dsh`（源码确认优先级：显式配置 > `$DSH_HOME` > `~/.dsh`；空白值视为未设置）。

```powershell
$env:DSH_HOME = "C:\Users\luoxi\Desktop\java\手机端DSH\deepseek-chat\dsh-home"
dsh web
```

这样 profiles（含预装插件）、sessions、change-ledger 全部落在项目目录内，可以整包分发/备份/迁移：

```text
deepseek-chat/dsh-home/
├─ profiles/web/{package.json, node_modules, cordis.patch.yml}
├─ sessions/
├─ change-ledger/
└─ .credentials.yaml   # 注意：密钥也在这里，不要提交 git
```

**优点**：最接近「内置」——项目自带完整 DSH 运行环境，不污染用户目录，换机/分发只需拷目录。
**缺点**：与现有 `~/.dsh` 数据隔离（需要迁移/导入）；`dsh-home/node_modules` 体积要跟着项目走；`.credentials.yaml` 等敏感文件必须进 `.gitignore`；DSH 升级时要同步升级 home 里的 profile 依赖。
**适合**：要做「开箱即用的发行版 / 交付给别人用」。

---

### 方案四：编译进 dsh 安装包（L3，不可行）

想「装完 dsh 就自带 turn-rewind」只能改 dsh 的 npm 包或把插件塞进 base bundle。不可行也不建议，原因：

1. **扩展模型不允许**：插件是按 profile 组合的独立 npm 包，dsh 安装包只认 `dsh.profile.bundles` 里解析得到的包（先 dsh 安装，再 profile `node_modules`）；
2. **升级会坏**：dsh 升级会覆盖安装目录，改过的内容丢失；
3. **兼容校验会坏**：插件对 dsh 有 peer 版本区间，硬塞进去绕过校验，版本一变就可能运行时崩；
4. **客户端 bundle 是运行时组装的**：web 前端在启动时按 profile 收集 client 插件并下发，不是编译期合并。

> 结论：**别改 dsh 安装包，把「内置」做在 profile/DSH_HOME 层**。

---

### 方案五：内置进 `deepseek-chat` 的 APK（不可行，有替代）

`chat-demo` 是纯前端直连 `api.deepseek.com` 的聊天 App，没有 DSH host / cordis / session / workspace：

- 没法加载 host 侧 cordis 插件（`ctx.changeLedger` 不存在）；
- 也没法加载 web 客户端插件（它需要 DSH Web 的客户端 runtime、slot 注入协议、连接层）。

**替代方案：原生实现「回到某一轮」。** 这个 App 已有完整的消息分支模型：

- `appendBranch` / `selectVersion` / `editMessage`（重发即新建分支，旧分支保留）；
- 加「回退」= 把当前视图切到某一轮提问之前 + 把原文放回输入框，后续对话按分支保存；
- 但**没有工作区文件可回退**（App 本来不碰电脑文件）——这一点和 DSH 插件的能力边界不同，别指望对齐。

---

### 方案六：微信 / QQ 远程项目里的做法

取决于这个项目是「桥」还是「客户端」：

| 形态 | 插件怎么放 | 回退怎么接 |
|---|---|---|
| Bot 桥接（`dsh-onebot-qq` 这类）/ headless | 装在 Bot 使用的 profile 里 | turn-rewind 的 UI 在 Web，Bot 里看不到；需要 host 侧命令/service API，或用消息级插件 |
| 把 DSH Web 嵌进手机 App（WebView） | 装在 web profile | 天然生效，和方案一/二一致 |
| 自研手机客户端（自己画 UI） | 只能复用 host 侧服务 | 客户端要自己实现 UI + 调 `ctx.changeLedger`/REST 端点，工作量大 |

⚠️ turn-rewind 的兼容声明是 `profiles: ["web"]`；它的 README 也写了可装到 `headless` 暴露 service（插件管理可能要求版本豁免，需实测）。

---

## 3. 横向对比

| 方案 | 内置程度 | 可复现/离线 | 手机端自动获得 | 改动量 | 主要风险 |
|---|---|---|---|---|---|
| 方案一 预装现有 profile（现状） | 低（仅本机） | ❌ | ✅ | 0 | 重装丢失、版本未锁 |
| 方案二 profile 资产化 | 中 | ✅（锁 lock） | ✅ | 小（1 个脚本 + 3 个文件） | 仍需装到用户目录 |
| 方案三 项目自带 DSH_HOME | 高 | ✅（整目录） | ✅（访问同一 Web） | 中（迁移 + 打包） | 数据隔离、体积、密钥管理 |
| 方案四 编译进 dsh | — | — | — | 大 | 不支持、升级即坏 |
| 方案五 内置进 chat-demo APK | ❌ | — | — | 原生实现 | 能力不同（无文件回退） |
| 方案六 Bot 桥接 | 中（host 侧） | 视项目 | ❌ 无 Web UI | 中 | 需要自定义命令/安全确认 |

---

## 4. 必须知道的坑（比选型更重要）

### 4.1 磁盘：回退快照会一直长

`~/.dsh/change-ledger` 当前已 **161 MB**。turn-rewind 每次回合捕获工作区快照，长期使用需要：

- 保留策略（保留最近 N 天/N 个回合，定期清理）；
- 大目录用 `.dsh-rewindignore` 排除（`node_modules`、构建产物已默认排除）；
- 手机端远程使用时尤其要注意：不要让「每条消息都全量快照」变成默认行为。

### 4.2 版本绑定：插件与 DSH 是紧耦合

- 插件声明 `dsh.compatibility.dsh` 区间，DSH 升级到区间外会被 peer 校验拦下，需要 `version-exemptions` 显式豁免；
- turn-rewind 对 `0.2.0-rc.2` 明确兼容 ✅，但 DSH 一旦升到 `0.2.x` 其它 rc，就要等插件跟进；
- 所以「内置」方案里**建议锁 DSH 版本，或至少锁插件版本并记录兼容矩阵**。

### 4.3 依赖不可复现：现在是 GitHub 分支

`web` profile 里写的是 `github:Anionex/dsh-turn-rewind`（lock 到 commit `c06b1908`，实装 0.3.14）。问题：

- 安装要访问 GitHub（国内网络不稳）；
- 分支更新后 `pnpm install` 可能拉到不同内容（虽然有 lock，但重新生成 lock 时会飘）；
- 建议改成 npm 精确版本（如 `@anionex/dsh-turn-rewind@0.3.15`）或 vendored tarball/`file:` 依赖。

### 4.4 生效方式：装完要重启 profile

当前靠 `~/.dsh/restart-web-turn-rewind.ps1` 手动重启。项目化时应做成：

- 启动脚本 + 健康检查（等 `http://127.0.0.1:3080` 可访问 + 插件路由可用）；
- 或用 `dsh-hmr`（监听 patch/manifest 变化自动重载）；
- 重启会中断正在跑的会话，脚本要提示/排队。

### 4.5 非 web 载体：UI 插件看不到

turn-rewind 的按钮/弹窗是 DSH Web 客户端 bundle。Bot / headless / 自研客户端里：

- 用户看不到回退入口；
- host 侧能力（`ctx.changeLedger`、`/turn-rewind` 端点）还在，但要自己写触发入口；
- 兼容声明 `profiles: ["web"]`，装到其它 profile 可能被插件管理器拦。

### 4.6 安全：手机端回退 = 远程改电脑文件

- 回退会恢复工作区文件，等于「远程写你电脑」；turn-rewind 本身有预览 + 最终确认 + DSH 人工审批（fail closed）；
- 如果以后从微信/QQ 命令触发，必须自己加二次确认 + 权限白名单，不能做成「一句话就回滚」；
- 公网隧道场景参考 `手机端Agent方案调研.md` 第 4 节：访问 DSH 的权限 ≈ 本机 shell。

### 4.7 许可与生态质量

- turn-rewind 是 BSD-3-Clause，`dsh-session-rewind` 等是 MIT——vendoring 进项目可以，保留版权声明即可；
- 同类插件非常多、迭代很快（多个包一两周内连续发版），选型看：维护活跃度、是否声明兼容你的 DSH 版本、是否只做消息级（风险小）。

### 4.8 数据位置

- 会话：`~/.dsh/sessions`（或 `$DSH_HOME/sessions`）；
- 回退快照：`~/.dsh/change-ledger`；
- 插件配置：profile 的 `cordis.patch.yml`；
- 密钥：`~/.dsh/.credentials.yaml`——**永远不要**进 git。

---

## 5. 建议的三步走

### 第 1 步（今天，约 30 分钟）：把现状资产化 + 锁版本

```powershell
# 0) 备份（重要）
Copy-Item "$env:USERPROFILE\.dsh\profiles\web\cordis.patch.yml" `
          "$env:USERPROFILE\.dsh\profiles\web\cordis.patch.yml.bak-$(Get-Date -Format yyyyMMdd)"

# 1) 备份 profile 的三个文件到项目
$dst = ".\dsh-profile\web"
New-Item -ItemType Directory -Force -Path $dst | Out-Null
Copy-Item "$env:USERPROFILE\.dsh\profiles\web\package.json"      $dst
Copy-Item "$env:USERPROFILE\.dsh\profiles\web\pnpm-lock.yaml"    $dst
Copy-Item "$env:USERPROFILE\.dsh\profiles\web\cordis.patch.yml"  $dst

# 2) 换成 npm 精确版本（更可复现）
dsh plugin --profile web add @anionex/dsh-turn-rewind@0.3.15

# 3) 重启 dsh web（会中断当前会话，先保存工作）
#    可用现有 ~/.dsh/restart-web-turn-rewind.ps1 的逻辑，后续收编成项目脚本
```

**验收标准**：

- `dsh --profile web --dump-config` 里能看到 turn-rewind 节点；
- 电脑浏览器打开 DSH Web，用户消息下有回退图标；
- 手机浏览器访问同一地址（同 Wi-Fi 或隧道），回退图标同样存在、三种模式可用；
- 触发一次「只恢复文件」的小范围回退，确认有预览 + 最终确认。

### 第 2 步（半天）：项目自带 DSH_HOME 的 POC

```powershell
$env:DSH_HOME = "<项目目录>\dsh-home"
dsh web    # 首次会自动初始化 profile 模板
# 然后把 step 1 的 web profile 资产/依赖装进这个 home，验证插件、会话、快照都在项目目录内
```

验收：`dsh-home` 内出现 `profiles/web`、`sessions`、`change-ledger`；手机访问新实例时回退功能可用；把整个 `dsh-home` 换台机器（或改名）后仍能起来。

### 第 3 步：按最终形态选路

- **手机端最终是「WebView/浏览器直连 DSH Web」** → 就用方案一/二，手机端零改造；
- **微信/QQ Bot** → 回退做成 host 侧命令/服务，或换消息级插件；
- **坚持 chat-demo 直连 API** → 原生实现「回到某一轮」的分支功能，不要引入 DSH 插件。

---

## 6. 参考链接

**DSH / 插件机制**
- DSH 仓库：https://github.com/deepseek-ai/deepseek-harness
- DSH 文档（公网部署/模型配置）：https://deepseek-harness.github.io/deepseek-harness/
- 插件目录（社区）：https://dshbase.com/zh/plugins/directory/

**回退类插件**
- turn-rewind：https://github.com/Anionex/dsh-turn-rewind ｜ npm `@anionex/dsh-turn-rewind`
- session-rewind：https://github.com/2310770803/dsh-session-rewind ｜ npm `dsh-session-rewind`
- message-rewind：https://github.com/xCube007/dsh-message-rewind ｜ npm `dsh-message-rewind`
- rewind-plugin（消息召回）：https://github.com/JochenYang/dsh-rewind-plugin
- netcatty rewind：https://github.com/netcatty/dsh-rewind
- checkpoint-rewind：https://github.com/PerryLink/dsh-checkpoint-rewind

**本机相关**
- profile：`~/.dsh/profiles/web`
- 回退快照：`~/.dsh/change-ledger`
- 手动重启脚本：`~/.dsh/restart-web-turn-rewind.ps1`
- 相关调研：本目录 `手机端Agent方案调研.md`（远程接入/安全/合规）
