import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test, { after, afterEach, beforeEach } from 'node:test';
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import ts from 'typescript';
import type { DeviceSnapshot } from '../lib/assistant-device-share';

const componentUrl = new URL('../components/assistant/AssistantDeviceShare.tsx', import.meta.url).href;
const environment = { auth: { user: { uid: 'owner', getIdToken: async () => 'synthetic-token' }, loading: false }, sample: false };
const windowEvents = new EventTarget();
const original = new Map<string, PropertyDescriptor | undefined>();
for (const [key, value] of Object.entries({ window: windowEvents, IS_REACT_ACT_ENVIRONMENT: true, __deviceShare: environment })) {
  original.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  Object.defineProperty(globalThis, key, { configurable: true, value });
}
original.set('fetch', Object.getOwnPropertyDescriptor(globalThis, 'fetch'));
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL !== componentUrl) return next(specifier, context);
    const stubs: Record<string, string> = {
      '@/lib/auth': 'export const useAuth = () => globalThis.__deviceShare.auth;',
      '@/lib/i18n-context': 'export const useLanguage = () => ({lang:"en"});',
      '@/lib/sample-mode': 'export const isSampleMode = () => globalThis.__deviceShare.sample; export const SAMPLE_MODE_EVENT = "sample-mode";',
    };
    return stubs[specifier] ? { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(stubs[specifier]) } : next(specifier, context);
  },
  load(url, context, next) {
    return url === componentUrl ? { shortCircuit: true, format: 'module', source: ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
    }).outputText } : next(url, context);
  },
});
const { AssistantDeviceShare } = await import('../components/assistant/AssistantDeviceShare.tsx');

const firstRecipient = { id: 'one', connectionRef: 'ref-one', clientName: 'First connection', placeId: 'owner-place' as string | null,
  accessRevision: 7, binding: 'review-binding' as string | null, canShare: true, revision: null as string | null, savedAt: null as string | null };
let recipients = [firstRecipient];
let calls: Record<string, unknown>[] = [];
let copy: DeviceSnapshot | null;
let captured = 0;
let renderer: ReactTestRenderer;
const snapshot = (): DeviceSnapshot => ({ sections: [{ title: 'Saved rows', columns: ['Label', 'Amount'],
  rows: [['Exact row', 0], ['Another row', null]] }], limits: ['Actual records only'] });

beforeEach(() => {
  environment.auth.user = { uid: 'owner', getIdToken: async () => 'synthetic-token' };
  environment.sample = false;
  copy = snapshot();
  captured = 0;
  calls = [];
  recipients = [{ ...firstRecipient }];
  globalThis.fetch = async (target, options) => {
    assert.equal(target, '/api/assistant/device-share');
    assert.equal(new Headers(options?.headers).get('Authorization'), 'Bearer synthetic-token');
    const body = JSON.parse(String(options?.body));
    calls.push(body);
    if (body.action === 'list') return Response.json({ uid: 'owner', recipients });
    return Response.json({ status: body.action === 'share' ? 'shared' : 'withdrawn' });
  };
});
afterEach(() => { if (renderer) act(() => renderer.unmount()); });
after(() => {
  hooks.deregister();
  for (const [key, descriptor] of original) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

// A garden fixture must never attach its identifiers to account-wide finance.
type GardenProps = Exclude<React.ComponentProps<typeof AssistantDeviceShare>, { kind: 'finance' }>;
const controls = (props: Partial<GardenProps> = {}) =>
  React.createElement(AssistantDeviceShare, {
    kind: 'crop', siteId: 'synthetic-garden', placeId: 'owner-place', siteName: 'Synthetic garden',
    capture: () => { captured += 1; return copy; }, ...props,
  });
function mount(props?: Parameters<typeof controls>[0]) { act(() => { renderer = create(controls(props)); }); }
function text(node: ReactTestInstance | string): string {
  return typeof node === 'string' ? node : node.children.map(text).join('');
}
async function click(label: string) {
  const button = renderer.root.findAllByType('button').find(node => text(node) === label);
  assert.ok(button, label);
  assert.ok(!button.props.disabled, label);
  await act(async () => { button.props.onClick(); });
}
function pick(value: string) {
  act(() => renderer.root.findByType('select').props.onChange({ target: { value } }));
}

test('only the exact rows reviewed and one explicitly selected connection are sent', async () => {
  recipients.push({ ...firstRecipient, id: 'two', connectionRef: 'ref-two', clientName: 'Second connection' });
  mount();
  assert.equal(captured, 0);
  assert.equal(calls.length, 0);
  await click('Share a crop plan snapshot');
  assert.equal(captured, 0);
  assert.doesNotMatch(text(renderer.root), /Preview snapshot|Share this copy/);
  pick('two');
  await click('Preview snapshot');
  assert.equal(captured, 1);
  assert.deepEqual(renderer.root.findAllByType('td').map(text), ['Exact row', '0', 'Another row', 'Unknown']);
  assert.match(text(renderer.root), /Actual records only/);
  assert.equal(calls.length, 1);
  await click('Share this copy');
  assert.equal(captured, 2);
  assert.deepEqual(calls.filter(call => call.action === 'share'), [{
    action: 'share', kind: 'crop', siteId: 'synthetic-garden', id: 'two', placeId: 'owner-place',
    binding: 'review-binding', accessRevision: 7, expectedRevision: null, snapshot: snapshot(),
  }]);
});

test('changed rows or access retire a replacement without uploading its preview', async () => {
  recipients = [{ ...firstRecipient, revision: 'previous-copy' }];
  mount();
  await click('Share a crop plan snapshot');
  pick('one');
  await click('Preview snapshot');
  copy!.sections[0].rows[0][1] = 9;
  assert.deepEqual(renderer.root.findAllByType('td').map(text), ['Exact row', '0', 'Another row', 'Unknown']);
  await click('Replace shared copy');
  assert.match(text(renderer.root), /data or access changed/);
  assert.ok(calls.every(call => call.action === 'list'));

  await click('Refresh connections');
  await click('Preview snapshot');
  recipients = [{ ...recipients[0], binding: 'changed-binding' }];
  await click('Replace shared copy');
  assert.match(text(renderer.root), /data or access changed/);
  assert.ok(calls.every(call => call.action === 'list'));
});

test('a withdrawn or mismatched shared garden can be removed without loading the local snapshot', async () => {
  recipients = [{ ...firstRecipient, revision: 'previous-copy', placeId: null, binding: null, canShare: false }];
  copy = null;
  mount({ withdrawOnly: true, placeId: '' });
  await click('Manage shared crop plan snapshots');
  pick('one');
  assert.doesNotMatch(text(renderer.root), /Preview snapshot/);
  await click('Withdraw shared copy');
  assert.equal(captured, 0);
  assert.deepEqual(calls.find(call => call.action === 'withdraw'), {
    action: 'withdraw', kind: 'crop', siteId: 'synthetic-garden', id: 'one',
    accessRevision: 7, expectedRevision: 'previous-copy',
  });
});

test('a preview and pending token cannot follow the owner into another garden', async () => {
  mount();
  await click('Share a crop plan snapshot');
  pick('one');
  await click('Preview snapshot');
  let finish!: (value: string) => void;
  environment.auth.user.getIdToken = () => new Promise(resolve => { finish = resolve; });
  await click('Share this copy');
  act(() => renderer.update(controls({ siteId: 'another-garden', placeId: 'second-place' })));
  await act(async () => finish('synthetic-token'));
  assert.doesNotMatch(text(renderer.root), /Exact row|Share this copy/);
  assert.ok(calls.every(call => call.action === 'list'));
});


test('sample mode exposes no snapshot capture, connection list or share controls', () => {
  environment.sample = true;
  mount();
  assert.equal(renderer.toJSON(), null);
  assert.equal(captured, 0);
  assert.equal(calls.length, 0);
});

test('an account copy travels without the garden that happens to be open', async () => {
  act(() => {
    renderer = create(React.createElement(AssistantDeviceShare, { kind: 'finance', capture: async () => copy }));
  });
  await click('Share a financial snapshot');
  pick(firstRecipient.id);
  await click('Preview snapshot');
  assert.match(text(renderer.root), /Your account across all gardens/);
  await click('Share this copy');
  assert.equal(calls.filter(call => call.action === 'share').length, 1);
  for (const call of calls) {
    assert.equal(call.kind, 'finance');
    assert.equal(Object.hasOwn(call, 'siteId'), false);
    assert.equal(Object.hasOwn(call, 'placeId'), false);
  }
});

test('a narrow screen can distinguish two long connection names before preview and again before sharing', async () => {
  const name = 'ImbewuField on the extension team laptop';
  recipients = [{ ...firstRecipient, clientName: name },
    { ...firstRecipient, clientName: name, id: 'two', connectionRef: 'ref-two' }];
  mount();
  await click('Share a crop plan snapshot');
  const select = renderer.root.findByType('select');
  // A native select can clip everything after the common prefix.
  assert.deepEqual(select.findAllByType('option').slice(1).map(node => text(node).split(' · ')[0]), ['ref-one', 'ref-two']);
  pick('two');
  assert.match(text(renderer.root.findByType('output')), /ref-two/);
  assert.equal(captured, 0);
  await click('Preview snapshot');
  const preview = renderer.root.findByType('section');
  assert.match(text(preview), /ref-two/);
  assert.doesNotMatch(text(preview), /ref-one/);
  assert.equal(preview.findByType('h3').props.tabIndex, -1);
  pick('one');
  assert.equal(renderer.root.findAllByType('section').length, 0);
  assert.doesNotMatch(text(renderer.root.findByType('output')), /ref-two/);
  assert.ok(calls.every(call => call.action === 'list'));
});

test('a narrow materials preview keeps each quantity beside its own heading, including zero and unknown', async () => {
  const columns = ['Month', 'Crop', 'Bed or plot', 'Unit', 'Low', 'High', 'Quantity basis'];
  const row = ['September', 'Selected crop', 'Teaching bed', null, 0, null, 'Needs confirmation'];
  copy = { sections: [{ title: 'Materials', columns, rows: [row] }], limits: [] };
  mount();
  await click('Share a crop plan snapshot');
  pick('one');
  await click('Preview snapshot');
  const cells = renderer.root.findAllByType('td');
  assert.deepEqual(cells.map(cell => cell.findByType('span').props['data-label']), columns);
  assert.ok(cells.every(cell => cell.findByType('span').props['aria-hidden'] === 'true'));
  assert.deepEqual(cells.map(text), row.map(value => String(value ?? 'Unknown')));
  assert.deepEqual(renderer.root.findAllByType('th').map(text), columns);
  assert.ok(calls.every(call => call.action === 'list'));
});
