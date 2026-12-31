import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const installer = fileURLToPath(new URL('../scripts/postinstall.js', import.meta.url));

for (const ci of [false, true]) {
    test(`postinstall notice: ${ci ? 'CI' : 'non-TTY'} run is factual and only informational`, () => {
        const cwd = mkdtempSync(join(tmpdir(), 'vision-postinstall-'));
        const dummyKey = 'fixture-only-not-a-real-key';
        try {
            const env = {
                PATH: process.env.PATH,
                ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {}),
                DEEPSEEK_API_KEY: dummyKey,
                VISION_API_KEY: dummyKey,
                DASHSCOPE_API_KEY: dummyKey,
                ...(ci ? { CI: '1' } : {}),
            };
            const r = spawnSync(process.execPath, [installer], {
                cwd, env, input: '', encoding: 'utf8', timeout: 5000,
            });
            assert.ifError(r.error);
            assert.equal(r.status, 0, r.stderr);
            assert.equal(r.stderr, '');
            assert.match(r.stdout, /先尝试官方 deepseek-flash，再尝试已配置的备用端点，最后尝试自动探测的 Ollama/);
            assert.match(r.stdout, /official deepseek-flash, then configured fallbacks, then auto-detected Ollama/);
            assert.match(r.stdout, /source: custom/);
            assert.ok(r.stdout.includes('fallbackModels: []'));
            assert.match(r.stdout, /autoLocalOllama: false/);
            assert.match(r.stdout, /nativeVisionPassThrough: false/);
            assert.match(r.stdout, /verified local endpoint\/model/);
            assert.match(r.stdout, /A loopback URL or Ollama detection does not prove that images stay local/);
            assert.match(r.stdout, /远程内层模型仍接收转译文本和对话/);
            assert.match(r.stdout, /A remote inner model still receives transcribed text and conversation/);
            assert.match(r.stdout, /Fees, quotas and rate limits depend on the service/);
            assert.match(r.stdout, /needs a usable DEEPSEEK_API_KEY/);
            assert.ok(!r.stdout.includes(dummyKey));
            assert.doesNotMatch(r.stdout, /images (?:never leave|stay on) (?:the|this|your) machine|图片不出本机|no rate limit|不限速|免费/);
            assert.doesNotMatch(r.stdout, /\(y\/N\)/);
            assert.deepEqual(readdirSync(cwd), [], 'postinstall writes no configuration');
        } finally {
            rmSync(cwd, { recursive: true, force: true });
        }
    });
}
