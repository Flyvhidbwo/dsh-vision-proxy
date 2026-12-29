# dsh-vision-proxy

[English](README.en-US.md) | [简体中文](README.md)

**Keep DeepSeek as the conversation brain — attach images anyway.** GUI image attachments are auto-transcribed for text-only DeepSeek models on [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness), with a settings page in the dsh Web/Desktop UI.

<p align="center">
  <a href="https://awesome-dsh-plugin.com"><img src="https://awesome-dsh-plugin.com/badge.svg" alt="awesome · DSH plugin" /></a>
  <a href="https://www.npmjs.com/package/dsh-vision-proxy"><img src="https://img.shields.io/npm/v/dsh-vision-proxy?style=flat-square" alt="npm version" /></a>
  <a href="https://github.com/Flyvhidbwo/dsh-vision-proxy/actions/workflows/ci.yml"><img src="https://github.com/Flyvhidbwo/dsh-vision-proxy/actions/workflows/ci.yml/badge.svg" alt="CI (Node 22/24)" /></a>
  <img src="https://img.shields.io/badge/tests-45%20passed-2EA44F?style=flat-square" alt="45 tests" />
  <img src="https://img.shields.io/badge/license-MIT-0B7285?style=flat-square" alt="MIT" />
  <img src="https://img.shields.io/badge/node-%3E%3D22.19-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node >=22.19" />
  <a href="https://github.com/Flyvhidbwo/dsh-vision-proxy"><img src="https://img.shields.io/github/stars/Flyvhidbwo/dsh-vision-proxy?style=flat-square" alt="GitHub stars" /></a>
</p>

> ⚠️ **Compatibility & positioning (v0.5.5)**: requires **dsh `>=0.2.0-rc.1`**, with prior compatibility verification on dsh 0.2.1-rc.5. Pro image transcription, Flash native pass-through and attachment byte limits were verified against the published runtime components of dsh 0.3.0-rc.5 and 0.4.0-alpha.1 with mocked endpoints. The settings-page remount fix was verified with the actual client components of all three versions. Full Windows desktop end-to-end testing of the newer versions is not yet verified. **Settings → Vision proxy** offers the two-mode configuration (zero-config official `deepseek-flash`, or a custom VLM endpoint) and applies live without a restart.
>
> Since dsh 0.2.x, DeepSeek's natively multimodal models (`deepseek-flash`, `deepseek-v4-flash-vision-exp`, …) accept images directly — **you do not need this plugin for those**. The plugin covers the other half: **text-only models still cannot see images** (e.g. `deepseek-v4-pro`). It transcribes images to text before handing the conversation to them. Typical uses: a text-only Pro/Flash brain with eyes, local Ollama (images never leave the machine, free), any OpenAI-compatible VLM. **When the selected model already accepts images, images are passed through untranslated.**
>
> v0.5.0 fixes the root cause of the "silent failure on dsh 0.2.x" reported in issue #2: on 0.2.x `ctx.llm.registration()` **throws** `NO_ADAPTER` while the wrapped route is not registered yet (it does not return `undefined`), and 0.4.1 called it synchronously inside `apply()`, so the entry never activated and the route never existed. The adapter is now resolved lazily, with inner-route discovery (`deepseek-official` or `deepseek-account`).

## Why this exists

DeepSeek Harness natively gates image attachments on the selected model's declared `inputModalities`. A text-only model rejects attachments by design, and tool-based vision plugins (`view_image` on a file path) do not help with **GUI image attachments**.

This plugin closes that gap: it registers a new provider route (`deepseek-vision`) that wraps the real DeepSeek adapter, claims image input (so the attachment preflight admits images), and **transcribes every attached image to text in the request stream** before delegating to DeepSeek. The conversation is still answered by DeepSeek; vision is an add-on.

```
user attaches image ──▶ deepseek-vision route ──▶ transcribe via VLM (OCR + layout + details)
                          │                        │
                          ▼                        ▼
                  DeepSeek answers ◀── text-only conversation (images replaced by [图片转译] text)
```

## Features

- **Two-mode settings page.** Settings → **Vision proxy**: the default "DeepSeek official vision" mode is zero-config (auto-uses `deepseek-flash` with your `DEEPSEEK_API_KEY` and `api.deepseek.com`) and shows nothing but the mode switch; switching to "Custom VLM endpoint" reveals the endpoint / model / timeout fields. Saving writes the profile's `cordis.patch.yml` and applies to the **next turn, live**; secret fields only show "stored" and are never sent back to the browser.
- **Native-vision pass-through.** When the selected model declares image input (`deepseek-flash`, `deepseek-v4-flash-vision-exp`, …), images go straight through — no wasted VLM call and no loss of native quality.
- **Inner-route discovery.** If the configured `innerProvider` is not registered, the plugin falls back to `deepseek-official` → `deepseek-account` → any registered route. An API-key profile and a signed-in-account profile both work out of the box.
- **No hangs, ever.** *Public anonymous* endpoints are hard-capped at 20 s and HTTP 429 fails immediately (no useless `Retry-After` sleep); endpoints that just failed are cooled down for 60 s. **Loopback endpoints are exempt from that policy**: a cold Ollama load is legitimately slow, so the configured timeout applies and `keep_alive` keeps the model resident.
- **Multi-model, multi-provider.** Any OpenAI-compatible VLM endpoint works — DashScope/Qwen, QwenCloud (international), Zhipu, OpenRouter, local Ollama, or your own. Each `fallbackModels` entry can carry its **own** `baseURL`/`model`, so one install can chain providers.
- **Zero-config local path.** With `autoLocalOllama` (default on), a running Ollama at `http://localhost:11434` is detected at startup and appended to the fallback chain — images never leave your machine.
- **Thinking-model tolerance.** `qwen3-vl`, `deepseek-flash` and friends can spend the whole output budget on `reasoning` and return an empty `content`; the reasoning text is then used instead of discarding a completed transcription.
- **Transcription survives session aborts.** By default the session-level abort signal is *not* chained into the transcription request (`abortWithSession: false`): dsh cancels and re-issues work around large images, and the old behaviour killed inferences the GPU was already running. Opt back in from the settings page.
- **Fallback chain with classified errors.** `rate_limit` / `quota` / `auth` / `region` / `model_not_found` / `context_too_large` / `http` are classified with actionable hints; the placeholder reports **every** attempt, not just the first.
- **Content-hash cache.** Transcriptions are cached by the SHA-256 of the image bytes (in-process, capped at 200) — the same image is transcribed at most once per process.
- **Auto-downscale (optional).** On dsh 0.2.x the attachment service's `readImageRequest` projection does the resize natively (cached); older backends fall back to `readImage` plus optional `sharp` downscaling.
- **`read_image` compatible.** The native `read_image` tool also works on this route (its capability gate reads the same model info).

## Supported models & providers

One config (`baseURL` + `model`, optionally `apiKey`) covers every backend:

| Scenario | baseURL | model | Notes |
|---|---|---|---|
| **DeepSeek official vision** — default | `https://api.deepseek.com` | `deepseek-v4-flash-vision-exp` | Reuses `DEEPSEEK_API_KEY`, no extra key; best official vision quality |
| **DashScope (China)** | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen3.7-flash` / `qwen3-vl-flash` | Cheap, fast, no rate limit. Keys: `sk-ws-…` (Qwen platform) or `sk-…` (Bailian console) |
| **Local Ollama (auto-detected)** | `http://localhost:11434/v1` | first vision-capable model | Zero config when installed; images never leave the machine; `keep_alive` is sent |
| **QwenCloud (intl.)** | `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` | `qwen3-vl-plus` etc. | International variant |
| **Zhipu (free tier)** | `https://open.bigmodel.cn/api/paas/v4` | `glm-4.6v-flash` | Free tier, still needs a (free) Zhipu API key |
| **Anything OpenAI-compatible** | your endpoint | your model | OpenRouter, Ark, vLLM, gateways — the plugin only speaks `/chat/completions` |

> ⚠️ **Anonymous third-party free tiers are NOT bundled as a default fallback.** In field testing they were strictly rate-limited and occasionally hung; as a default they just reproduce a broken experience. If you still want one, add it via `fallbackModels` with `anonymous: true` (the 20 s cap still applies).

### Pricing (CNY, Alibaba Model Studio mainland + DeepSeek official, Aug 2026 reference)

| Model | Input | Output | One 1080p screenshot (≈2000 tokens) |
|---|---|---|---|
| qwen3-vl-flash | ¥0.15 / M tokens | ¥1.5 / M tokens | ≈ ¥0.0005 |
| qwen3.7-flash | ¥0.2 / M tokens | ¥0.8 / M tokens | ≈ ¥0.001 |
| **deepseek-v4-flash-vision-exp** (official, default) | ¥3 / M (peak) · ¥1.5 (off-peak) | ¥9 / M (peak) · ¥4.5 (off-peak) | ≈ ¥0.01 / ¥0.005 |
| Local Ollama | free | free | ¥0 (images never leave the machine) |

> Images are billed by resolution-derived tokens, not per image. A 1080p screenshot is ≈ 2000 tokens, i.e. well under one fen per image; heavy use (100 images a day) costs a few yuan a month. Local Ollama is free.

**Key resolution order**: config `apiKey` → `$VISION_API_KEY` → `$DASHSCOPE_API_KEY`. Anonymous and loopback endpoints need none; keyless non-anonymous entries are skipped.

## Quick start

```sh
# profile name as used by your host: the desktop app uses `desktop`, `dsh web` uses `web`
dsh plugin --profile desktop add dsh-vision-proxy
```

Once the plugin is installed and enabled (restart dsh if needed):

1. the model picker shows **DeepSeek + auto vision** (select it so a text-only brain receives images);
2. **Settings → Vision proxy** edits the configuration (applies on the next turn, no restart; secrets are never echoed back);
3. paste an image into any conversation.

> **Default strategy (zero config)**: official `deepseek-flash` transcription that reuses your `DEEPSEEK_API_KEY` and `https://api.deepseek.com` — the settings page shows only this mode by default, nothing to fill in. Switch to "Custom VLM endpoint" on that page (DashScope / Zhipu / OpenRouter / local Ollama) to reveal the full configuration. A local Ollama is appended automatically as a safety net; **models that already accept images are passed through untranslated**.

If installation reports `Ignored build scripts`, check the profile, package source, and pending scripts first. The plugin's `postinstall` only displays setup and privacy information; the optional `sharp` dependency has its own install script. Approve only scripts you have reviewed and trust. Do not enable script execution globally.

- **Web → Plugins**: review every listed script. Choose **Allow these scripts and retry** only if you trust the entire group.
- **CLI (pnpm 11)**: run `dsh plugin --profile <profile> ignored-builds` to see the approval keys for that profile, then use `dsh plugin --profile <profile> approve-builds <key>` for each full key you reviewed (usually package names for npm registry dependencies; see below for local `.tgz` and Git sources). Re-run the original install. If it succeeds but the plugin is listed as installed and off, turn it on in **Plugins**. An exit code of 0 does not mean the plugin is enabled or loaded.

**New-release age restrictions**: pnpm's `minimumReleaseAge` is a supply-chain security policy. It may reject a freshly released version or resolve an older version. Check the actual installed version, not just the version preview before installation. If the intended version has not yet met the effective release-age restriction, wait for the required age, then retry the intended version through the normal install or update flow. Do not disable or bypass the policy.

> **Slow npm registry?** `dsh plugin --profile desktop add dsh-vision-proxy --registry=https://registry.npmmirror.com` (arguments are forwarded to pnpm).

### Alternative installs (while npm publishing is temporarily unavailable)

- **From GitHub**: `dsh plugin --profile desktop add github:Flyvhidbwo/dsh-vision-proxy`; in the desktop app use **Plugins → Add plugin** and enter `github:Flyvhidbwo/dsh-vision-proxy` (installs the default branch with the latest fixes).
- **From a local tarball**: the Add-plugin field is **plain text** (there is no file picker). Paste the absolute `.tgz` path, e.g. `C:\Users\<you>\Downloads\dsh-vision-proxy-0.5.5.tgz`; the plugin manager classifies an absolute `.tgz` path as a `tarball` (verified on rc5: `inspect` returns `kind: tarball`).
- **From a local directory**: extract the `.tgz` into a directory and paste that absolute path instead (it is recorded as a `file:` link, so do not delete the directory afterwards).

**Source-specific approval keys in pnpm 11**: for a local `.tgz` or Git install, use the full key pnpm shows for that source, such as `dsh-vision-proxy@file:…`, not the bare name `dsh-vision-proxy`. Copy the path from the current profile's output and review `sharp` separately if it is listed. The local `.tgz` approval, retry, and activation flow was verified on Linux with Harness `0.4.0-alpha.2`, `0.4.0-rc.2`, and pnpm `11.25.0`; this flow has not been verified on Windows Desktop.

## Live demo: a real GUI image turn

A real conversation on the `deepseek-vision` route: the user pasted a sticker and asked **"what do you see"**; the VLM transcribed it and DeepSeek answered from the text in a single step (~7.6 s).

<p align="center">
  <img src="assets/demo-selector.png" width="49%" alt="Model picker: the DeepSeek + auto vision route selected" />
  <img src="assets/demo-reply.png" width="49%" alt="DeepSeek answering from the transcription" />
</p>

## Configuration

**Preferred: the settings page.** Settings → **Vision proxy** edits 15 live fields; saving writes the profile's `cordis.patch.yml` and applies to the next turn. Secret fields show only "stored".

**The four restart-only knobs** (`providerId`, `innerProvider`, `autoLocalOllama`, `fallbackModels`) live in the profile patch as an **id-targeted override**, never an `insert`:

```yaml
# $DSH_HOME/profiles/desktop/cordis.patch.yml — user-layer override
- id: dsh-vision-proxy
  name: 'dsh-vision-proxy'
  config:
    providerId: deepseek-vision
    innerProvider: deepseek-official
    autoLocalOllama: true
    fallbackModels: []
```

> ⚠️ **Do not write `- insert: [{id: dsh-vision-proxy, …}]`.** In dsh's patch semantics `insert` appends entries — the bundle's row and yours would both be instantiated and the `deepseek-vision` adapter would be registered twice. A top-level `- id:` entry targets the existing row and replaces its whole `config`; omitted keys fall back to the plugin's zod defaults. The settings page saves in exactly that form.

| Key | Default | Meaning |
|---|---|---|
| `providerId` | `deepseek-vision` | Route id shown in the model picker (**restart**) |
| `innerProvider` | `deepseek-official` | Wrapped route; falls back to `deepseek-account` → any registered route (**restart**) |
| `baseURL` | DashScope compatible mode | OpenAI-compatible VLM endpoint (any vendor, including Ollama) |
| `apiKey` | `''` | VLM key; falls back to `$VISION_API_KEY`, then `$DASHSCOPE_API_KEY`. Never echoed to the browser |
| `anonymous` | `false` | Skip the Authorization header (public registration-free endpoints; 20 s cap applies). Loopback is always treated as local |
| `model` | `qwen3.7-flash` | Vision model id (`qwen3-vl-flash`, `glm-4.6v-flash`, `qwen3-vl:8b`, …) |
| `maxTokens` | `8192` | VLM output cap (thinking models need room for reasoning) |
| `timeoutMs` | `120000` | Request timeout (public anonymous endpoints are capped at 20 s; loopback keeps this value) |
| `maxImagePixels` | `4000000` | Downscale images above this many pixels before transcription (0 disables) |
| `keepAlive` | `30m` | `keep_alive` sent to loopback servers (Ollama residency; empty disables the field) |
| `marker` | `[图片转译]` | Prefix on every transcription |
| `failureMode` | `placeholder` | On total failure: `placeholder` inserts `[图片转译失败: …]` and continues; `error` fails the turn |
| `abortWithSession` | `false` | Abort a running transcription when the conversation is cancelled (off keeps finished inferences) |
| `source` | `deepseek` | Transcription source: `deepseek` (default: official `deepseek-flash` with your `DEEPSEEK_API_KEY` and `api.deepseek.com`, zero config) or `custom` (your endpoint / Ollama). Unset infers the mode so older configs keep working |
| `deepseekVisionModel` | `deepseek-flash` | Official model used when `source` is `deepseek` |
| `deepseekThinking` | `disabled` | Thinking policy for the official call: `disabled` answers directly (faster, fewer tokens); `adaptive` / `enabled` think first |
| `deepseekVision` | — | Deprecated, kept for older configs: `false` is treated as `source: custom` |
| `nativeVisionPassThrough` | `true` | Models that already accept images are passed straight through |
| `autoLocalOllama` | `true` | Probe `http://localhost:11434` at startup (**restart**) |
| `localOllamaModel` | `''` | Pin an Ollama model; empty picks the first vision-capable one |
| `fallbackModels` | `[]` | Ordered fallbacks `{model, baseURL?, apiKey?, anonymous?, timeoutMs?}` (**restart**) |

> **Windows and API keys**: `--dump-config` may print the full configuration with plaintext keys. Do not use it for shared troubleshooting or paste its output into an issue. Environment variables set after the process started (explorer.exe caches its environment) may never reach a running dsh. If you exported a key but still see `skipped — no API key`, **put the key into Settings → Vision proxy** (or the plugin config).

## Verify the install

1. In **Plugins** for the profile you actually use, check that `dsh-vision-proxy` is installed at the intended version and enabled. A successful install or enable action does not prove that the plugin loaded.
2. Restart dsh if needed. Verify that the model picker shows **DeepSeek + auto vision** and Settings shows the **Vision proxy** page (the volatile settings namespace is served).
3. Select a text-only model on that route and use a non-sensitive test image to check transcription and the answer.
4. If the selected model already accepts images (`deepseek-flash`) and `nativeVisionPassThrough` is enabled, images pass through with **no** transcription request.

When reporting an issue, include the Harness version, actual installed plugin version, profile, enabled state, and redacted error codes or relevant log excerpts. Do not share full configs, API keys, authorization headers, or URLs containing credentials.

## Behavior notes

- Only messages containing image blocks are processed; text-only turns go straight to DeepSeek.
- Public anonymous endpoints: 20 s cap, immediate 429 failure, 60 s cooldown after a failure. Loopback endpoints are exempt.
- Transport failures (`fetch failed`, connection refused, …) also cool the endpoint down for 60 s.
- **A session can never be poisoned** (`failureMode: placeholder`): a failed image becomes `[图片转译失败: 原因]` text listing every attempt; the failure is remembered by content hash for 60 s.
- Thinking models: an empty `content` with `reasoning` / `reasoning_content` uses the reasoning text instead of discarding the inference.
- **34 unit tests** (including `scripts/verify-runtime-contract.mjs`, which mounts the proxy into a real `dsh-llm` runtime), run by GitHub Actions on Node 22/24.
- Transcription quality: dense UI screenshots may lose small text — that is the VLM's limit, not a plugin bug. Prefer a stronger model (`qwen3-vl-plus`) or a larger `maxTokens` for OCR-heavy work.

## Troubleshooting

| Symptom | Cause & fix |
|---|---|
| On dsh 0.2.x: `1 entry did not activate`, no route in the model picker (0.4.1) | 0.2.x `registration()` throws `NO_ADAPTER`; 0.4.1 called it inside `apply()`. **Upgrade to 0.5.0** |
| No "DeepSeek + auto vision" group in the picker | Follow [Verify the install](#verify-the-install) to check the actual profile, installed version and enabled state; rule out duplicate `dsh-vision-proxy` entries in the effective configuration. The bundle inserts its own row, so do not add another one. For a signed-in-account profile rely on inner-route auto-discovery, or set `innerProvider: deepseek-account` when that is the intended route |
| No "Vision proxy" page in Settings | The page only registers while the host serves the `dsh-vision-proxy` settings namespace — confirm the row is enabled and the profile loads it |
| `skipped — no API key` even though `VISION_API_KEY` is exported | explorer.exe caches the environment. Put the key in Settings → Vision proxy (or the plugin config) |
| Local Ollama times out every image (20 s) | 0.4.x wrongly applied the anonymous cap to loopback. **Fixed in 0.5.0** (loopback is local, `keep_alive` is sent) |
| Local Ollama: `request (N tokens) exceeds the available context size (4096)` | Ollama's default context is too small. Set `OLLAMA_CONTEXT_LENGTH=32768` and restart Ollama |
| With `@anionex/dsh-vision-toolkit` installed: `needs no image-input variant` | Both plugins provide image input; the features overlap. Disable the toolkit's variant for this route (add `config: { imageInputVariants: { enabled: false } }` to its row in the profile patch) or uninstall one of them |
| Install reports `Ignored build scripts` / `ERR_PNPM_IGNORED_BUILDS` | Follow the [Quick start](#quick-start) to review and approve the full source-specific keys reported for the current profile, then retry. Do not use a fixed bare-package-name allowlist |
| `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION` after a release, or an older version resolves | Follow the [Quick start](#quick-start) to check the actual installed version and effective release-age restriction. Wait until the intended version meets the policy and retry normally; keep supply-chain safeguards enabled |

## Privacy

Transcription sends image bytes (base64 over HTTPS) to the configured VLM endpoint — **image data leaves your machine** unless `baseURL` points at a local service (e.g. Ollama). Nothing is persisted beyond the harness's own attachment store. For sensitive images use your own endpoint or a local model — or do not install the plugin.

## How it works (for plugin developers)

The plugin uses only public dsh 0.2.x interfaces:

- `ctx.llm.registerAdapter([providerId], proxyAdapter)` registers the new route;
- the wrapped adapter is resolved **lazily**: `ctx.llm.registration(inner)` **throws** `NO_ADAPTER` (it does not return `undefined`), so resolving it inside `apply()` breaks with cordis activation order;
- the proxy's `listModels` / `resolveModel` query the **inner route** for metadata and re-stamp `provider` with the route the caller asked about — `dsh-llm` validates `model.provider === requested route` and otherwise rejects the whole catalog with `INVALID_CATALOG`;
- `resolveModel` overrides `inputModalities` with `['text', 'image']` so the attachment preflight and the `read_image` gate admit images;
- `prepareCall` binds the inner `prepareCall` generation and `stream` transcribes image blocks before `yield*`-ing the inner stream; image bytes come from `ctx.get('attachments').readImageRequest(ref, target, signal)` (0.2.x public projection API), with a `readImage(ref)` fallback;
- Config fields exposed to the settings page are declared `.volatile()` (`@deepseek-ai/schemastery`): dsh serves the volatile fields of the active, uniquely-locatable entry as a settings namespace, persists writes into the profile's `cordis.patch.yml`, and pushes them to the running plugin through references;
- the browser half `lib/client.js` is declared through `dsh.client`, served under `/plugins`, registers a `settings.section` navigation entry, and reads/writes the namespace through `ctx.configForms.get('dsh-vision-proxy')`.

## License

MIT
