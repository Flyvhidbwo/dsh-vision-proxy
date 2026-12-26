// Browser-half tests: the settings page bundle must follow the dsh client
// module format, register a Settings section through the documented slots /
// configForms contract, and render mode-scoped controls (DeepSeek official vs
// custom endpoint). Runs without a browser by evaluating the bundle in a vm
// sandbox with a recording JSX stub and stub cordis services.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as plugin from '../lib/index.js';

const source = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8');

/** Evaluate the bundle and return { id, module }. */
function loadBundle(reactOverrides = {}) {
    let captured;
    const sandbox = {
        window: {
            __ModuleLoader__: {
                load: (registration) => { captured = registration; },
            },
        },
        document: undefined,
        Symbol,
        Object,
    };
    runInNewContext(source, sandbox, { filename: 'client.js' });
    assert.ok(captured !== undefined, 'the bundle registers a module factory');

    const requireStub = (id) => {
        if (id === 'react') {
            return {
                useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
                useEffect: () => {},
                useRef: (value) => ({ current: value }),
                useId: () => 'id',
                useSyncExternalStore: () => undefined,
                createElement: () => null,
                ...reactOverrides,
            };
        }
        if (id === 'react/jsx-runtime') {
            // Recording stubs: enough to inspect the rendered tree without React.
            return {
                jsx: (type, props) => ({ type, props: props ?? {} }),
                jsxs: (type, props) => ({ type, props: props ?? {} }),
            };
        }
        throw new Error(`unexpected require(${id}) in the browser half`);
    };

    const module = captured.factory(requireStub);
    return { id: captured.id, module };
}

/** Flatten text nodes (and placeholders) out of a recorded element tree. */
function flattenText(node, out = []) {
    if (node === null || node === undefined || node === false) return out;
    if (typeof node === 'string' || typeof node === 'number') {
        out.push(String(node));
        return out;
    }
    if (Array.isArray(node)) {
        for (const item of node) flattenText(item, out);
        return out;
    }
    if (typeof node === 'object' && node.props !== undefined) {
        if (typeof node.props.placeholder === 'string') out.push(node.props.placeholder);
        if (typeof node.props.children === 'string') out.push(node.props.children);
        else flattenText(node.props.children, out);
    }
    return out;
}

/** Minimal cordis-like context recording what the plugin registers. */
function makeClientCtx({ served = true, snapshot = { status: 'ready', value: {}, user: {}, revision: 1, writable: true } } = {}) {
    const state = { sections: [], slots: [], dictionaries: [], disposed: 0 };
    const form = {
        getSnapshot: () => snapshot,
        subscribe: () => () => {},
        mutate: async () => true,
        unset: async () => true,
        set: async () => true,
        dispose: async () => { state.disposed += 1; },
    };
    const ctx = {
        effect: (callback, _label) => {
            const disposer = callback();
            return typeof disposer === 'function' ? disposer : () => {};
        },
        locale: {
            register: (namespace, dictionaries) => {
                state.dictionaries.push({ namespace, dictionaries });
                return () => {};
            },
            bind: (namespace) => (key, params) => key,
        },
        slots: {
            inject: (slotName, callback) => {
                state.slots.push(slotName);
                const disposer = callback();
                return typeof disposer === 'function' ? disposer : () => {};
            },
            register: (options, component) => {
                state.sections.push({ options, component });
                return () => {};
            },
        },
        configForms: {
            get: (entryId) => {
                state.formEntryId = entryId;
                return form;
            },
            whileServed: (namespaces, callback) => {
                state.watched = namespaces;
                if (!served) return () => {};
                const disposer = callback(new Set(namespaces));
                return typeof disposer === 'function' ? disposer : () => {};
            },
        },
    };
    return { ctx, state, form };
}

/** Render the registered section; keep state stable across simulated clicks. */
function renderSection({ value = {}, user = {}, revision = 1, writable = true } = {}) {
    const states = [];
    let cursor = 0;
    const { module } = loadBundle({
        useState(initial) {
            const index = cursor++;
            if (index === states.length) states.push(typeof initial === 'function' ? initial() : initial);
            return [states[index], (next) => {
                states[index] = typeof next === 'function' ? next(states[index]) : next;
            }];
        },
    });
    const snapshot = { status: 'ready', value, user, revision, writable };
    const { ctx, state, form } = makeClientCtx({ snapshot });
    const mutations = [];
    form.mutate = async (ops) => {
        mutations.push(JSON.parse(JSON.stringify(ops)));
        return true;
    };
    module.apply(ctx);
    const { options, component } = state.sections[0];
    const injected = options.inject();
    const render = () => {
        cursor = 0;
        return component({ t: (key) => key, form: injected.form, useForm: () => snapshot });
    };
    const tree = render();
    return { text: flattenText(tree).join(' '), tree, options, mutations, render };
}

function findNode(node, predicate) {
    if (Array.isArray(node)) {
        for (const child of node) {
            const match = findNode(child, predicate);
            if (match !== undefined) return match;
        }
    } else if (node?.props !== undefined) {
        if (predicate(node)) return node;
        return findNode(node.props.children, predicate);
    }
}

function modeCard(view, label) {
    const button = findNode(view.render(), (node) => node.props.className === 'mode' && flattenText(node).includes(label));
    assert.ok(button, `missing mode card ${label}`);
    return button.props;
}

function saveButton(view) {
    const button = findNode(view.render(), (node) => node.props.className === 'btn');
    assert.ok(button, 'missing Save button');
    return button.props;
}

function editTimeout(view, value) {
    const field = findNode(view.render(), (node) => node.props.className === 'field' && flattenText(node).includes('field.timeoutMs'));
    assert.ok(field, 'missing timeout field');
    findNode(field, (node) => node.type === 'input').props.onChange({ target: { value } });
}

test('client bundle: registers the module under the package name and exports apply/inject', () => {
    const { id, module } = loadBundle();
    assert.equal(id, 'dsh-vision-proxy', 'module id must equal the package name');
    assert.equal(typeof module.apply, 'function');
    assert.deepEqual([...module.inject].sort(), ['configForms', 'locale', 'slots']);
});

test('client bundle: registers a Settings section bound to the plugin entry config', () => {
    const { module } = loadBundle();
    const { ctx, state } = makeClientCtx();
    module.apply(ctx);

    assert.equal(state.dictionaries.length, 1);
    assert.equal(state.dictionaries[0].namespace, 'settings.visionProxy');
    assert.ok(state.dictionaries[0].dictionaries.zh.nav.includes('识图代理'));
    assert.ok(state.dictionaries[0].dictionaries.en.nav.includes('Vision proxy'));

    assert.deepEqual([...state.watched], ['dsh-vision-proxy'], 'page follows the plugin entry namespace');
    assert.equal(state.formEntryId, 'dsh-vision-proxy');
    assert.ok(state.slots.includes('settings.section'));

    assert.equal(state.sections.length, 1);
    const { options, component } = state.sections[0];
    assert.equal(options.name, 'settings.section');
    assert.equal(options.id, 'vision-proxy');
    assert.equal(options.order, 20);
    assert.equal(options.locale, 'settings.visionProxy');
    assert.equal(typeof options.label, 'function');
    assert.equal(typeof component, 'function');

    const injected = options.inject();
    assert.ok(injected.form, 'the page receives the shared config form');
    assert.equal(typeof injected.useForm, 'function', 'the page receives a store hook for the form');
});

test('client bundle: no page is registered when the host does not serve the namespace', () => {
    const { module } = loadBundle();
    const { ctx, state } = makeClientCtx({ served: false });
    module.apply(ctx);
    assert.equal(state.sections.length, 0);
    assert.equal(state.dictionaries.length, 1, 'dictionaries are always registered');
});

test('client bundle: namespace removal unregisters the page without disposing its shared form', async () => {
    const { module } = loadBundle();
    const { ctx, state, form } = makeClientCtx();
    let setServed;
    let unregistered = 0;
    ctx.configForms.whileServed = (namespaces, register) => {
        let unregister;
        setServed = (served) => {
            if (served && unregister === undefined) unregister = register(new Set(namespaces));
            else if (!served && unregister !== undefined) {
                unregister();
                unregister = undefined;
            }
        };
        return () => setServed(false);
    };
    const registerPage = ctx.slots.register;
    ctx.slots.register = (options, component) => {
        registerPage(options, component);
        return () => { unregistered += 1; };
    };
    // A disposed shared form rejects writes; get() serves the same form on remount.
    form.mutate = async () => state.disposed === 0;
    module.apply(ctx);

    setServed(true);
    assert.equal(state.sections[0].options.inject().form, form);
    setServed(false);
    assert.equal(unregistered, 1, 'the Settings page is unregistered');
    setServed(true);
    assert.equal(state.sections.length, 2, 'the Settings page registers again');
    const restored = state.sections[1].options.inject().form;
    assert.equal(restored, form, 'the host still owns the same cached form');
    assert.equal(await restored.mutate([{ op: 'set', path: ['timeoutMs'], value: 70000 }]), true);
    assert.equal(state.disposed, 0, 'only the shared form provider may dispose it');
});

test('client bundle: every edited field is a volatile field of the Host schema', () => {
    const { module } = loadBundle();
    const schema = plugin.Config({});
    // Spread into a host-realm array: the bundle runs in its own vm realm.
    const fields = [...module._fields];
    const keys = fields.map((field) => field.key).sort();
    assert.deepEqual(keys, [
        'abortWithSession', 'anonymous', 'apiKey', 'baseURL', 'deepseekVisionModel', 'failureMode',
        'keepAlive', 'localOllamaModel', 'marker', 'maxImagePixels', 'maxTokens', 'model',
        'nativeVisionPassThrough', 'source', 'timeoutMs',
    ]);
    for (const field of fields) {
        const hostValue = schema[field.key];
        assert.ok(hostValue === undefined || typeof hostValue?.get === 'function', `${field.key} must be a Host volatile field`);
    }
    // Restart-only knobs are not offered as live settings.
    assert.ok(!keys.includes('providerId'));
    assert.ok(!keys.includes('fallbackModels'));
    assert.ok(!keys.includes('autoLocalOllama'));
});

test('client bundle: default (deepseek) mode shows only the mode switch, no endpoint fields', () => {
    const { text } = renderSection({ value: {} });
    assert.ok(text.includes('modeTitle'), 'mode selector title present');
    assert.ok(text.includes('modeDeepseek'), 'official DeepSeek mode card present');
    assert.ok(text.includes('modeCustom'), 'custom mode card present');
    assert.ok(text.includes('modeInferred'), 'the apparent mode is disclosed as a preview');
    assert.ok(!text.includes('deepseekActive'), 'no official route is claimed without an explicit source');
    assert.ok(!text.includes('field.baseURL'), 'custom endpoint field hidden in default mode');
    assert.ok(!text.includes('field.apiKey'), 'API key field hidden in default mode');
    assert.ok(!text.includes('field.model'), 'custom model field hidden in default mode');
    assert.ok(text.includes('advanced'), 'advanced section still reachable');
});

test('client bundle: custom mode shows the endpoint fields', () => {
    const { text } = renderSection({ value: { source: 'custom', baseURL: 'https://example.test/v1', model: 'qwen3-vl-flash' } });
    assert.ok(text.includes('customHint'));
    assert.ok(text.includes('field.baseURL'), 'endpoint field visible in custom mode');
    assert.ok(text.includes('field.apiKey'));
    assert.ok(text.includes('field.model'));
    assert.ok(!text.includes('deepseekActive'), 'zero-config status line hidden in custom mode');
});

test('client bundle: legacy custom config without an explicit source renders custom mode', () => {
    const { text } = renderSection({ value: { apiKey: '', baseURL: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', model: 'qwen3-vl-plus' } });
    assert.ok(text.includes('field.baseURL'), 'a non-default endpoint implies custom mode');
});

test('client bundle: read-only hosts render the same tree without edits enabled', () => {
    const { text } = renderSection({ value: {}, writable: false });
    assert.ok(text.includes('readOnly'));
    assert.ok(text.includes('modeDeepseek'));
});

// A host-only environment key is deliberately absent from the browser view.
for (const [description, value, card, selected] of [
    ['legacy flag', { deepseekVision: false }, 'modeDeepseek', 'deepseek'],
    ['host-only environment', {}, 'modeDeepseek', 'deepseek'],
    ['custom endpoint preview', { baseURL: 'http://127.0.0.1:11434/v1' }, 'modeCustom', 'custom'],
]) {
    test(`client bundle: a deliberate mode selection pins an unset source (${description})`, async () => {
        const view = renderSection({ value });
        assert.equal(modeCard(view, card)['aria-pressed'], true, 'the card is only a browser preview');
        assert.equal(saveButton(view).disabled, true);
        await saveButton(view).onClick();
        assert.deepEqual(view.mutations, [], 'passive render and a clean save do not write');
        modeCard(view, card).onClick();
        assert.equal(saveButton(view).disabled, false, 'clicking the previewed mode must pin it in the draft');
        assert.deepEqual(view.mutations, [], 'mode changes only persist on Save');
        await saveButton(view).onClick();
        assert.deepEqual(view.mutations, [[{ op: 'set', path: ['source'], value: selected }]]);
    });
}

test('client bundle: an unrelated draft leaves source unset unless a card is actually chosen', async () => {
    const untouched = renderSection({ value: { deepseekVision: false } });
    editTimeout(untouched, '70000');
    await saveButton(untouched).onClick();
    assert.deepEqual(untouched.mutations, [[{ op: 'set', path: ['timeoutMs'], value: 70000 }]]);

    const chosen = renderSection({ value: { deepseekVision: false } });
    modeCard(chosen, 'modeCustom').onClick();
    assert.equal(modeCard(chosen, 'modeCustom')['aria-pressed'], true);
    editTimeout(chosen, '70000');
    modeCard(chosen, 'modeDeepseek').onClick();
    await saveButton(chosen).onClick();
    assert.deepEqual(chosen.mutations, [[
        { op: 'set', path: ['source'], value: 'deepseek' },
        { op: 'set', path: ['timeoutMs'], value: 70000 },
    ]]);
});

test('client bundle: switching explicit modes writes only the final changed mode', async () => {
    for (const [saved, target] of [['deepseek', 'custom'], ['custom', 'deepseek']]) {
        const labels = { deepseek: 'modeDeepseek', custom: 'modeCustom' };
        const view = renderSection({ value: { source: saved } });
        modeCard(view, labels[saved]).onClick();
        assert.equal(saveButton(view).disabled, true, 'choosing the saved source is idempotent');

        modeCard(view, labels[target]).onClick();
        assert.equal(saveButton(view).disabled, false);
        modeCard(view, labels[saved]).onClick();
        assert.equal(saveButton(view).disabled, true, 'returning to the saved mode clears the change');
        assert.deepEqual(view.mutations, []);

        modeCard(view, labels[target]).onClick();
        await saveButton(view).onClick();
        assert.deepEqual(view.mutations, [[{ op: 'set', path: ['source'], value: target }]]);
    }
});
