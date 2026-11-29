# 多服务商 LLM API 协议事实清单（前端直连版）

> 用途：手机端聊天客户端（React/TS，无后端）做多服务商适配时的字段级依据。
> 核对方式：官方文档（可直连的部分）+ 各官方 SDK 的类型定义（`openai@7.65.0`、`@anthropic-ai/sdk@1.14.0`、`@google/genai` 最新版、`zai-sdk`、DashScope/Moonshot/SiliconFlow/Ollama 官方文档）。
> 标注 **「未确认」** 的条目 = 官方文档本次无法访问且 SDK 类型未覆盖，落地前需实测或再核对。
> 注意：本文按 2026 年当前线上文档/模型命名整理，模型名演进很快（如 DeepSeek 已由 `deepseek-reasoner` 改为 `deepseek-flash`/`deepseek-v4-pro`）。

---

## 1. OpenAI Chat Completions 协议

### 端点 / 鉴权
- 创建：`POST https://api.openai.com/v1/chat/completions`
- 鉴权：`Authorization: Bearer <API_KEY>`；可选 `OpenAI-Organization`、`OpenAI-Project`；`Content-Type: application/json`
- 模型列表：`GET https://api.openai.com/v1/models`（同一个 Bearer）
- 列表响应结构（SDK `Model` 接口，字段固定为这四个）：
  ```json
  { "object": "list",
    "data": [ { "id": "gpt-…", "object": "model", "created": 1700000000, "owned_by": "openai" } ] }
  ```
  注意：**没有** `context_length`、`capabilities`、价格等字段，能力必须客户端硬编码或探测。

### 请求关键字段
`model`、`messages[]`（`role`: `system|developer|user|assistant|tool`）、`stream`、`stream_options`、`max_completion_tokens`（`max_tokens` 已弃用且与 o 系列不兼容）、`temperature`、`top_p`、`tools`/`tool_choice`、`response_format`、`reasoning_effort`、`verbosity`(`low|medium|high`)、`web_search_options`。

### 流式解析要点
- 行格式：`data: {json}\n\n`，结束行 `data: [DONE]`（不是 JSON，解析时先字符串比较）。
- chunk 结构：`{ id, object:"chat.completion.chunk", created, model, choices:[{ index, delta:{role?, content?, tool_calls?, refusal?}, finish_reason?, logprobs? }], usage? }`
- `finish_reason`：`stop | length | tool_calls | content_filter | function_call`(deprecated)，流式过程中为 `null`，最后一个内容 chunk 才给出。
- `usage`：**只有** 请求带 `stream_options: {"include_usage": true}` 时才出现；除最后一帧外为 `null`，最后一帧 `choices: []` 且带 usage。字段：`prompt_tokens`、`completion_tokens`、`total_tokens`、`completion_tokens_details.reasoning_tokens`、`prompt_tokens_details.cached_tokens`。
- 推理文本：官方 Chat Completions **不返回** 思维链正文（o 系列/GPT-5 系列），只有 `completion_tokens_details.reasoning_tokens` 计数。第三方网关普遍额外注入 `delta.reasoning_content` 或 `delta.reasoning`（非官方字段，需按网关做容错）。

### 推理强度参数
- 字段名：**顶层 `reasoning_effort`**（字符串），不是 `reasoning: {effort}`。后者是 Responses API 的形状（`reasoning.effort`，另有 `reasoning.summary|context|mode`）。
- 取值（`openai@7` 的 `ReasoningEffort`）：`none | minimal | low | medium | high | xhigh | max`，SDK 注释明确写「并非所有推理模型都支持全部取值」；早期 GPT-5 文档只列 `minimal|low|medium|high`。→ 客户端必须按模型白名单降级。
- 适用模型：o 系列、GPT-5/5.x、GPT-6 系列等推理模型；非推理模型传该字段通常被忽略或 400（**未确认**具体行为，按模型）。
- 参数受限：推理模型不接受 `temperature`/`top_p`/`logprobs`/`presence_penalty` 等（o 系列报错，GPT-5 系列限制更宽松但**具体允许值未确认**）；`max_tokens` 不兼容推理模型，用 `max_completion_tokens`（含推理 token，推理吃光会 `finish_reason:"length"` 且 content 为空）。

### assistant 预填 / 继续生成
- Chat Completions **没有** prefill 字段；把 assistant 消息放到 messages 末尾只是「上下文」，不会从该文本续写（社区确认，官方未提供该能力；Responses API 亦无）。

### 图片输入
```json
{"role":"user","content":[
  {"type":"text","text":"描述这张图"},
  {"type":"image_url","image_url":{"url":"data:image/png;base64,<...>","detail":"auto|low|high"}}
]}
```
文件：`{"type":"file","file":{"file_data":"data:application/pdf;base64,…" 或 "file_id":"…","filename":"a.pdf"}}`。

### 错误结构
```json
{ "error": { "message": "…", "type": "invalid_request_error", "param": null, "code": "…" } }
```
HTTP 语义：400 参数/上下文超限、401 鉴权、403 权限、404 模型不存在、413 请求过大、429 限流（读 `Retry-After`）、500/503 服务端。

参考：[OpenAI chat completions 参数（SDK 类型）](https://unpkg.com/openai/resources/chat/completions/completions.d.ts) · [ReasoningEffort 枚举](https://unpkg.com/openai/resources/shared.d.ts) · [models 列表类型](https://unpkg.com/openai/resources/models.d.ts) · [官方文档入口](https://platform.openai.com/docs/api-reference/chat)（本机被 Cloudflare 拦截）

---

## 2. Anthropic Messages 原生协议

### 端点 / 鉴权
- 创建：`POST https://api.anthropic.com/v1/messages`
- 必带头：`x-api-key: <KEY>`、`anthropic-version: 2023-06-01`（当前稳定版本值；以官方 reference 为准）、`content-type: application/json`；可选 `anthropic-beta: <feature-flag>`
- 模型列表：`GET https://api.anthropic.com/v1/models` → `{ "data":[{ "id","display_name","created_at","type":"model" }], "has_more", "first_id", "last_id" }`
- `max_tokens` 在 REST 中必填（SDK 签名要求）。

### 流式 SSE 事件序列
每帧 `event: <type>` + `data: {json}`：
1. `message_start`（含 `message` 骨架：id/model/role/usage）
2. `content_block_start`（`index` + `content_block`，类型 `text|thinking|tool_use|redacted_thinking|server_tool_use|web_search_tool_result…`）
3. `content_block_delta`，`delta.type` 有：`text_delta`(`text`)、`thinking_delta`(`thinking`)、`signature_delta`(`signature`)、`input_json_delta`(`partial_json`，工具入参分片)、`citations_delta`(`citation`)
4. `content_block_stop`
5. `message_delta`（`delta.stop_reason`、`delta.stop_sequence`、`usage.output_tokens` 累计）
6. `message_stop`
- 另有 `ping`（保活，忽略即可）与 `error`（`{"type":"error","error":{...}}`）。
- `stop_reason`：`end_turn | max_tokens | stop_sequence | tool_use | pause_turn | refusal`。
- thinking 块必须**原样回传**（含 `signature`），否则多轮+工具会 400。

### thinking / 推理强度
- 手动预算（extended thinking）：`"thinking": {"type":"enabled","budget_tokens": N}`，`N` **≥1024 且必须 < `max_tokens`**；`display?: "summarized"|"omitted"`（老版本用 `summarized_thinking`，现以 `display` 为准）。
- 自适应：`{"type":"adaptive","display":"summarized"|"omitted"}`，由模型自己决定思考量（新模型默认形态）。
- 关闭：`{"type":"disabled"}`；另有 `{"type":"between_tools"}`（工具间思考）。
- 独立强度档：`output_config: { "effort": "low"|"medium"|"high"|"xhigh"|"max" }`（SDK `OutputConfig.effort`）。
- 是否要求特定模型：只有支持 thinking 的 Claude 型号接受 `thinking`（旧型号/某些型号传 `enabled` 会 400）；`adaptive` 与 `effort` 仅新世代型号支持（**逐模型未确认**，需按 `/v1/models` + 实测维护白名单）。
- usage 里 `output_tokens_details.thinking_tokens` 给出真实推理 token 数。

### 图片 / PDF / 文件
```json
{"type":"image","source":{"type":"base64","media_type":"image/jpeg|image/png|image/gif|image/webp","data":"<b64>"}}
{"type":"document","source":{"type":"base64","media_type":"application/pdf","data":"<b64>"}}
```
也支持 `source.type:"url"`（`URLImageSource` / `URLPDFSource`）与 `"text"` 纯文本 source。
Files API：当前协议里存在 `container_upload` 内容块与 `file_id`/`files-api-2025-04-14` beta 标识（DeepSeek 兼容文档也提到该 beta 名），说明官方已有文件上传机制；**上传端点与计费细节本次未确认**（Anthropic 文档站不可直连）。

### 服务端 web_search 工具与 citations
```json
"tools":[{ "type":"web_search_20250305", "name":"web_search",
           "max_uses":5, "allowed_domains":["a.com"], "blocked_domains":["b.com"],
           "user_location":{...} }]
```
- 版本化 type 目前还有 `web_search_20260209`、`web_search_20260318`（`name` 恒为 `"web_search"`）；`allowed_domains` 与 `blocked_domains` 互斥；`max_uses` 限制调用次数。
- 响应侧：`server_tool_use` 块 + `web_search_tool_result` 块（`web_search_result` 列表：url/title/encrypted_content/page_age）。
- citations：`text` 块内 `citations: [{ "type":"web_search_result_location", "url", "title", "encrypted_index", "cited_text" }]`；文档类引用还有 `char_location|page_location|content_block_location|search_result_location`。流式时通过 `citations_delta` 增量到达。

### 错误结构
```json
{ "type":"error", "error": { "type":"invalid_request_error", "message":"…" } }
```
HTTP/type 映射（SDK 错误类）：400 `invalid_request_error`、401 `authentication_error`、402 `PaymentRequired`、403 `permission_error`、404 `not_found_error`、408、413 `request_too_large`、429 `rate_limit_error`、500 `api_error`、**529 `overloaded_error`**（OverloadedError 状态码硬编码 529，值得单独重试策略）。

参考：[messages 类型定义（含 thinking / output_config / web_search / 错误类）](https://unpkg.com/@anthropic-ai/sdk/resources/messages/messages.d.ts) · [streaming 文档](https://platform.claude.com/docs/en/build-with-claude/streaming) · [extended thinking](https://platform.claude.com/docs/en/build-with-claude/extended-thinking)

---

## 3. Google Gemini API

### 端点 / 鉴权
- 非流式：`POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`
- 流式：`POST …/v1beta/models/{model}:streamGenerateContent?alt=sse`
- 鉴权：优先头 `x-goog-api-key: <KEY>`；兼容 `?key=<KEY>` 查询参数（前端直连会泄露到日志/Referer，手机端建议 header）。
- 模型列表：`GET https://generativelanguage.googleapis.com/v1beta/models?pageSize=50&pageToken=…`
  → `{ "models":[{"name":"models/gemini-…","displayName","description","inputTokenLimit","outputTokenLimit","supportedGenerationMethods":["generateContent",…],"thinking":{…}}], "nextPageToken":"…" }`
- 名字格式：响应里是 `models/gemini-3.8-flash`；调用路径里用 `{model}` 时可直接写 `models/xxx`（官方 SDK 两种都接受），**统一按 `name` 原样拼 URL 最稳**。

### 请求结构
```json
{ "systemInstruction": {"parts":[{"text":"…"}]},
  "contents":[ {"role":"user","parts":[
      {"text":"…"},
      {"inlineData":{"mimeType":"image/png","data":"<b64>"}},
      {"fileData":{"mimeType":"…","fileUri":"…"}} ]} ],
  "generationConfig": { "temperature":1, "maxOutputTokens":8192,
      "thinkingConfig": {"thinkingBudget":1024,"thinkingLevel":"LOW","includeThoughts":true} },
  "tools":[ {"googleSearch":{}} ] }
```
注意 Gemini 的角色只有 `user` / `model`（没有 assistant/system，system 走 `systemInstruction`），没有 `messages`。

### 流式解析要点
- `?alt=sse` 时每帧 `data: {GenerateContentResponse}`（**没有** `[DONE]`；以 `finishReason` 出现 + 连接关闭为结束）。
- 增量路径：`candidates[0].content.parts[]`，正文 `part.text`；思考内容为同一数组里 `part.thought === true` 的 text 分片；`part.thoughtSignature`（base64，不透明）需在后续请求原样回传以保住推理上下文。
- 计数：`usageMetadata`：`promptTokenCount`、`candidatesTokenCount`、`totalTokenCount`、`thoughtsTokenCount`、`cachedContentTokenCount`。
- 结束：`candidates[0].finishReason`：`STOP | MAX_TOKENS | SAFETY | RECITATION | LANGUAGE | OTHER`；被提示词拦截时另有 `promptFeedback.blockReason`、`candidates[0].safetyRatings[]`。

### thinkingConfig
- `thinkingBudget`（int）：**0 = 关闭思考，-1 = 自动/动态**；具体合法区间**逐模型不同**（官方表述为 model-dependent，本次无法直连文档，数值**未确认**，不要在前端写死；越界一般 400 INVALID_ARGUMENT）。
- `thinkingLevel`（枚举，字符串）：`THINKING_LEVEL_UNSPECIFIED | MINIMAL | LOW | MEDIUM | HIGH | XHIGH`（`@google/genai` 枚举实测存在这些值）。Gemini 3.x/4 系列改用 level 而非 budget；部分型号不支持 `MINIMAL`，传了会 400。同一请求不要同时依赖 budget 与 level。
- `includeThoughts: true` 才把思考文本放进 parts（否则只计 `thoughtsTokenCount`）。

### google_search grounding
```json
"tools": [ { "googleSearch": {} } ]
```
响应里取 `candidates[0].groundingMetadata`：`webSearchQueries`、`groundingChunks[].web.{uri,title}`、`groundingSupports[].{segment,groundingChunkIndices,confidenceScores}`、`searchEntryPoint.renderedContent`（前端展示的搜索建议 HTML）。`googleSearch` 与 `urlContext` 等可并列。

### 错误结构
```json
{ "error": { "code": 400, "message": "…", "status": "INVALID_ARGUMENT",
             "details": [ { "@type": "type.googleapis.com/google.rpc.ErrorInfo", "reason": "…" } ] } }
```
400 INVALID_ARGUMENT、403 PERMISSION_DENIED（key 无效/未开通）、404 NOT_FOUND（模型名错）、429 RESOURCE_EXHAUSTED（配额，读 `RetryInfo.retryDelay`）、500 INTERNAL、503 UNAVAILABLE。

参考：[generateContent 参考](https://ai.google.dev/api/generate-content) · [thinking 指南](https://ai.google.dev/gemini-api/docs/thinking) · [thinking 档位/预算对照（Firebase AI Logic）](https://firebase.google.cn/docs/ai-logic/thinking?api=dev) · [@google/genai 类型](https://unpkg.com/@google/genai/dist/genai.d.ts)

---

## 4. DeepSeek（我们已有 Anthropic 兼容通道）

### 现状（官方文档当前版本）
- OpenAI 兼容 base：`https://api.deepseek.com`（也接受 `…/v1`）
- Anthropic 兼容 base：`https://api.deepseek.com/anthropic`（即 `POST /anthropic/v1/messages`）
- 模型名：`deepseek-flash`（DeepSeek-V4.1-Flash）、`deepseek-v4-pro`（V4-Pro）。旧名 `deepseek-chat` / `deepseek-reasoner` / `deepseek-v4-flash` 已退役或仅被接受并路由到新模型——**不要再按 `deepseek-reasoner` 判断「是否推理模型」**，改为按「是否开启 thinking」判断。

### Anthropic 通道细节
- 鉴权：`x-api-key: <KEY>` **或** `Authorization: Bearer <KEY>`；`anthropic-version` **被忽略**；`anthropic-beta` 对 `/messages` 基本忽略（图片 `source.type:"file"` 需要 `files-api-2025-04-14`）。
- `thinking`：支持 `{"type":"enabled"}` / `{"type":"disabled"}`，`adaptive` 视为 enabled，**`budget_tokens` 被忽略**。
- `output_config`：**只支持 `effort`**，取值 `low | high | max`（对应 thinking 页的 Anthropic 格式写法 `{"output_config":{"effort":"low/high/max"}}`）。
- `max_tokens` HTTP 可选（SDK 必填），思考模式下实际上限可被服务端上调。
- `temperature` 区间 [0,2]，**思考模式固定 1.0**（不报错、也不生效）；`top_k`/`container`/`mcp_servers`/`service_tier` 忽略。
- 工具：`tools` 客户端工具不传 `type`（传 `type:"custom"` 会 422）；服务端工具只认 `deepseek_web_search`、`deepseek_read_url`。

### OpenAI 通道细节
- 思考开关：`{"thinking": {"type": "enabled" | "disabled"}}`（放 `extra_body`），**默认开启**，默认 effort = `high`。
- 强度：顶层 `reasoning_effort: "low" | "high" | "max"`；服务端映射：`minimal→low`、`low→low`、`medium→high`、`high→high`、`xhigh→high`、`max→max`、`ultra→max`。
- 推理正文：`reasoning_content`，与 `content` **同级**（`choices[0].delta.reasoning_content` / `message.reasoning_content`）。不带 `tools` 时无需回传（传了也被忽略）；**带 `tools` 时必须完整回传历史 `reasoning_content`，否则 400**。
- 思考模式下 `temperature`/`presence_penalty`/`frequency_penalty` 无效（不报错）；`top_p` 行为按模型（flash 思考模式有效区间 0.95–1.0）。
- 模型名兜底：`claude-opus*` → `deepseek-v4-pro`，其他 `claude*` → `deepseek-flash`；非 claude 的未知模型名 → 400。

参考：[Thinking Mode](https://api-docs.deepseek.com/guides/thinking_mode/) · [Using the Anthropic API](https://api-docs.deepseek.com/guides/anthropic_api) · [Models & Pricing](https://api-docs.deepseek.com/quick_start/pricing)

---

## 5. OpenAI 兼容网关的「思考开关 / 强度」

| 服务商 | 开关字段 | 强度字段与取值 | 返回推理字段 | 备注 |
|---|---|---|---|---|
| 阿里 DashScope 兼容模式 | `enable_thinking: true/false` | `reasoning_effort`: `minimal/low→low`、`medium/high→high`、`xhigh/max→xhigh`、`none→关闭`；或 `thinking_budget: int`（必须为正，**不能为 0**，默认随模型） | `reasoning_content` | `reasoning_effort` 与 `thinking_budget` 不能同时设（qwen4-max）；另有 `thinking_display:"summarized"`、`preserve_thinking: bool`、提示词 `/think` `/no_think` |
| 月之暗面 Kimi | K3 系列：**无** `thinking`，始终思考；`kimi-k2.6`/`kimi-k2.7-code`：`thinking.type: "enabled"|"disabled"`（默认 enabled；k2.7-code 只接受 enabled，传 disabled 报错） | K3：顶层 `reasoning_effort: "low"|"high"|"max"`（默认 `max`）；K2.x 无档位 | `reasoning_content` | `thinking.keep: "all"` 保留历史思考（Preserved Thinking）；注意与旧 `kimi-thinking-preview` 命名时代不同，按当前模型文档走 |
| 智谱 GLM | `thinking: {"type":"enabled"|"disabled"}`（enabled 为默认；**GLM-5.3/5.3-FLASH 已不允许 disabled**，传了报错） | `reasoning_effort`：GLM-5.3 系仅 `max|high|low`；GLM-5.2 支持 `max|xhigh|high|medium|low|minimal|none`（`none/minimal` = 放弃思考，`low/medium→high`，`xhigh→max`） | `reasoning_content` | 端点 `https://open.bigmodel.cn/api/paas/v4/chat/completions` |
| SiliconFlow | `enable_thinking: bool` | `thinking_budget: int` | `reasoning_content`（流式 `delta.reasoning_content`） | 也有 Anthropic 格式端点 |
| OpenRouter | `reasoning: {"enabled": true}` | `reasoning.effort`: `max|xhigh|high|medium|low|minimal|none`；或 `reasoning.max_tokens: int`（Anthropic/部分 Qwen 走这一支） | `message.reasoning` + `delta.reasoning_details[]`（`reasoning.text/summary/encrypted`，含 `format`） | `reasoning.exclude: true` 只思考不返回（仅 Chat Completions）；`GET /api/v1/models` 会返回 `reasoning.{supported_efforts,default_effort,default_enabled,mandatory,supports_max_tokens}` 可在 UI 里动态生成档位选择器 |
| Ollama | `think: true|false|null` | `think: "low"|"medium"|"high"`（字符串档位，取值必须来自 `/api/show` 的 `thinking.values`；传不支持的档位回落默认，**数字不支持**） | chat: `message.thinking`；generate: `thinking` | `POST /api/chat`、`/api/generate`；`values:[false]` 表示无法关闭思考 |

通用规律（做容错时按此排序探测）：
1. 先看模型清单里的能力声明（OpenRouter `reasoning`、Ollama `/api/show`），有就按它渲染 UI；
2. 没有就用 `thinking:{type}`（DeepSeek/GLM/Kimi 系）或 `enable_thinking`（Qwen/SiliconFlow 系）；
3. 强度优先 `reasoning_effort`（OpenAI 生态事实标准），没有再用 `thinking_budget`。

参考：[DashScope 参数说明](https://www.alibabacloud.com/help/en/model-studio/qwen-api-via-dashscope) · [DashScope 深度思考](https://help.aliyun.com/zh/model-studio/deep-thinking) · [Kimi Chat API](https://platform.moonshot.cn/docs/api/chat) · [智谱 深度思考](https://docs.bigmodel.cn/cn/guide/capabilities/thinking) · [SiliconFlow 推理模型](https://docs.siliconflow.cn/cn/userguide/capabilities/reasoning) · [OpenRouter Reasoning Tokens](https://openrouter.ai/docs/guides/best-practices/reasoning-tokens) · [Ollama Thinking](https://docs.ollama.com/capabilities/thinking)

---

## 6. 横切差异：模型列表 / 错误码

### 模型列表对比
| 协议 | 端点 | 鉴权 | 关键差异 |
|---|---|---|---|
| OpenAI | `GET /v1/models` | `Authorization: Bearer` | `{object:"list",data:[{id,object:"model",created,owned_by}]}`；**无能力字段** |
| Anthropic | `GET /v1/models` | `x-api-key` + `anthropic-version` | `{data:[{id,display_name,created_at,type}],has_more,first_id,last_id}`；**游标分页** |
| Gemini | `GET /v1beta/models` | `x-goog-api-key`（或 `?key=`） | `{models:[{name:"models/…",displayName,inputTokenLimit,outputTokenLimit,supportedGenerationMethods,thinking?}],nextPageToken}`；**名字带 `models/` 前缀** |
| DeepSeek | `GET /v1/models`（OpenAI 形状） | Bearer | 与 OpenAI 同形 |
| OpenRouter | `GET /api/v1/models` | **可匿名** | 最富：含 `pricing`、`context_length`、`reasoning` 元数据 |
| Ollama | `GET /api/tags` + `POST /api/show` | 无 | `show` 给 `thinking.values/default` |

### 状态码约定（4 家共同语义，差异点已标）
- `400` 参数/结构/上下文超限：OpenAI `invalid_request_error`；Anthropic `invalid_request_error`；Gemini `INVALID_ARGUMENT`；DeepSeek 同 OpenAI。**注意**：不支持某档 reasoning、`budget_tokens >= max_tokens`、Gemini 传不支持的 `MINIMAL`、DeepSeek 带 tools 却没回传 `reasoning_content` —— 全部落在 400，必须把后端 message 透传给用户看的调试面板。
- `401` 鉴权失败（key 错/过期）；Gemini 可能返回 403 `PERMISSION_DENIED`（key 未启用该 API）。
- `402` 余额不足：Anthropic 有独立 `PaymentRequiredError`；OpenAI 通常给 429 `insufficient_quota`；DeepSeek 余额不足为 402。
- `404` 模型名不存在（Gemini 用 `NOT_FOUND`，常见于漏了 `models/` 前缀）。
- `429` 限流：都带 `Retry-After`（Gemini 走 `RESOURCE_EXHAUSTED` + `RetryInfo.retryDelay`）。
- `5xx`：Anthropic 额外有 **`529 overloaded_error`**（SDK 有专门类），OpenAI 503、Gemini 500/503；统一按「指数退避 + 可取消」处理，且**不要**在 5xx 后自动重发带 tools 的请求（可能重复副作用）。

---

## 7. 统一抽象要吸收的差异清单

我们的内部模型：

```ts
type Reasoning = { enabled: boolean; level: 'low' | 'high' | 'max' };
```

映射表（伪代码，`budget` 为按 `maxTokens` 换算的 token 预算）：

```ts
// 通用常量
const ANTHROPIC_MIN_BUDGET = 1024;
const budgetFor = (level, maxTokens) =>          // Anthropic 要求 budget < max_tokens
  Math.min(level==='low' ? 0.2 : level==='high' ? 0.5 : 0.8) * maxTokens  →  clamp(1024, maxTokens-1024)

function applyReasoning(provider, r: Reasoning, req) {
  switch (provider) {

    case 'openai':                                  // 顶层字符串，7 档枚举，按模型白名单降级
      req.reasoning_effort = !r.enabled ? 'none'
        : r.level === 'low' ? 'low' : r.level === 'high' ? 'high' : 'high'; // 只有支持 xhigh/max 的型号才升到 'max'
      if (r.enabled && r.level === 'max' && modelSupports('xhigh')) req.reasoning_effort = 'max';
      delete req.temperature; delete req.top_p;     // 推理模型不接受
      req.max_completion_tokens = req.max_tokens; delete req.max_tokens;
      // 响应：delta.content 累加正文；usage.completion_tokens_details.reasoning_tokens 计数（无正文）

    case 'openai-responses':
      req.reasoning = { effort: r.enabled ? r.level : 'none' };   // 对象形态！与 chat 不同

    case 'anthropic':                               // budget 与 effort 不要同时发；二者都受模型支持与否限制
      if (!r.enabled) req.thinking = { type: 'disabled' };
      else if (modelSupports('effort')) {           // 新世代：自适应 + 档位
        req.thinking = { type: 'adaptive', display: 'summarized' };
        req.output_config = { effort: r.level };    // low|high|max 均是合法值
      } else {                                      // 老世代：手动预算
        req.thinking = { type: 'enabled', budget_tokens: budgetFor(r.level, req.max_tokens) };
      }
      // 解析：content_block_start(type:'thinking') → delta.type==='thinking_delta' 累加 thinking；
      //      结束时把 thinking 块连同 signature 一起回传历史

    case 'gemini':
      req.generationConfig.thinkingConfig = !r.enabled
        ? { thinkingBudget: 0, includeThoughts: false }
        : { thinkingLevel: r.level === 'low' ? 'LOW' : r.level === 'high' ? 'HIGH' : 'HIGH',
            includeThoughts: true };                // 'max' 无对应档；需要上限时用 thinkingBudget 大值（模型相关，未确认）
      // 解析：parts[] 里 thought===true 的分片进 reasoning 面板，否则进正文；thoughtSignature 原样回传

    case 'deepseek-anthropic':                      // 已有通道：budget_tokens 被忽略，只认 effort
      req.thinking = { type: r.enabled ? 'enabled' : 'disabled' };
      if (r.enabled) req.output_config = { effort: r.level };   // low|high|max 恰好对齐
      // 注意 anthropic-version 头会被忽略；带 tools 时必须回传历史 reasoning_content

    case 'dashscope':
      req.enable_thinking = r.enabled;
      if (r.enabled) req.reasoning_effort = r.level === 'low' ? 'low' : 'high';  // max→xhigh
      // 若模型不支持 effort：req.thinking_budget = budgetFor(...)（不能为 0）；preserve_thinking 视需要

    case 'kimi':
      if (isK3(model)) req.reasoning_effort = r.enabled ? r.level : 'low';       // K3 不能关闭思考
      else { req.thinking = { type: r.enabled ? 'enabled' : 'disabled' };
             if (isAlwaysThinking(model)) delete req.thinking; }

    case 'zhipu':
      req.thinking = { type: r.enabled ? 'enabled' : 'disabled' };               // 5.3 系 disabled 会 400
      if (r.enabled && modelSupports('effort')) req.reasoning_effort =
        r.level === 'low' ? 'low' : r.level === 'high' ? 'high' : 'max';

    case 'siliconflow':
      req.enable_thinking = r.enabled;
      if (r.enabled) req.thinking_budget = budgetFor(r.level, req.max_tokens ?? 8192);

    case 'openrouter':
      req.reasoning = !r.enabled ? { enabled: false }
        : { effort: r.level === 'low' ? 'low' : r.level === 'high' ? 'high' : 'max' };
      // 用 /api/v1/models 的 reasoning.supported_efforts 过滤后再发，免得 400
      // 回包读 delta.reasoning_details[]（text/summary/encrypted），exclude:true 时不要展示

    case 'ollama':
      req.think = !r.enabled ? false
        : r.level === 'low' ? 'low' : r.level === 'high' ? 'high' : 'high'; // 档位必须先经 /api/show 校验
      // 解析：chunk.message.thinking 进推理面板，chunk.message.content 进正文
  }
}
```

需要吸收的差异（按影响排序）：
1. **开关与档位是两个不同维度**，不同家拼在不同位置：`thinking:{type}`（DeepSeek/GLM/Kimi-K2）vs `enable_thinking`（Qwen/SiliconFlow）vs `think`（Ollama）vs 「不能关」（Kimi-K3、GLM-5.3、Qwen「仅思考模式」型号）。
2. **档位形态三派**：字符串 `reasoning_effort`（OpenAI/DeepSeek/Kimi-K3/GLM/DashScope/OpenRouter 的 effort）、token 预算（Anthropic `budget_tokens`、Gemini `thinkingBudget`、DashScope/SiliconFlow `thinking_budget`）、离散级别（Gemini `thinkingLevel`、Ollama 命名档）。同一请求不要混发两种。
3. **正文与推理是两路流**：字段名有 `reasoning_content`、`reasoning`、`reasoning_details[]`、`thinking`（Ollama）、`parts[].thought`（Gemini）、`thinking_delta`（Anthropic 事件），必须抽象成「一个文本流 + 一个推理流」两个累加器，且 UI 要能在推理结束后原地折叠。
4. **签名/上下文回传**：Anthropic `signature`、Gemini `thoughtSignature`、DeepSeek（带 tools 时）`reasoning_content`、Kimi `thinking.keep` —— 任何“历史消息重放”都必须原样带上，否则 400 或降质。这是最容易漏的兼容点。
5. **usage 命名各不相同**：`prompt_tokens/completion_tokens`、`input_tokens/output_tokens`、`promptTokenCount/candidatesTokenCount`；推理 token 分别藏在 `completion_tokens_details.reasoning_tokens`、`output_tokens_details.thinking_tokens`、`thoughtsTokenCount`。
6. **流式结束信号有四种**：`data: [DONE]`（OpenAI/DeepSeek/SiliconFlow）、`message_stop` 事件（Anthropic）、`finishReason` 出现后关流（Gemini）、JSON 行不带前缀或带 `done:true`（Ollama 原生 `/api/chat`）。解析器要按 provider 选终止条件，别统一等 `[DONE]`。
7. **Gemini 与其它家结构差异最大**（`contents/parts`、无 `messages`、角色叫 `model`、系统提示独立字段、无 `[DONE]`、模型名带 `models/` 前缀），建议单独一个 adapter，不要塞进 OpenAI 形状的通用转换层。
8. **图片/文件编码**：OpenAI/DeepSeek 用 `image_url:{url:"data:…;base64,…"}`；Anthropic 用 `{type:'image',source:{type:'base64',media_type,data}}`；Gemini 用 `inlineData:{mimeType,data}`；PDF 目前只有 Anthropic/Gemini 明确支持（OpenAI 走 `file` part）。
9. **错误可重试性不同**：529（Anthropic）/503（Gemini、OpenAI）可重试；400 里混着“不支持该档位/参数组合”这类**永久性**错误，必须区分而不是一律退避重试。
10. **能力发现几乎都缺失**（除 OpenRouter/Ollama），所以「哪些模型支持哪档 reasoning」只能靠客户端维护一张表 + 400 时自动降档重试一次。
