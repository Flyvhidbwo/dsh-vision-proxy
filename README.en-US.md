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
> Since dsh 0.2.x, DeepSeek's natively multimodal models (`deepseek-flash`, `deepseek-v4-flash-vision-exp`, …) accept images directly — **you do not need this plugin for those**. The plugin covers the other half: **text-only models still cannot see images** (e.g. `deepseek-v4-pro`). It transcribes images to text before handing the conversation to them. Typical uses: a text-only Pro/Flash brain with eyes, local Ollama, or a custom OpenAI-compatible VLM. **Native-vision pass-through is on by default**, so an image-capable inner model receives the attached image directly. See [Privacy](#privacy) for configuring local transcription.
>
> v0.5.0 fixes the root cause of the "silent failure on dsh 0.2.x" reported in issue #2: on 0.2.x `ctx.llm.registration()` **throws** `NO_ADAPTER` while the wrapped route is not registered yet (it does not return `undefined`), and 0.4.1 called it synchronously inside `apply()`, so the entry never activated and the route never existed. The adapter is now resolved lazily, with inner-route discovery (`deepseek-official` or `deepseek-account`).

## Why this exists

DeepSeek Harness natively gates image attachments on the selected model's declared `inputModalities`. A text-only model rejects attachments by design, and tool-based vision plugins (`view_image` on a file path) do not help with **GUI image attachments**.

This plugin closes that gap: it registers a new provider route (`deepseek-vision`) that wraps the real DeepSeek adapter, claims image input (so the attachment preflight admits images), and transcribes attached images to text when transcription is used before delegating to DeepSeek; native-vision pass-through is the exception. The conversation is still answered by DeepSeek; vision is an add-on.

```
user attaches image ──▶ deepseek-vision route ──▶ transcribe via VLM (OCR + layout + details)
                          │                        │
                          ▼                        ▼
                  DeepSeek answers ◀── text-only conversation (images replaced by [图片转译] text)
```

## Features

- **Two-mode settings page.** Settings → **Vision proxy**: the default "DeepSeek official vision" mode is zero-config (auto-uses `deepseek-flash` with your `DEEPSEEK_API_KEY` and `api.deepseek.com`) and shows nothing but the mode switch; switching to "Custom VLM endpoint" reveals the endpoint / model / timeout fields. Saving writes the profile's `cordis.patch.yml` and applies to the **next turn, live**; secret fields only show "stored" and are never sent back to the browser.
- **Native-vision pass-through.** With `nativeVisionPassThrough` enabled (the default), an image-capable inner model receives the image attachment **without transcription**. A remote inner model may receive the image directly. Turn this option off to force transcription.
- **Inner-route discovery.** If the configured `innerProvider` is not registered, the plugin falls back to `deepseek-official` → `deepseek-account` → any registered route. An API-key profile and a signed-in-account profile both work out of the box.
- **Timeout and retry policy.** Public anonymous endpoints have a 20 s timeout cap and fail immediately on HTTP 429; rate limits, timeouts or transport failures can trigger a 60 s endpoint cooldown. Loopback endpoints are exempt from the public-anonymous policy and use the configured timeout with optional `keep_alive`. The service itself may impose limits.
- **Multi-model, multi-provider.** Configure VLM endpoints that support OpenAI-compatible `/chat/completions` image input; verify actual model support and account access. Each `fallbackModels` entry may specify its own `baseURL`/`model`, so attempts may send images to different services.
- **Local Ollama discovery.** With `autoLocalOllama` enabled by default, Ollama is probed at `http://localhost:11434` on startup and, if detected, appended after the primary and configured `fallbackModels`. Detection alone does not mean images stay local.
- **Explicit transcription source.** The standard bundle selects `source: deepseek` and reuses `DEEPSEEK_API_KEY`. To use another VLM explicitly select `source: custom` and configure its endpoint, model and required credentials. Setting environment variables does not override an explicitly selected official mode.
- **Explicit failure behavior.** Attempts that require an unavailable key are skipped; if every attempt fails, `failureMode` controls whether a placeholder or an error is returned.
- **Thinking-model tolerance.** `qwen3-vl`, `deepseek-flash` and friends can spend the whole output budget on `reasoning` and return an empty `content`; the reasoning text is then used instead of discarding a completed transcription.
- **Transcription survives session aborts.** By default the session-level abort signal is *not* chained into the transcription request (`abortWithSession: false`): dsh cancels and re-issues work around large images, and the old behaviour killed inferences the GPU was already running. Opt back in from the settings page.
- **Fallback chain with classified errors.** `rate_limit` / `quota` / `auth` / `region` / `model_not_found` / `context_too_large` / `http` are classified with actionable hints; the placeholder reports **every** attempt, not just the first.
- **Content-hash cache.** Transcriptions are cached by the SHA-256 of the image bytes (in-process, capped at 200) — the same image is transcribed at most once per process.
- **Auto-downscale (optional).** On dsh 0.2.x the attachment service's `readImageRequest` projection does the resize natively (cached); older backends fall back to `readImage` plus optional `sharp` downscaling.
- **`read_image` compatible.** The native `read_image` tool also works on this route (its capability gate reads the same model info).

## Transcription endpoint & model examples

The standard bundle selects official mode; custom mode uses `baseURL` + `model` and `apiKey` if required by the endpoint. These are configuration examples, not guarantees of current model availability, prices, quotas or rate limits:

| Scenario | baseURL | model | Notes |
|---|---|---|---|
| **DeepSeek official vision** — default | `https://api.deepseek.com` | `deepseek-flash` | Reuses `DEEPSEEK_API_KEY`; no separate VLM key required |
| **DashScope (China)** | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen3.7-flash` / `qwen3-vl-flash` | Custom mode example; configure credentials as required |
| **Local Ollama** | `http://localhost:11434/v1` | verified vision-capable model ID | Custom primary or auto-detected last fallback; verify the actual local server and model, see [Privacy](#privacy) |
| **QwenCloud (intl.)** | `https://dashscope-intl.aliyuncs.com/compatible-mode/v1` | `qwen3-vl-plus` etc. | International variant |
| **Zhipu** | `https://open.bigmodel.cn/api/paas/v4` | `glm-4.6v-flash` | Custom mode example; configure credentials as required |
| **Other OpenAI-compatible endpoint** | your endpoint | your model | Must actually support `/chat/completions` image input |

> The plugin bundles no third-party anonymous public endpoint. Use `anonymous: true` only if the endpoint actually supports unauthenticated requests. It changes authentication/request policy, not fees, quota or rate limits.

### Pricing, quota and rate limits

Pricing, image metering, available quota and rate limits depend on the service, model and account. Check the actual provider's billing and usage information. Local inference still has hardware and power costs, and a remote inner model may separately bill conversation requests. Reusing an existing key, using anonymous access or using a local address does not guarantee zero cost or unrestricted quota.

**Credentials**: the official primary first resolves the Host's `DEEPSEEK_API_KEY` credential, then that environment variable. Custom attempts use a nonempty `apiKey`, otherwise `$VISION_API_KEY` (or `$DASHSCOPE_API_KEY` if unset). Public `anonymous: true` omits the Authorization header. Loopback attempts may proceed without a key but may still send a configured or environment key, and the service may require authentication. Attempts missing a required key are skipped.

## Quick start

```sh
# profile name as used by your host: the desktop app uses `desktop`, `dsh web` uses `web`
dsh plugin --profile desktop add dsh-vision-proxy
```

Once the plugin is installed and enabled (restart dsh if needed):

1. the model picker shows **DeepSeek + auto vision** (select it so a text-only brain receives images);
2. **Settings → Vision proxy** edits the configuration (applies on the next turn, no restart; secrets are never echoed back);
3. paste an image into any conversation.

> **Standard-install default**: when transcription is needed, the first attempt is official `deepseek-flash` (`DEEPSEEK_API_KEY`, `https://api.deepseek.com`), then configured fallbacks, then auto-detected Ollama if available. To use your own endpoint, explicitly select and save "Custom VLM endpoint" and the actual model. See [Privacy](#privacy) to restrict local transcription or disable native pass-through.

If installation reports `Ignored build scripts`, check the profile, package source, and pending scripts first. The plugin's `postinstall` only displays setup and privacy information; the optional `sharp` dependency has its own install script. Approve only scripts you have reviewed and trust. Do not enable script execution globally.

- **Web → Plugins**: review every listed script. Choose **Allow these scripts and retry** only if you trust the entire group.
- **CLI (pnpm 11)**: run `dsh plugin --profile <profile> ignored-builds` to see the approval keys for that profile, then use `dsh plugin --profile <profile> approve-builds <key>` for each key you reviewed (usually package names for npm registry dependencies). Re-run the original install. If it succeeds but the plugin is listed as installed and off, turn it on in **Plugins**. An exit code of 0 does not mean the plugin is enabled.

> **Slow npm registry?** `dsh plugin --profile desktop add dsh-vision-proxy --registry=https://registry.npmmirror.com` (arguments are forwarded to pnpm).

### Alternative installs (while npm publishing is temporarily unavailable)

- **From GitHub**: `dsh plugin --profile desktop add github:Flyvhidbwo/dsh-vision-proxy`; in the desktop app use **Plugins → Add plugin** and enter `github:Flyvhidbwo/dsh-vision-proxy` (installs the default branch with the latest fixes).
- **From a local tarball**: the Add-plugin field is **plain text** (there is no file picker). Paste the absolute `.tgz` path, e.g. `C:\Users\<you>\Downloads\dsh-vision-proxy-0.5.5.tgz`; the plugin manager classifies an absolute `.tgz` path as a `tarball` (verified on rc5: `inspect` returns `kind: tarball`).
- **From a local directory**: extract the `.tgz` into a directory and paste that absolute path instead (it is recorded as a `file:` link, so do not delete the directory afterwards).

**Source-specific approval keys in pnpm 11**: for a local `.tgz` or Git install, use the full key pnpm shows for that source, such as `dsh-vision-proxy@file:…`, not the bare name `dsh-vision-proxy`. Copy the path from the current profile's output and review `sharp` separately if it is listed. The local `.tgz` approval, retry, and activation flow was verified on Linux with Harness `0.4.0-alpha.2` and pnpm `11.25.0`; this flow has not been verified on Windows Desktop.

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
| `anonymous` | `false` | Omit the Authorization header for public anonymous endpoints (20 s cap); use only if the service actually supports unauthenticated access. Loopback is exempt from the public-anonymous policy, not guaranteed to stay local or be unlimited |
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
| `autoLocalOllama` | `true` | Probe `http://localhost:11434` at startup; if detected, append after the primary and configured fallbacks (**restart**) |
| `localOllamaModel` | `''` | Pin an Ollama model; empty picks the first vision-capable one |
| `fallbackModels` | `[]` | Ordered fallbacks `{model, baseURL?, apiKey?, anonymous?, timeoutMs?}` (**restart**) |

> **Windows and API keys**: `dsh --profile <name> --dump-config` prints the composed config, including a key written into `cordis.patch.yml`. Conversely, environment variables set after the process started (explorer.exe caches its environment) may never reach a running dsh. If you exported a key but still see `skipped — no API key`, **put the key into Settings → Vision proxy** (or the plugin config).

## Verify the install

```sh
dsh --profile desktop --dump-config | grep -A3 dsh-vision-proxy   # exactly one row (prints the config, key included)
```

1. Restart dsh → the model picker shows **DeepSeek + auto vision**.
2. Settings shows the **Vision proxy** page (means the volatile settings namespace is served).
3. Paste an image → DeepSeek answers after a `[图片转译]` block.
4. If the selected model already accepts images (`deepseek-flash`), images pass through with **no** transcription request.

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
| No "DeepSeek + auto vision" group in the picker | Check that the profile's `cordis.patch.yml` has exactly one `dsh-vision-proxy` row (`dsh --profile desktop --dump-config`). For a signed-in-account profile set `innerProvider: deepseek-account` or leave it to auto-discovery |
| No "Vision proxy" page in Settings | The page only registers while the host serves the `dsh-vision-proxy` settings namespace — confirm the row is enabled and the profile loads it |
| `skipped — no API key` even though `VISION_API_KEY` is exported | explorer.exe caches the environment. Put the key in Settings → Vision proxy (or the plugin config) |
| Local Ollama times out every image (20 s) | 0.4.x wrongly applied the anonymous cap to loopback. **Fixed in 0.5.0** (loopback is local, `keep_alive` is sent) |
| Local Ollama: `request (N tokens) exceeds the available context size (4096)` | Ollama's default context is too small. Set `OLLAMA_CONTEXT_LENGTH=32768` and restart Ollama |
| With `@anionex/dsh-vision-toolkit` installed: `needs no image-input variant` | Both plugins provide image input; the features overlap. Disable the toolkit's variant for this route (add `config: { imageInputVariants: { enabled: false } }` to its row in the profile patch) or uninstall one of them |
| Install warns `Ignored build scripts: dsh-vision-proxy, sharp` | pnpm ≥ 10 blocks build scripts; approve both in the profile's `pnpm-workspace.yaml` (`allowBuilds`) and re-run |
| `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION` right after a release | pnpm 11's `minimumReleaseAge` (1 day). Set `minimumReleaseAge: 0` in the profile's `pnpm-workspace.yaml` or pass `--config.minimum-release-age=0` |

## Privacy

When transcription is needed, the plugin sends Base64 image bytes to the transcription endpoint over its configured HTTP/HTTPS URL. A standard install tries official DeepSeek, then configured fallbacks, then detected Ollama. **Installing Ollama or detecting a local server does not prove that images were not sent to a remote service.** When native pass-through is enabled for an image-capable model, the image attachment goes directly to the inner adapter and may be received by a remote model.

To restrict this plugin's image transcription to a local service:

1. Explicitly select and save `source: custom` in Settings, using a verified local `baseURL` (for example an Ollama server actually performing inference on this machine) and an image-capable model. Loopback only changes the plugin's request policy: the service may proxy or redirect to a remote endpoint, so verify the real processing path.
2. Preserve the rest of the configuration and follow the configuration section's ID-targeted override to set `fallbackModels: []` and `autoLocalOllama: false`, avoiding other attempts. To require transcription rather than passing images directly to native-vision models, also set `nativeVisionPassThrough: false`.
3. Restart to apply restart-only settings and clear the process cache. Check the actual transcription and inner route using a non-sensitive test image. Data previously sent is not recalled by this change.

Even with local transcription, **a remote inner model still receives the transcribed text and conversation**, which can contain sensitive information from the image. The plugin's transcription cache is in-process; verify the Host's and providers' attachment/conversation storage and retention separately. Other routes and tools are not governed by these transcription settings. Do not submit sensitive images if the complete data path is unverified.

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
