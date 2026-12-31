#!/usr/bin/env node
/**
 * dsh-vision-proxy install-time privacy/setup notice and optional key prompt.
 *
 * The standard bundle selects official DeepSeek transcription, not an
 * anonymous endpoint. The prompt only explains how to configure a custom
 * VLM when the installer has a separate key; it does not change routing.
 * Non-TTY / CI installations skip the prompt. This script writes no config.
 */
import { createInterface } from 'node:readline';
import process from 'node:process';

function printNoKey() {
    console.log('');
    console.log('dsh-vision-proxy: 标准安装默认官方 deepseek-flash，需要可用的 DEEPSEEK_API_KEY；无需单独的 VLM 密钥。需要密钥但未配置的尝试会跳过，所有尝试都失败时按 failureMode 返回提示或错误。');
    console.log('dsh-vision-proxy: the standard install defaults to official deepseek-flash and needs a usable DEEPSEEK_API_KEY, not a separate VLM key. Attempts missing required credentials are skipped; failureMode controls the result if all attempts fail.');
}

function printHasKey() {
    console.log('');
    console.log('dsh-vision-proxy: 如需使用其他 VLM，在「设置 → 识图代理」中明确选择并保存自定义模式，配置端点、模型及所需密钥。自定义模式可读取 VISION_API_KEY / DASHSCOPE_API_KEY；环境变量不会覆盖已明确选择的官方模式。Windows 运行中的进程可能读不到新环境变量。');
    console.log('dsh-vision-proxy: to use another VLM, explicitly save custom mode in Settings → Vision proxy with the endpoint, model and required credentials. Custom mode can read VISION_API_KEY / DASHSCOPE_API_KEY; environment variables do not override an explicitly selected official mode. A running Windows process may not receive new environment values.');
}

async function main() {
    console.log('');
    console.log('dsh-vision-proxy: PRIVACY NOTICE / 隐私提示');
    console.log('默认转译先尝试官方 deepseek-flash，再尝试已配置的备用端点，最后尝试自动探测的 Ollama（如有）。远程转译端点可能接收图片；原生直通也可能将图片交给远程内层模型。');
    console.log('The default transcription tries official deepseek-flash, then configured fallbacks, then auto-detected Ollama if present. Remote transcription endpoints may receive images; native pass-through may also send images to a remote inner model.');
    console.log('如需限制本地转译：明确保存 source: custom 与已核实的本地端点/模型，设置 fallbackModels: []、autoLocalOllama: false；如要求原图经过转译，设置 nativeVisionPassThrough: false。修改需重启项后重启并核对真实路径。');
    console.log('For local-only transcription, explicitly save source: custom and a verified local endpoint/model, set fallbackModels: [] and autoLocalOllama: false; set nativeVisionPassThrough: false to force transcription. Restart for restart-only changes and verify the real route.');
    console.log('回环地址或 Ollama 探测成功并不证明图片留在本机：服务可能转发至远程。远程内层模型仍接收转译文本和对话。费用、配额与速率限制取决于实际服务。');
    console.log('A loopback URL or Ollama detection does not prove that images stay local: a service may forward remotely. A remote inner model still receives transcribed text and conversation. Fees, quotas and rate limits depend on the service.');
    if (!process.stdin.isTTY || process.env.CI !== undefined) {
        // Non-interactive (CI, scripts, package managers that don't attach a TTY):
        // skip the informational key prompt; this does not change routing.
        printNoKey();
        console.log('dsh-vision-proxy: 安装完成 —— 重启 dsh 后生效；之后在「设置 → 识图代理」里改配置（实时生效）/ install done — restart dsh; then configure it in Settings → Vision proxy (applies live).');
        return;
    }
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await new Promise((resolve) => {
        rl.question('你有单独的自定义 VLM API key 吗（不自动切换转译模式）？Do you have a separate custom VLM API key? (y/N) ', (a) => resolve(a.trim().toLowerCase()));
    });
    rl.close();
    if (answer === 'y' || answer === 'yes') {
        printHasKey();
    } else {
        printNoKey();
    }
    console.log('dsh-vision-proxy: 安装完成 —— 重启 dsh 后生效 / install done — restart dsh to activate.');
}

main().catch((error) => {
    console.error('dsh-vision-proxy: postinstall prompt failed:', error.message);
    process.exit(0); // never break the install
});
