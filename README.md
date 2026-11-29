# 手机端 DSH

本目录用于存放**多个互相独立的手机端项目**，每个项目一个子文件夹，各自有独立的依赖、构建产物和说明文档，互不干扰。

| 目录 | 项目 | 说明 |
|---|---|---|
| [deepseek-chat](deepseek-chat/) | DeepSeek 手机聊天工具 | 手机直连 DeepSeek API 的聊天工具：局域网网页版 + 独立 Android APK。安装/使用见 [deepseek-chat/使用说明.md](deepseek-chat/使用说明.md) 与 [deepseek-chat/APK使用说明.md](deepseek-chat/APK使用说明.md) |

> 后续新增的微信 / QQ 远程连接项目将作为平级目录放在本目录下，各自独立维护。

约定：

- 项目之间不共享代码、`node_modules` 和构建产物；
- 各自在项目目录内执行构建/启动命令，文档中的路径均以项目目录为基准；
- 新增项目时，请在本表追加一行。
