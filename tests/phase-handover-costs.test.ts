import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test, { after, beforeEach } from 'node:test';
import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import ts from 'typescript';
import { buildPhaseHandoverHtml } from '../lib/international/projects/phase-handover.ts';
import {
  phaseHandoverCostsMatch, projectPhaseHandoverCosts, selectedPhaseHandoverCosts,
} from '../lib/international/projects/phase-handover-costs.ts';
import type { PhaseWorkPhase } from '../lib/phase-work-review.ts';

const first = '2026-11-18';
const last = '2026-11-20';
const owner = 'farmer-a';
const expense = {
  profile_id: owner, garden_id: null, spent_at: first, category: 'equipment',
  amount: 125.01, item: 'PRIVATE_ITEM', supplier: 'PRIVATE_SUPPLIER', receipt: 'INTERNAL_RECEIPT_PATH',
};
const row = (id: string, patch: Record<string, unknown> = {}, pending = false) =>
  ({ id, data: { ...expense, ...patch }, pending });

const phase: PhaseWorkPhase = {
  phaseKey: 'beds', title: 'Beds', evidence: 'checked', features: [],
  heldCount: 0, hasUncheckedReferences: false,
};
const input = { phase, siteName: 'Home farm', sample: false, periodStart: first, periodEnd: last, selectedRecordIds: [] };
const project = (rows: ReturnType<typeof row>[]) => projectPhaseHandoverCosts(rows, owner, first, last);

test('only unassigned, owned, in-period rand records are offered for grower confirmation', () => {
  const source = project([
    row('available', { currency: 'ZAR' }), row('outside', { spent_at: '2026-11-21' }),
    row('real-zero', { amount: 0, spent_at: last, category: undefined }),
    row('foreign', { currency: 'CHF' }), row('undetermined', { currency: null }),
    row('currency-basis', { currencyBasis: {} }), row('not-owner', { profile_id: 'farmer-b' }),
    row('garden-linked', { garden_id: 'other-garden' }), row('pending', {}, true),
    row('duplicate'), row('duplicate', { spent_at: '2026-11-21' }), row('doc-alias', { id: 'other-id' }),
    row('bad-date', { spent_at: '2026-11-31T10:00:00Z' }), row('bad-time', { spent_at: '2026-11-20T24:00:00Z' }),
    row('bad-category', { category: '<script>' }), row('bad-amount', { amount: -1 }),
    row('not-a-number', { amount: '10.20' }), row('fraction', { amount: 0.001 }),
    row('unstable-cents', { amount: 35184372088832.02 }),
  ]);
  assert.equal(source.status, 'ready');
  assert.equal(source.hasHeldRows, true);
  assert.deepEqual(source.options.map(({ recordId, spentOn, amount, category }) =>
    ({ recordId, spentOn, amount, category })), [
    { recordId: 'real-zero', spentOn: last, amount: 0, category: null },
    { recordId: 'available', spentOn: first, amount: 125.01, category: 'equipment' },
  ]);
  assert.deepEqual(project([]), { status: 'ready', options: [], hasHeldRows: false });
  assert.equal(projectPhaseHandoverCosts([], owner, last, first).status, 'held');
});

test('timestamp dates follow the Records calendar and date-only entries preserve their day', () => {
  const previousTz = process.env.TZ;
  process.env.TZ = 'Africa/Johannesburg';
  try {
    const source = project([
      row('inside', { spent_at: '2026-11-17T22:00:00Z' }), row('boundary', { spent_at: '2026-11-20T22:00:00Z' }),
      row('date-only', { spent_at: last }),
    ]);
    assert.equal(source.status, 'ready');
    assert.deepEqual(source.options.map(option => [option.recordId, option.spentOn]), [
      ['date-only', last], ['inside', first],
    ]);
  } finally {
    if (previousTz === undefined) delete process.env.TZ; else process.env.TZ = previousTz;
  }
});

test('an edit, disappearance or unchecked selection withdraws cost evidence', () => {
  const source = project([row('chosen'), row('another')]);
  const selection = selectedPhaseHandoverCosts(source, new Set(['chosen']));
  assert.ok(selection);
  assert.deepEqual(selection.map(option => option.recordId), ['chosen']);
  for (const patch of [{ amount: 126 }, { spent_at: '2026-11-18T12:00:00Z' }, { item: 'Changed' },
    { category: 'seed' }, { garden_id: 'added-later' }, { currency: 'EUR' }, { profile_id: 'farmer-b' }]) {
    assert.equal(phaseHandoverCostsMatch(selection, project([row('chosen', patch)])), false);
  }
  assert.equal(phaseHandoverCostsMatch(selection, project([])), false);
  assert.equal(phaseHandoverCostsMatch(selection, { status: 'held' }), false);
  assert.equal(selectedPhaseHandoverCosts(source, new Set(['unknown'])), null);
  assert.equal(phaseHandoverCostsMatch(selection, project([row('chosen')])), true);
});

test('print only selected references, preserving zero and withholding private inputs', () => {
  const source = project([row('chosen', { amount: 0 }), row('unchecked')]);
  const costs = selectedPhaseHandoverCosts(source, new Set(['chosen']));
  assert.ok(costs);
  const html = buildPhaseHandoverHtml({ ...input, costReferences: costs, costsChecked: true });
  assert.ok(html);
  assert.match(html, /Selected Farm Records expenses in rand/);
  assert.match(html, /grower confirmed these expense records belong to this site and phase/);
  assert.match(html, /Equipment<\/td><td>R0,00<\/td><td>chosen/);
  assert.doesNotMatch(html, /Cost evidence unavailable|PRIVATE_ITEM|PRIVATE_SUPPLIER|INTERNAL_RECEIPT_PATH|unchecked|farmer-a/);
  assert.match(buildPhaseHandoverHtml({ ...input, costsChecked: true })!, /No expenses selected/);
  assert.match(buildPhaseHandoverHtml(input)!, /Cost evidence unavailable/);
  assert.equal(buildPhaseHandoverHtml({ ...input, costReferences: [...costs, ...costs] }), null);
  assert.equal(buildPhaseHandoverHtml({ ...input, costReferences: [{ ...costs[0], spentOn: '2026-11-01' }] }), null);
});

const dbState = {
  mountedUid: owner as string | null,
  auth: { currentUser: { uid: owner } as { uid: string } | null },
  sample: false, cached: false, fail: false, readCount: 0,
  response: [] as ReturnType<typeof row>[],
  onRead: null as (() => void) | null,
  request: null as unknown,
};
Object.assign(globalThis, { __phaseCostReadTest: dbState });
const adapter = new URL('../lib/db/phase-handover-costs.ts', import.meta.url).href;
const panel = new URL('../components/journal/PhaseHandoverDownload.tsx', import.meta.url).href;
const adapters: Record<string, string> = {
  '../account-local-storage': 'export const activeAccountUid = () => globalThis.__phaseCostReadTest.mountedUid;',
  '../firebase/init': 'export const getFirebase = () => ({auth:globalThis.__phaseCostReadTest.auth,db:{}});',
  '../sample-mode': `
    export const isSampleMode = () => globalThis.__phaseCostReadTest.sample;
    export const getSandboxProfile = () => ({id:'demo'});
    export const getSandboxExpenses = () => globalThis.__phaseCostReadTest.response.map(({id,data}) => ({...data,id}));`,
  'firebase/firestore': `
    const s = globalThis.__phaseCostReadTest;
    export const collection = (_db, path) => path;
    export const where = (field, op, value) => ({field, op, value});
    export const query = (path, filter) => ({path, filter});
    export async function getDocsFromServer(request) {
      s.request = request;
      s.readCount++;
      s.onRead?.();
      if (s.fail) throw Error('offline');
      return {metadata: {fromCache:s.cached}, docs:s.response.map(({id,data,pending}) => ({
        id, data:() => data, metadata:{fromCache:false,hasPendingWrites:pending}
      }))};
    }`,
};
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL === panel && specifier.endsWith('.module.css')) {
      return { shortCircuit: true, url: 'data:text/javascript,export default {}' };
    }
    if (context.parentURL !== adapter || !Object.hasOwn(adapters, specifier)) return next(specifier, context);
    return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(adapters[specifier]) };
  },
  load(url, context, next) {
    if (url !== panel) return next(url, context);
    const source = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    return { shortCircuit: true, format: 'module', source };
  },
});
const { readPhaseHandoverCosts } = await import('../lib/db/phase-handover-costs.ts');
const { default: PhaseHandoverDownload } = await import('../components/journal/PhaseHandoverDownload.tsx');
after(() => hook.deregister());

beforeEach(() => Object.assign(dbState, {
  mountedUid: owner, auth: { currentUser: { uid: owner } }, sample: false, cached: false, fail: false,
  readCount: 0, response: [], request: null, onRead: null,
}));

test('authenticated reads use the mounted owner, even if a backend response includes a foreign row', async () => {
  dbState.response = [row('owned'), row('foreign', { profile_id: 'farmer-b' }), row('pending', {}, true)];
  const source = await readPhaseHandoverCosts(first, last, false, () => true);
  assert.deepEqual(dbState.request, { path: 'expense_logs', filter: { field: 'profile_id', op: '==', value: owner } });
  assert.equal(source.status, 'ready');
  assert.deepEqual(source.options.map(option => option.recordId), ['owned']);
  assert.equal(source.hasHeldRows, true);
});

test('missing auth, cache, connection failure and stale read are held', async () => {
  dbState.mountedUid = 'farmer-b';
  assert.equal((await readPhaseHandoverCosts(first, last, false, () => true)).status, 'held');
  assert.equal(dbState.readCount, 0);
  dbState.mountedUid = owner;
  dbState.cached = true;
  assert.equal((await readPhaseHandoverCosts(first, last, false, () => true)).status, 'held');
  dbState.cached = false;
  dbState.fail = true;
  assert.equal((await readPhaseHandoverCosts(first, last, false, () => true)).status, 'held');
  dbState.fail = false;
  dbState.onRead = () => { dbState.auth.currentUser = { uid: 'farmer-b' }; };
  assert.equal((await readPhaseHandoverCosts(first, last, false, () => true)).status, 'held');
  dbState.auth.currentUser = { uid: owner };
  let current = true;
  dbState.onRead = () => { current = false; };
  assert.equal((await readPhaseHandoverCosts(first, last, false, () => current)).status, 'held');
});

test('sample reads use only the sample owner and never query Firebase', async () => {
  dbState.sample = true;
  dbState.response = [row('sample-option', { profile_id: 'demo' }), row('live-option')];
  const source = await readPhaseHandoverCosts(first, last, true, () => true);
  assert.equal(source.status, 'ready');
  assert.deepEqual(source.options.map(option => option.recordId), ['sample-option']);
  assert.equal((await readPhaseHandoverCosts(first, last, false, () => true)).status, 'held');
  assert.equal(dbState.readCount, 0);
});

test('authenticated handover requires attribution and cancels an edit found after preparing the download', async () => {
  dbState.response = [row('chosen')];
  const review = {
    siteName: input.siteName, sample: false, hasAmbiguousNames: false,
    phases: [{ key: phase.phaseKey, title: phase.title }], read: () => phase,
    isCurrent: () => true, prepareObservation: () => null, readObservation: () => null, release() {},
  };
  const globals = new Map(['document', 'IS_REACT_ACT_ENVIRONMENT'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  let renderer: ReactTestRenderer | undefined;
  let preparations = 0;
  let clicks = 0;
  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
    document: {
      createElement: () => { preparations++; return { click: () => clicks++, remove() {} }; },
      body: { appendChild() {} },
    },
  });
  try {
    await act(async () => { renderer = create(createElement(PhaseHandoverDownload, { phase, review, isCurrent: review.isCurrent })); });
    assert.ok(renderer);
    const root = renderer.root;
    const dateFields = root.findAllByProps({ type: 'date' });
    await act(async () => {
      dateFields[0].props.onChange({ target: { value: first } });
      dateFields[1].props.onChange({ target: { value: last } });
    });
    const load = root.findAllByType('button').find(button => button.props.type === 'button');
    assert.ok(load);
    await act(async () => { load.props.onClick(); });
    assert.equal(dbState.readCount, 1);
    const option = root.findAllByProps({ type: 'checkbox' })[0];
    await act(async () => { option.props.onChange({ target: { checked: true } }); });
    const submit = root.findByProps({ type: 'submit' });
    assert.equal(submit.props.disabled, true);
    const form = root.findByType('form');
    await act(async () => { form.props.onSubmit({ preventDefault() {} }); });
    assert.equal(dbState.readCount, 1);
    const confirmation = root.findAllByProps({ type: 'checkbox' })[1];
    await act(async () => { confirmation.props.onChange({ target: { checked: true } }); });
    assert.equal(submit.props.disabled, false);

    dbState.onRead = () => {
      if (preparations === 1) dbState.response = [row('chosen', { amount: 126 })];
    };
    await act(async () => { form.props.onSubmit({ preventDefault() {} }); });
    assert.equal(dbState.readCount, 3);
    assert.equal(preparations, 1);
    assert.equal(clicks, 0);
    assert.match(JSON.stringify(renderer.toJSON()), /The selected costs could not be verified/);
    assert.equal(root.findAllByProps({ type: 'checkbox' }).length, 0);
  } finally {
    await act(async () => { renderer?.unmount(); });
    for (const [key, descriptor] of globals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
