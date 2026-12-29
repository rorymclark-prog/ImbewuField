import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test, { after, afterEach, beforeEach } from 'node:test';
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import ts from 'typescript';

const componentUrl = new URL('../components/assistant/DeviceCopyHistory.tsx', import.meta.url).href;
const environment = { uid: 'original-owner', lang: 'en', sample: false };
const globals = new Map<string, PropertyDescriptor | undefined>();
for (const [key, value] of Object.entries({ IS_REACT_ACT_ENVIRONMENT: true, __deviceHistory: environment })) {
  globals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  Object.defineProperty(globalThis, key, { configurable: true, value });
}
globals.set('fetch', Object.getOwnPropertyDescriptor(globalThis, 'fetch'));
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL !== componentUrl) return next(specifier, context);
    const stubs: Record<string, string> = {
      '@/lib/firebase/init': 'export const getFirebase = () => ({auth:{currentUser:{uid:globalThis.__deviceHistory.uid}}});',
      '@/lib/i18n-context': 'export const useLanguage = () => ({lang:globalThis.__deviceHistory.lang});',
      '@/lib/sample-mode': 'export const isSampleMode = () => globalThis.__deviceHistory.sample;',
    };
    return stubs[specifier] ? { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(stubs[specifier]) } : next(specifier, context);
  },
  load(url, context, next) {
    return url === componentUrl ? { shortCircuit: true, format: 'module', source: ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
    }).outputText } : next(url, context);
  },
});
const { DeviceCopyHistory } = await import('../components/assistant/DeviceCopyHistory.tsx');

const saved = {
  id: 'synthetic-id', siteId: 'site:1.12345,2.12345', name: 'Owner garden', kind: 'journal',
  clientName: 'Disconnected assistant', savedAt: '2026-03-19T12:05:00Z', revision: 'copy-revision', accessRevision: 7,
};
let calls: Record<string, unknown>[];
let respond: (body: Record<string, unknown>) => Response | Promise<Response>;
let renderer: ReactTestRenderer;
let owner: React.ComponentProps<typeof DeviceCopyHistory>['owner'];
const list = (copies: unknown[] = [], more = false) => Response.json({ uid: owner.uid, copies, more });

beforeEach(() => {
  environment.uid = 'original-owner'; environment.lang = 'en'; environment.sample = false;
  owner = { uid: environment.uid, getIdToken: async () => 'synthetic-token' };
  calls = [];
  respond = () => list([saved]);
  globalThis.fetch = async (target, options) => {
    assert.equal(target, '/api/assistant/device-share');
    assert.equal(new Headers(options?.headers).get('Authorization'), 'Bearer synthetic-token');
    const body = JSON.parse(String(options?.body));
    calls.push(body);
    return respond(body);
  };
});
afterEach(() => { if (renderer) act(() => renderer.unmount()); });
after(() => {
  hooks.deregister();
  for (const [key, descriptor] of globals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

function mount() { act(() => { renderer = create(React.createElement(DeviceCopyHistory, { owner })); }); }
function text(node: ReactTestInstance | string): string {
  return typeof node === 'string' ? node : node.children.map(text).join('');
}
async function click(label: string) {
  const button = renderer.root.findAllByType('button').find(node => text(node) === label);
  assert.ok(button, label);
  assert.ok(!button.props.disabled, label);
  await act(async () => { button.props.onClick(); });
}

test('history loads only when requested and renders only copy metadata', async () => {
  respond = () => list([{ ...saved, snapshotJson: 'PRIVATE BODY', binding: 'PRIVATE BINDING' }], true);
  mount();
  assert.equal(calls.length, 0);
  assert.doesNotMatch(text(renderer.root), /Owner garden/);
  await click('Show shared copies');
  assert.deepEqual(calls, [{ action: 'history' }]);
  assert.match(text(renderer.root), /Journal · Owner garden/);
  assert.match(text(renderer.root), /Disconnected assistant/);
  assert.match(text(renderer.root), /This list shows some of your copies/);
  assert.equal(renderer.root.findByType('time').props.dateTime, saved.savedAt);
  assert.doesNotMatch(text(renderer.root), /PRIVATE BODY|PRIVATE BINDING|copy-revision/);
});

test('an owner can explicitly withdraw a copy even when the garden and connection are missing', async () => {
  let withdrawn = false;
  respond = body => {
    if (body.action === 'history') return list(withdrawn ? [] : [{ ...saved, name: null }]);
    withdrawn = true;
    return Response.json({ status: 'withdrawn' });
  };
  mount();
  await click('Show shared copies');
  await click('Withdraw copy');
  assert.equal(calls.length, 1);
  await click('Cancel');
  assert.equal(calls.length, 1);
  await click('Withdraw copy');
  await click('Confirm withdrawal');
  assert.deepEqual(calls, [{ action: 'history' }, { action: 'withdraw', id: saved.id, siteId: saved.siteId,
    kind: saved.kind, expectedRevision: saved.revision, accessRevision: saved.accessRevision }, { action: 'history' }]);
  assert.match(text(renderer.root), /Shared copy withdrawn.*No shared copies to show/);
});

test('a stale revision clears the withdrawal selection and requires an explicit refresh', async () => {
  respond = body => body.action === 'history' ? list([saved]) : new Response(null, { status: 409 });
  mount();
  await click('Show shared copies');
  await click('Withdraw copy');
  await click('Confirm withdrawal');
  assert.equal(calls.length, 2);
  assert.match(text(renderer.root), /This copy changed/);
  assert.doesNotMatch(text(renderer.root), /Confirm withdrawal|Owner garden/);
  await click('Refresh shared copies');
  assert.equal(calls.length, 3);
});

test('a withdrawal awaiting a token is stopped when the Firebase account changes', async () => {
  mount();
  await click('Show shared copies');
  await click('Withdraw copy');
  let finish!: (value: string) => void;
  owner.getIdToken = () => new Promise(resolve => { finish = resolve; });
  await click('Confirm withdrawal');
  environment.uid = 'new-owner';
  await act(async () => finish('synthetic-token'));
  assert.equal(calls.length, 1);
  owner = { uid: environment.uid, getIdToken: async () => 'synthetic-token' };
  act(() => renderer.update(React.createElement(DeviceCopyHistory, { owner })));
  assert.doesNotMatch(text(renderer.root), /Owner garden|Disconnected assistant/);
});

test('a wrong-account history response is discarded and controls support isiZulu', async () => {
  environment.lang = 'zu';
  respond = () => Response.json({ uid: 'somebody-else', copies: [saved], more: false });
  mount();
  await click('Bonisa amakhophi okwabelwane ngawo');
  assert.equal(calls.length, 1);
  assert.match(text(renderer.root), /Isenzo asiqinisekiswanga/);
  assert.doesNotMatch(text(renderer.root), /Owner garden|Disconnected assistant/);
});
