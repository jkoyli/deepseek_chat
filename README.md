# 手机端 DSH

本目录用于存放**多个互相独立的手机端项目**，每个项目一个子文件夹，各自有独立的依赖、构建产物和说明文档，互不干扰。

## 📥 APK 下载（Android）

| 文件 | 说明 |
|---|---|
| **[DeepSeekChat-v1.0.18.apk](deepseek-chat/apk/dist/DeepSeekChat-v1.0.18.apk)** | Android 安装包（v1.0.18 / versionCode 19，5.06 MB，已签名） |
| [version.json](deepseek-chat/apk/dist/version.json) | 应用内更新清单（版本号、大小、sha256） |
| [APK 使用说明](deepseek-chat/APK使用说明.md)｜[网页版使用说明](deepseek-chat/使用说明.md) | 安装、更新、使用方法 |

**手机直接下载地址**（可复制到手机浏览器打开）：

```text
https://github.com/jkoyli/deepseek_chat/raw/main/deepseek-chat/apk/dist/DeepSeekChat-v1.0.18.apk
```

> SHA-256：`6f431c36dc7afc5dbe7d7fbddb0d975614cca0f0a3c2dd15b2b41b28c3adfbd7`（与 `version.json` 一致）
> 覆盖安装不丢数据；更新前请确认包名 `com.luoxi.deepseekchat` 与签名一致。

| 目录 | 项目 | 说明 |
|---|---|---|
| [deepseek-chat](deepseek-chat/) | DeepSeek 手机聊天工具 | 手机直连各家 LLM API 的聊天工具：局域网网页版 + 独立 Android APK。安装/使用见 [deepseek-chat/使用说明.md](deepseek-chat/使用说明.md) 与 [deepseek-chat/APK使用说明.md](deepseek-chat/APK使用说明.md) |

> 后续新增的微信 / QQ 远程连接项目将作为平级目录放在本目录下，各自独立维护。

约定：

- 项目之间不共享代码、`node_modules` 和构建产物；
- 各自在项目目录内执行构建/启动命令，文档中的路径均以项目目录为基准；
- 新增项目时，请在本表追加一行。
