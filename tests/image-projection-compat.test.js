import { test } from 'node:test';
import assert from 'node:assert/strict';
import { _test } from '../lib/index.js';

const { readImageBytes, transcribeImage } = _test;
const defaultByteBudget = 8 * 1024 * 1024;

test('attachment projection retains the legacy byte target for Harness 0.2', async () => {
    const image = { attachmentId: 'legacy', mediaType: 'image/png', width: 800, height: 600, bytes: 50_000 };
    const data = Buffer.from('legacy-projected');
    const attachments = {
        readImageRequest: async (ref, target) => {
            assert.equal(ref, image);
            const { width, height, maxBytes } = target;
            assert.deepEqual({ width, height, maxBytes }, { width: 800, height: 600, maxBytes: 50_000 });
            return { data, mediaType: 'image/png' };
        },
    };
    assert.deepEqual(await readImageBytes({ get: () => attachments }, image, 0), { data, mediaType: 'image/png' });
});

test('Harness 0.3 projection can transcribe an image above its preferred byte target', async (t) => {
    const image = { attachmentId: 'current', mediaType: 'image/png', width: 8, height: 8, bytes: 128 };
    const data = Buffer.alloc(160, 42);
    const signal = new AbortController().signal;
    const attachments = {
        readImageRequest: async (ref, target, receivedSignal) => {
            assert.equal(ref, image);
            assert.equal(receivedSignal, signal);
            const { width, height, maxImageBytes, imageTargetBytes } = target;
            assert.deepEqual({ width, height, maxImageBytes, imageTargetBytes }, {
                width: 4, height: 4, maxImageBytes: defaultByteBudget, imageTargetBytes: 128,
            });
            assert.ok(data.byteLength > imageTargetBytes && data.byteLength <= maxImageBytes);
            return { data, mediaType: 'image/webp' };
        },
        readImage: async () => assert.fail('must not bypass projection'),
    };
    const fetch = t.mock.method(globalThis, 'fetch', async (_url, options) => {
        const { messages } = JSON.parse(options.body);
        assert.equal(messages[0].content[0].image_url.url, `data:image/webp;base64,${data.toString('base64')}`);
        return { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: 'transcribed' } }] }) };
    });
    const config = {
        baseURL: 'https://vlm.invalid/v1', model: 'test', apiKey: 'test-key',
        maxTokens: 10, timeoutMs: 5000, maxImagePixels: 16,
    };
    const result = await transcribeImage({ get: () => attachments }, config, image, signal, new Map());
    assert.equal(result.text, 'transcribed');
    assert.equal(fetch.mock.callCount(), 1);
});

test('Harness 0.3 projection sets both byte fields when metadata is missing or over the default', async () => {
    for (const bytes of [undefined, Number.MAX_SAFE_INTEGER + 1, 2 * defaultByteBudget]) {
        const requested = Number.isSafeInteger(bytes) ? bytes : defaultByteBudget;
        const image = { attachmentId: 'metadata', mediaType: 'image/jpeg', bytes };
        const attachments = { readImageRequest: async (_ref, target) => {
            assert.equal(target.maxBytes, requested);
            assert.equal(target.maxImageBytes, requested);
            assert.equal(target.imageTargetBytes, requested);
            return { data: Buffer.from('projected') };
        } };
        await readImageBytes({ get: () => attachments }, image, 0);
    }
});

test('an enforced host byte limit does not fall back to raw storage bytes', async () => {
    const image = { attachmentId: 'too-large', mediaType: 'image/png' };
    const error = Object.assign(new Error('cannot fit image'), { code: 'IMAGE_REQUEST_TOO_LARGE' });
    const attachments = {
        readImageRequest: async () => { throw error; },
        readImage: async () => assert.fail('must not bypass the host byte limit'),
    };
    await assert.rejects(readImageBytes({ get: () => attachments }, image, 0), (err) => err === error);
});
