# dsh-vision-proxy

[English](README.en-US.md) | [简体中文](README.md)

**保持 DeepSeek 作为对话大脑，图片照样直接发。** 为 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 打造：GUI 附加图片自动转译，纯文本 DeepSeek 也能识图。

<p align="center">
  <a href="https://awesome-dsh-plugin.com"><img src="https://awesome-dsh-plugin.com/badge.svg" alt="awesome · DSH plugin" /></a>
  <a href="https://www.npmjs.com/package/dsh-vision-proxy"><img src="https://img.shields.io/npm/v/dsh-vision-proxy?style=flat-square" alt="npm version" /></a>
  <a href="https://github.com/Flyvhidbwo/dsh-vision-proxy/actions/workflows/ci.yml"><img src="https://github.com/Flyvhidbwo/dsh-vision-proxy/actions/workflows/ci.yml/badge.svg" alt="CI (Node 22/24)" /></a>
  <img src="https://img.shields.io/badge/tests-45%20passed-2EA44F?style=flat-square" alt="45 项测试通过" />
  <img src="https://img.shields.io/badge/license-MIT-0B7285?style=flat-square" alt="MIT" />
  <img src="https://img.shields.io/badge/node-%3E%3D22.19-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node >=22.19" />
  <a href="https://github.com/Flyvhidbwo/dsh-vision-proxy"><img src="https://img.shields.io/github/stars/Flyvhidbwo/dsh-vision-proxy?style=flat-square" alt="GitHub stars" /></a>
</p>

> ⚠️ **兼容性与定位（v0.5.5）**：最低宿主要求为 **dsh `>=0.2.0-rc.1`**，此前已在 dsh 0.2.1-rc.5 完成适配验证。已使用 dsh 0.3.0-rc.5 和 0.4.0-alpha.1 的实际发布运行组件与模拟端点验证 Pro 图片转译、Flash 原生直通及附件字节限制；设置页恢复后仍能保存的修复已在三个版本的实际客户端组件上验证。尚未做新版本 Windows 桌面端的完整端到端测试。**设置 → 识图代理** 提供两档可视化配置（官方 `deepseek-flash` 零配置 / 自定义 VLM 端点），改动实时生效、无需重启。
>
> dsh 0.2.x 起 DeepSeek 账号/官方视觉模型**原生支持图片**（如 `deepseek-flash`、`deepseek-v4-flash-vision-exp`）——**用原生视觉模型时不需要本插件**。本插件补的是另一半：**纯文本模型依然看不了图**（如 `deepseek-v4-pro`），插件把图片转译成文字后交给它们。插件适用于：Pro/文本模型识图、本地 Ollama、自定义 OpenAI 兼容 VLM；**默认开启原生视觉直通**，此时支持图片的内层模型会直接收到图片附件。需要本地转译时请按[隐私](#隐私)配置。
>
> 0.5.0 修复了 0.4.1 在 dsh 0.2.x 上「静默失效」的根因：0.2.x 的 `ctx.llm.registration()` 在包装路由尚未注册时**抛** `NO_ADAPTER`（而非返回 undefined），旧版在 `apply()` 里同步调用它 → 条目不激活、路由从不出现。现在改为惰性解析 + 自动发现内层路由（`deepseek-official` / `deepseek-account` 皆可）。

## 为什么需要它

DeepSeek Harness 原生按模型声明的 `inputModalities` 决定是否放行图片附件。DeepSeek 的 chat-completions 线路是纯文本的，所以选中 DeepSeek 时附加图片会被原生拒绝。已有的视觉插件提供 `view_image` 等*工具*（适用于文件路径），但 **GUI 图片附件对纯文本模型依然失败**。

本插件补上这个缺口：注册一条新提供商路由（`deepseek-vision`），包装真正的 DeepSeek 适配器——对外声明支持图片输入（附件预检放行），并在需要转译时将附加图片转成文字后委托给 DeepSeek；原生视觉直通是例外。对话仍然由 DeepSeek 作答，识图只是附加能力。

```
用户附加图片 ──▶ deepseek-vision 路由 ──▶ 经 VLM 转译（OCR+版式+细节）
                   │                        │
                   ▼                        ▼
            DeepSeek 作答 ◀── 纯文本对话（图片已替换为 [图片转译] 文字）
```

## 特性

- **设置页两档模式**。dsh **设置 → 识图代理**：默认档「DeepSeek 官方识图」零配置（自动复用 `DEEPSEEK_API_KEY` + `api.deepseek.com` 的 `deepseek-flash`），页面上只有模式选择；切到「自定义 VLM 端点」才展开端点 / 模型 / 超时等完整配置。保存写入 profile 的 `cordis.patch.yml`，**后续对话立即生效，无需重启**；密钥字段只显示「已保存」，永不回显到浏览器。
- **原生识图直通**。开启 `nativeVisionPassThrough`（默认）且内层模型声明支持图片时，图片附件直接交给内层适配器、**不经过转译**。远程内层模型可能直接接收图片；需要强制转译时关闭此选项。
- **内层路由自动发现**。配置的 `innerProvider` 没注册时，按 `deepseek-official` → `deepseek-account` → 任一已注册路由的顺序自动挑选：API-key profile 与「DeepSeek 账号登录」profile 都能开箱即用。
- **超时与重试策略**。公网匿名端点受 20 秒超时上限约束，遇到 HTTP 429 立即失败；限速、超时或连接故障可触发 60 秒端点冷却。回环端点不受公网匿名策略限制，使用配置的超时并可发送 `keep_alive`；服务本身的限速或其他限制仍取决于服务。
- **多模型、多厂商**。可配置支持 OpenAI 兼容 `/chat/completions` 图片输入的 VLM 端点；请确认实际模型支持图片且账户有访问权限。每条 `fallbackModels` 均可指定 `baseURL`/`model`，不同条目可能将图片发往不同服务。
- **自动探测本地 Ollama**。`autoLocalOllama`（默认开）启动时探测 `http://localhost:11434`，检测到后放在主转译端点及已配置的 `fallbackModels` 之后。仅检测到 Ollama 不代表图片只在本机处理。
- **明确的失败提示**。需要密钥但未配置的尝试会跳过；所有尝试都失败时按 `failureMode` 返回占位提示或错误。
- **显式选择转译来源**。标准安装默认为 `source: deepseek`，复用 `DEEPSEEK_API_KEY`。如需使用其他 VLM，请明确选择 `source: custom` 并配置端点、模型及所需凭据；设置环境变量并不会覆盖明确选择的官方模式。
- **降级链 + 错误分类**。`rate_limit` / `quota` / `auth` / `region` / `model_not_found` / `context_too_large` / `http` 分类给出可操作提示；占位符会报告**每一次尝试**而不仅是第一条。
- **思考型模型兜底**。`qwen3-vl`、`deepseek-flash` 这类思考模型可能把输出预算全花在 `reasoning` 上、`content` 为空——此时自动回退使用推理文本，不丢弃已经完成的识图结果。
- **转译不因会话取消而中断**。默认不把会话层的中止信号链进转译请求（`abortWithSession: false`）：dsh 在处理大图时会取消/重发请求，旧行为会在推理中途掐断已完成的工作。需要严格取消时可在设置页打开。
- **内容哈希缓存**。转译结果按图片字节的 SHA-256 缓存（进程内，上限 200）——同一张图每个进程最多转译一次，重新附加或换对话也命中。
- **自动降采样（可选）**。dsh 0.2.x 走附件服务的 `readImageRequest` 投影（原生缩放、带缓存）；旧版 / 无投影后端回退 `readImage` + 可选 `sharp` 降采样。
- **兼容 `read_image`**。原生 `read_image` 工具在该路由下同样可用（它的能力门禁读取同一份模型信息）。

## 转译端点与模型示例

标准安装走官方模式；自定义模式使用 `baseURL` + `model`，按端点要求配置 `apiKey`。下表为配置示例，并非对当前模型可用性、价格、配额或限速的保证：

| 场景 | baseURL | model | 说明 |
|---|---|---|---|
| **DeepSeek 官方识图**——默认 | `https://api.deepseek.com` | `deepseek-flash` | 复用 `DEEPSEEK_API_KEY`，无需单独的 VLM 密钥 |
| **百炼（国内）** | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen3.7-flash` / `qwen3-vl-flash` | 自定义模式示例；按平台要求配置密钥 |
| **本地 Ollama** | `http://localhost:11434/v1` | 已验证可识图的模型 ID | 自定义主端点或自动探测的末尾备用端点；核实本地服务与模型，见[隐私](#隐私) |
| **QwenCloud（国际）** | `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` | `qwen3-vl-plus` 等 | 国际版 |
| **智谱** | `https://open.bigmodel.cn/api/paas/v4` | `glm-4.6v-flash` | 自定义模式示例；按平台要求配置密钥 |
| **其他 OpenAI 兼容端点** | 你的端点 | 你的模型 | 需要实际支持 `/chat/completions` 图片输入 |

> 插件不内置第三方匿名公共端点。只在已核实端点允许无认证请求时使用 `anonymous: true`；这只影响认证/请求策略，不表示免收费、无限额或不限速。

### 价格、配额与速率

各端点的价格、图片计量方式、可用额度及速率限制随供应商、模型与账户而异，请以实际服务的计费和用量信息为准。本地推理仍有硬件、电力等成本，远程内层模型的对话请求也可能计费。复用现有密钥、匿名访问或使用本地地址都不代表没有费用或配额限制。

**凭据读取**：官方主端点先尝试宿主的 `DEEPSEEK_API_KEY` 凭据，再读同名环境变量。自定义端点优先使用非空 `apiKey`，否则读取 `$VISION_API_KEY`（未设置时读取 `$DASHSCOPE_API_KEY`）。公网 `anonymous: true` 不发 Authorization 头；回环端点允许缺少密钥，但如有配置或环境密钥仍可能发送，服务本身可能要求认证。需密钥而无可用密钥的尝试会跳过。

## 快速开始

```sh
# 桌面端（profile 名以实际为准：桌面客户端用 desktop，`dsh web` 用 web）
dsh plugin --profile desktop add dsh-vision-proxy
```

安装并启用后（需要时重启 dsh）：

1. 模型选择器里出现 **DeepSeek + 自动识图**（选它才能让纯文本大脑收到图片）；
2. **设置 → 识图代理** 里改配置（保存后下一轮对话生效，无需重启，密钥不回显）；
3. 把图片粘贴进任意对话——完事。

> **标准安装默认**：需要转译时先尝试官方 `deepseek-flash`（`DEEPSEEK_API_KEY`、`https://api.deepseek.com`），再尝试已配置的备用端点，最后尝试自动探测的 Ollama（如有）。需要自己的端点时，请明确选择并保存「自定义 VLM 端点」与实际模型；想限制本地转译或关闭原生直通时见[隐私](#隐私)。

如果安装提示 `Ignored build scripts`，请先核对当前 profile、安装来源和待批准脚本。插件的 `postinstall` 只显示安装及隐私提示；可选依赖 `sharp` 有独立的安装脚本。只批准你已审核且信任的脚本，不要全局放行。

- **Web → 插件**：核对列表中的每一项。确认整组都可信后，选「允许这些脚本并重试」。
- **命令行（pnpm 11）**：用 `dsh plugin --profile <profile> ignored-builds` 查看同一 profile 的批准键，再用 `dsh plugin --profile <profile> approve-builds <key>` 逐项批准已审核的键（npm 源包通常是包名）。批准后重跑原安装命令。如果命令成功但插件仍是「已安装、未启用」，在「插件」页面启用它。退出码为 0 不代表插件已经启用。

> **npm 官方源太慢？** `dsh plugin --profile desktop add dsh-vision-proxy --registry=https://registry.npmmirror.com`（参数会转发给 pnpm）。

### 备选安装方式（npm 暂时不可用时）

- **从 GitHub 安装**：`dsh plugin --profile desktop add github:Flyvhidbwo/dsh-vision-proxy`；桌面端在「插件 → 添加插件」里填 `github:Flyvhidbwo/dsh-vision-proxy`。装到的是仓库默认分支（含最新修复）。
- **从本地压缩包安装**：桌面端「插件 → 添加插件」的输入框是**纯文本**（没有文件选择器）：把 `.tgz` 的**绝对路径**粘进去即可，例如 `C:\Users\<你>\Downloads\dsh-vision-proxy-0.5.5.tgz`。dsh 的 plugin-manager 会把绝对路径的 `.tgz` 识别为 `tarball` 类型（rc5 已确认 `inspect` 返回 `kind: tarball`）。
- **从本地目录安装**：先把 `.tgz` 解压成目录，再把该目录的绝对路径粘进同一个输入框（依赖以 `file:` 链接方式记录，之后别删这个目录）。

**pnpm 11 的来源限定批准键**：本地 `.tgz` 或 Git 安装要用 pnpm 为该来源显示的完整键，例如 `dsh-vision-proxy@file:…`，不要换成裸包名 `dsh-vision-proxy`。路径以当前 profile 的输出为准；仍需单独核对同时出现的 `sharp`。本地 `.tgz` 的审批、重试和启用已在 Linux 上用 Harness `0.4.0-alpha.2` 和 pnpm `11.25.0` 验证，未验证 Windows 桌面端的这套流程。

## 现场演示：真实对话中的识图

一段 `deepseek-vision` 路由上的真实对话（DeepSeek-V4-Flash 作为大脑）：用户粘贴了一张表情包并问 **"你看到了什么"**，图片被 VLM 自动转译，DeepSeek 基于文字完整作答——单步，约 7.6 秒。

<p align="center">
  <img src="assets/demo-selector.png" width="49%" alt="模型选择器：DeepSeek + 自动识图 路由已选中" />
  <img src="assets/demo-reply.png" width="49%" alt="DeepSeek 基于转译内容的完整回答" />
</p>

*左图：模型选择器显示 `deepseek-vision` 路由（**DeepSeek + 自动识图**）已选中——这正是图片附件得以放行的原因。右图：DeepSeek 基于转译文字给出的完整回答。*

```
用户粘贴表情包 + "你看到了什么"
  → 图片块经 VLM 自动转译（OCR + 版式）：
      "我是吃白饭的 / 蓝色大肥鱼！ (理直气壮.jpg) — Q版蓝发女仆装少女，
       身后蓝鲸尾巴，端碗举筷，表情兴奋"
  → DeepSeek 基于文字对表情包做完整视觉分析
```

两条自主路径都覆盖：`view_image` 工具（任意路由，支持文件路径与 URL）和图片块自动转译（`deepseek-vision` 路由——对话中途附加的图片）。

## 配置

**首选：dsh 设置页**。设置 → **识图代理** 里可直接编辑 15 个常用字段；保存写入 profile 的 `cordis.patch.yml`，**下一轮对话立即生效，无需重启**。密钥字段只显示「已保存」（密文永不下发浏览器），留空表示不修改。

**需要重启的四项**（`providerId`、`innerProvider`、`autoLocalOllama`、`fallbackModels`）仍写在 profile patch 里，用 **id 定向覆盖**，不要用 `insert`：

```yaml
# $DSH_HOME/profiles/desktop/cordis.patch.yml —— 用户层覆盖示例
- id: dsh-vision-proxy
  name: 'dsh-vision-proxy'
  config:
    providerId: deepseek-vision     # 模型选择器里的路由 id
    innerProvider: deepseek-official # 包装哪条现有路由；留空/失效时自动发现 deepseek-account
    autoLocalOllama: true
    fallbackModels: []              # 可自行添加 {model, baseURL, apiKey?, anonymous?, timeoutMs?}
```

> ⚠️ **不要写成 `- insert: [{id: dsh-vision-proxy, …}]`。** dsh 的 patch 语义里 `insert` 是往条目列表**追加**——bundle 自带的条目和你写的同 id 条目会同时存在并被实例化，`deepseek-vision` adapter 会被**注册两次**（行为未定义）。顶层 `- id:` 条目才会命中既有行并**整体替换其 `config`**；未列出的键回落到插件 zod schema 的默认值。注意：设置页保存时也会写成这种 id 定向覆盖。

| 键 | 默认值 | 含义 |
|---|---|---|
| `providerId` | `deepseek-vision` | 模型选择器中显示的路由 id（**改需重启**） |
| `innerProvider` | `deepseek-official` | 被包装的现有适配器路由；未注册时自动回退 `deepseek-account` → 任一已注册路由（**改需重启**） |
| `baseURL` | DashScope 兼容模式 | OpenAI 兼容 VLM 端点（任意厂商，含 Ollama） |
| `apiKey` | `''` | VLM 密钥；回退读取 `$VISION_API_KEY`，再回退 `$DASHSCOPE_API_KEY`。**Windows 下环境变量变更可能不生效，直写这里最可靠**；设置页不回显 |
| `anonymous` | `false` | 公网匿名端点跳过 Authorization 头，受 20s 超时上限约束；仅用于实际允许无认证访问的服务。回环地址不受公网匿名策略限制，不代表服务不会转发或限速 |
| `model` | `qwen3.7-flash` | 视觉模型 id（如 `qwen3-vl-flash`、`glm-4.6v-flash`、`qwen3-vl:8b`） |
| `maxTokens` | `8192` | VLM 输出上限（思考型模型先耗推理 token，预算给足） |
| `timeoutMs` | `120000` | VLM 请求超时（公网匿名端点强制 20s 上限；本机端点用满此值） |
| `maxImagePixels` | `4000000` | 超过该像素数的图片转译前自动降采样（0 关闭） |
| `keepAlive` | `30m` | 仅本机端点发送的 `keep_alive`（Ollama 模型常驻时长；留空不发送） |
| `marker` | `[图片转译]` | 每条转译文本前加的前缀标记 |
| `failureMode` | `placeholder` | 全部 VLM 失败时的行为：`placeholder`（默认）插入 `[图片转译失败: 原因]` 文本并继续对话；`error` 则整轮失败 |
| `abortWithSession` | `false` | 是否让会话层取消中止正在进行的转译。默认关闭：已完成的一次推理不因 dsh 的重发/取消被丢弃 |
| `source` | `deepseek` | 识图来源：`deepseek`（默认，官方 `deepseek-flash` + 你的 `DEEPSEEK_API_KEY` + `api.deepseek.com`，零配置）或 `custom`（自定义端点 / Ollama）。未设置时按配置自动推断，保证旧配置继续可用 |
| `deepseekVisionModel` | `deepseek-flash` | 官方识图所用模型（`source: deepseek` 时生效） |
| `deepseekThinking` | `disabled` | 官方识图是否开思考链：默认 `disabled` 直接给答案，省 token 更快；`adaptive` / `enabled` 让模型先思考 |
| `deepseekVision` | — | 已废弃，旧配置兼容用：`false` 等价于 `source: custom` |
| `nativeVisionPassThrough` | `true` | 选中的模型原生支持图片时直接透传，不再二次转译 |
| `autoLocalOllama` | `true` | 启动时探测 `http://localhost:11434`；检测到放在主端点与已配置备用端点之后（**改需重启**） |
| `localOllamaModel` | `''` | 指定 Ollama 模型 id；留空自动选本地 Ollama 报告的第一个视觉模型 |
| `fallbackModels` | `[]` | 降级链：`{model, baseURL?, apiKey?, anonymous?, timeoutMs?}`，每条可指向**不同厂商**；无 key 的非匿名条目自动跳过（**改需重启**） |

> **Windows 上关于 API key 的说明**：`dsh --profile <name> --dump-config` 会原样打印组合后的配置（写在 `cordis.patch.yml` 里的 key 会出现在明文输出中），但另一方面，进程启动后设置的环境变量（explorer.exe 会缓存旧环境）可能永远到不了正在运行的 dsh。如果你明明导出了 key 却看到 `skipped — no API key`，**请在设置 → 识图代理里直接填 key**（或写进插件配置）。

## 安装后验证

```sh
dsh --profile desktop --dump-config | grep -A3 dsh-vision-proxy   # 应恰好一个条目（注意：会明文打印配置，含 key）
```

1. 重启 dsh → 模型选择器出现 **DeepSeek + 自动识图**。
2. 设置里出现 **识图代理** 页（说明 volatile 配置命名空间已服务）。
3. 向对话粘贴图片 → 应看到 `[图片转译]` 标记后 DeepSeek 作答。
4. 若选中的模型本身支持图片（如 `deepseek-flash`），图片会**直接透传**、不产生转译请求。

## 行为说明

- 只有含图片块的消息才会被处理；纯文本对话零开销直达 DeepSeek。
- 公网匿名端点：20 秒硬超时上限、HTTP 429 立即失败（不重试）、失败后触发 60 秒端点冷却——连发图片不会反复踩坏端点。**本机/回环端点不受匿名策略约束**。
- **网络层失败（fetch failed / 连接被拒等）同样进入 60 秒冷却**，死端点不会每轮重试。
- **会话永不中毒**（`failureMode: placeholder`，默认）：某张图全部 VLM 失败时插入 `[图片转译失败: 原因]` 占位文本并继续对话（原因包含**每一次尝试**）；失败的图片按内容哈希记忆 60 秒，期间不再发起网络请求。
- **思考型模型**：`content` 为空但有 `reasoning` / `reasoning_content` 时，用推理文本作为转译结果，不丢弃已完成的识图。
- 全部链路条目都失败才报错（`failureMode: error` 时），错误会列出每一次尝试并附可操作指引。
- 转译结果按图片内容哈希进程内缓存（永不落盘）。
- 启动时写入一行摘要日志（路由 id、内层路由、VLM 模型、端点、超时、maxTokens、failureMode、key 来源与降级列表；key 本身从不打印）。
- 测试：**34 个单测**（含对真实 `dsh-llm` 运行时的契约验证，可运行 `scripts/verify-runtime-contract.mjs` 复现），GitHub Actions 在 Node 22/24 上运行。
- 转译质量：密集 UI 截图可能丢失小字细节——这是视觉模型的能力上限，不是插件 bug。OCR 重度场景建议换更强模型（如 `qwen3-vl-plus`）或调大 `maxTokens`。

## 排障

| 现象 | 原因与解决 |
|---|---|
| 0.4.1 在 dsh 0.2.x 上「完全不可用」：终端打印 `1 entry did not activate`、模型选择器没有分组 | 0.2.x 的 `ctx.llm.registration()` 抛 `NO_ADAPTER`，旧版在 `apply()` 同步调用导致条目不激活。**升级到 0.5.0**（惰性解析 + 内层路由自动发现） |
| 模型选择器里没有「DeepSeek + 自动识图」 | 确认 profile 的 `cordis.patch.yml` 里有且仅有一个 `dsh-vision-proxy` 条目；确认插件已安装（`dsh --profile desktop --dump-config`）。若目标是账号登录 profile，`innerProvider` 设为 `deepseek-account` 或留空自动发现 |
| 设置里没有「识图代理」页 | 该页只在 Host 服务 `dsh-vision-proxy` 设置命名空间时出现：确认条目处于启用状态；若插件行被禁用或 profile 未加载该行，页面不会注册 |
| 明明导出了 `VISION_API_KEY` 仍报 `skipped — no API key` | Windows 在 explorer.exe 里缓存环境变量，运行中的 dsh 读不到新值。在 **设置 → 识图代理** 里直接填 key，或写进插件配置 |
| 本机 Ollama 每张图都超时（20 秒） | 0.4.x 的匿名 20s 上限误伤本机端点。**0.5.0 已修复**：回环地址不再按匿名端点处理，并发送 `keep_alive` 让模型常驻 |
| 本机 Ollama 报上下文超限（图片 token > 4096） | Ollama 默认上下文太小。设 `OLLAMA_CONTEXT_LENGTH=32768` 后重启 Ollama |
| 安装时报 `Ignored build scripts: dsh-vision-proxy, sharp` | pnpm ≥ 10 默认拦截依赖构建脚本。在 profile 的 `pnpm-workspace.yaml` 加 `allowBuilds: {dsh-vision-proxy: true, sharp: true}`，然后重跑安装 |
| 发布当天安装报 `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION` | pnpm 11 默认 `minimumReleaseAge` 为 1 天（供应链策略）。在 profile 的 `pnpm-workspace.yaml` 加 `minimumReleaseAge: 0`，或给 `dsh plugin add` 加 `--config.minimum-release-age=0`，然后重跑 |
| 端点报 `all N vision model(s) failed … rate_limit` | 核对实际服务的速率限制、账户配额与错误详情；配置 key 不保证解除限制 |
| 同时装了 `@anionex/dsh-vision-toolkit` 时报 `needs no image-input variant` | 两个插件都提供图片输入能力，功能重叠。在本插件路由上关掉 toolkit 的变体：在 profile patch 里给 `vision-toolkit` 行加 `config: { imageInputVariants: { enabled: false } }`，或直接卸载其中一个 |
| npm 官方源下载慢 | 使用 `--registry=https://registry.npmmirror.com`（参数转发给 pnpm） |

## 隐私

需要转译时，插件把图片字节编码为 Base64 发给转译端点（使用其配置的 HTTP/HTTPS 地址）。标准安装先尝试官方 DeepSeek，然后是已配置的备用端点，最后才是探测到的 Ollama；**安装 Ollama 或看到本地探测成功并不证明图片没有发到远程服务**。原生直通开启且选中模型支持图片时，图片附件直接交给内层适配器，可能由远程模型接收。

若希望限制本插件的图片转译只走本地服务：

1. 在设置中明确选择并保存 `source: custom`，指定经核实的本地 `baseURL`（例如真正运行本地推理的 Ollama）及实际支持图片的模型。回环地址只影响插件的请求策略，服务可能代理或重定向到远程端点，需核实真实处理路径。
2. 保留完整配置，按配置章节使用 ID 定向覆盖，设 `fallbackModels: []` 和 `autoLocalOllama: false`，避免其它尝试。如果要求原图必须经转译而不是直接交给原生视觉模型，同时设 `nativeVisionPassThrough: false`。
3. 重启以应用需要重启的项并清理进程缓存，用非敏感图片核对实际转译及内层路由。之前发送过的数据不会因此收回。

即使图片转译在本地完成，**远程内层模型仍接收转译出的文字和对话内容**，其中可能包含图片的敏感信息；插件的转译缓存仅在进程内，宿主及服务商的附件、对话存储和数据保留规则需要单独核实。其他路由和工具也不受上述转译设置约束。如无法确认完整数据路径，请勿上传敏感图片。

## 实现原理（给插件开发者）

本插件只使用 dsh 0.2.x 的公共接口：

- `ctx.llm.registerAdapter([providerId], proxyAdapter)` —— 注册新路由；
- **惰性**解析被包装的适配器：`ctx.llm.registration(inner)` **会抛** `NO_ADAPTER`（不是返回 undefined），必须在真正调用时才解析并记忆化，否则 cordis 的激活顺序会让 `apply()` 失败；
- 代理 `listModels` / `resolveModel` 用**内层路由**取元数据，再把 `provider` 重新盖成调用方询问的路由——`dsh-llm` 校验 `model.provider === 请求路由`，否则整包 `INVALID_CATALOG`；
- `resolveModel` 把 `inputModalities` 覆盖为 `['text', 'image']` —— 满足附件预检与 `read_image` 门禁；
- 代理 `prepareCall` 绑定内层的 `prepareCall` 生成代，`stream` 转译图片块后 `yield*` 转发；图片字节经 `ctx.get('attachments').readImageRequest(ref, target, signal)`（0.2.x 公共投影 API）获取，旧后端回退 `readImage(ref)`；
- Config 里对设置页要暴露的字段加 `.volatile()`（`@deepseek-ai/schemastery`）：dsh 会把**活动且可唯一定位的条目**的 volatile 字段作为设置命名空间服务，并持久化到 profile 的 `cordis.patch.yml`，通过引用热更新到运行中的插件；
- 浏览器半 `lib/client.js` 由 `dsh.client` 声明被 `/plugins` 服务：注册 `settings.section` 得到设置导航项，用 `ctx.configForms.get('dsh-vision-proxy')` 读写该命名空间。

## 许可证

MIT
