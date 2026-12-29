import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { after, afterEach, beforeEach, test } from 'node:test';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import ts from 'typescript';
import type { JournalEntry } from '../lib/field-journal.ts';
import type { JournalStorageLocks } from '../lib/journal-storage.ts';

const fixture = await import('./international-grower-operations-fixture.ts');
const { account, local, probe, session, events, stamp } = fixture;
const share = await import('../lib/assistant-journal-snapshot.ts');
const journal = await import('../lib/field-journal.ts');
const storage = await import('../lib/journal-storage.ts');
const savedKey = () => account.activeAccountLocalStorageKey('permamap_saved_places');
const bookKey = () => account.activeAccountLocalStorageKey(storage.JOURNAL_STORAGE_KEY);
const olderKey = () => account.activeAccountLocalStorageKey(storage.JOURNAL_LEGACY_KEY);
const owner = 'owner-a';
const siteId = fixture.siteId;
const otherSite = 'site:1.00000,1.00000';
const place = { id: 'private-place-id', name: 'Private garden name', lat: 0, lon: 0, biome: '', elevation: 0, savedAt: stamp };
const otherPlace = { ...place, id: 'other-place-id', name: 'Other garden', lat: 1, lon: 1 };
const photo = 'data:image/jpeg;base64,UkVESkFDVEVECg==';
const contexts = new Set<NonNullable<ReturnType<typeof share.openAssistantJournalShare>>>();
const navigatorBefore = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

class Locks implements JournalStorageLocks {
  async request<T>(_name: string, _options: { mode: 'exclusive'; ifAvailable: true }, run: (lock: unknown) => T | PromiseLike<T>): Promise<T> {
    return await run({});
  }
}
function actor(uid: string) {
  probe.actor = uid;
  account.bindMountedAccountLocalStorageUid(uid);
  for (const notify of probe.auth) notify({ uid });
}
function phase(site = siteId, placeId = place.id) {
  return { version: 1, siteId: site, placeId, siteName: 'Private phase site name', phaseKey: 'beds',
    phaseTitle: 'Private phase title', featureId: 'private-feature-id', featureKind: 'item', featureLabel: 'Private feature label' };
}
function grower(site = siteId, eventKind = 'field-entry') {
  return { version: 1, scope: { kind: 'mapped-site', siteId: site }, plantingId: 'private-planting-id',
    bedId: 'private-bed-id', eventKind, plannedDate: '2026-11-08' };
}
function entry(id: string, evidence: Partial<JournalEntry> = {}): JournalEntry {
  return { ...journal.createJournalEntry({ date: '2026-11-20', category: 'planting', title: 'Private saved title',
    notes: 'Private notes and contact rory@example.test', photos: [photo], cropName: 'Private crop name',
    bedId: 'private-bed-id', bedLabel: 'Private bed name' }, 100), id, ...evidence };
}
async function admit(rows: JournalEntry[]) {
  local.rows.set(olderKey(), JSON.stringify(rows));
  assert.equal((await storage.initialiseJournalStorage()).writable, true);
}
function open() {
  const value = share.openAssistantJournalShare(owner);
  assert.ok(value);
  contexts.add(value);
  return value;
}
const select = (...ids: string[]) => new Map(ids.map(id => [id, '']));

beforeEach(async () => {
  await fixture.reset();
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: new Locks() } });
  local.rows.set(savedKey(), JSON.stringify([place, otherPlace]));
});
afterEach(async () => {
  contexts.forEach(context => context.release());
  contexts.clear();
  await storage.releaseAllDocumentJournalLeases();
});
after(() => {
  fixture.cleanup();
  if (navigatorBefore) Object.defineProperty(globalThis, 'navigator', navigatorBefore);
  else Reflect.deleteProperty(globalThis, 'navigator');
});

test('only entries with an exact historical link to the current unique garden can be selected', async () => {
  await admit([
    entry('phase-ok', { implementationPhase: phase() }),
    entry('grower-ok', { growerCycleLink: grower() }),
    entry('both-ok', { growerCycleLink: grower(), implementationPhase: phase() }),
    entry('another-garden', { growerCycleLink: grower(otherSite) }),
    entry('conflict', { growerCycleLink: grower(otherSite), implementationPhase: phase() }),
    entry('different-place', { implementationPhase: phase(siteId, otherPlace.id) }),
    entry('held-phase', { growerCycleLink: grower(), implementationPhase: { version: 0 } }),
    entry('virtual', { growerCycleLink: { ...grower(), scope: { kind: 'unmapped-workspace', workspaceId: 'virtual-bed' } } }),
    entry('similar-title-and-bed'),
  ]);
  const review = open();
  assert.deepEqual(review.sites.map(row => [row.siteId, row.placeId]), [[siteId, place.id], [otherSite, otherPlace.id]]);
  assert.deepEqual(review.list(siteId, 'en').map(row => row.id), ['phase-ok', 'grower-ok', 'both-ok']);
  assert.deepEqual(review.list(otherSite, 'en').map(row => row.id), ['another-garden']);
  assert.equal(review.capture(siteId, select('phase-ok', 'another-garden'), 'en'), null);
  assert.equal(review.capture(siteId, select('similar-title-and-bed'), 'en'), null);
  assert.equal(review.capture(siteId, select(), 'en'), null);
});

test('a chosen row sends a blank annotation by default, typed observations only, and the exact saved quantity with its meaning', async () => {
  const references = { variety: 'Secret variety', seedLotReference: 'Secret lot', raisingBatchReference: 'Secret batch' };
  await admit([
    entry('internal-zero', { growerCycleLink: grower(), nurseryFieldPlanting: {
      kind: 'nursery-field-planting-observation', version: 1, plantsPlanted: 0, references,
    } }),
    entry('internal-count', { growerCycleLink: grower(siteId, 'nursery-start'), nurseryProgress: {
      kind: 'nursery-progress-observation', version: 1, stage: 'emerged', coverage: 'checked-subset', plantsObserved: 7, references,
    } }),
    entry('another-eligible', { implementationPhase: phase() }),
  ]);
  const beforeWrites = local.writes;
  const review = open();
  const empty = review.capture(siteId, select('internal-zero'), 'en');
  assert.deepEqual(empty?.sections[0].rows, [
    ['2026-11-20', 'Planting', 'Crop-cycle observation', 0, 'Plants recorded as planted', null],
  ]);
  const typed = review.capture(siteId, new Map([['internal-count', 'Several more seedlings emerged after watering.']]), 'en');
  assert.deepEqual(typed?.sections[0].rows, [
    ['2026-11-20', 'Planting', 'Crop-cycle observation', 7, 'Emerged plants · checked subset', 'Several more seedlings emerged after watering.'],
  ]);
  const zulu = review.capture(siteId, select('internal-count'), 'zu');
  assert.equal(zulu?.sections[0].columns[0], 'Usuku okwenzeka ngalo');
  assert.match(String(zulu?.sections[0].rows[0][4]), /ingxenye ehloliwe/);
  assert.doesNotMatch(JSON.stringify({ empty, typed, zulu }), /Secret|Private|private-|internal-|another-eligible|@|base64/);
  for (const unsafe of ['a'.repeat(161), 'send to user@example.test', 'call +27 12 345 6789', 'https://example.test', 'first\nsecond']) {
    assert.equal(review.capture(siteId, new Map([['internal-count', unsafe]]), 'en'), null);
  }
  assert.equal(local.writes, beforeWrites);
  assert.equal(probe.queries, 0);
});

test('a reviewed selection becomes stale when the protected journal changes or the garden becomes ambiguous', async () => {
  await admit([entry('checked', { implementationPhase: phase() })]);
  const first = open();
  const canonical = JSON.parse(local.rows.get(bookKey())!);
  local.rows.set(bookKey(), JSON.stringify({ ...canonical,
    journalRaw: JSON.stringify([entry('checked', { title: 'Changed title', implementationPhase: phase() })]),
  }));
  assert.equal(first.capture(siteId, select('checked'), 'en'), null);
  const renewed = open();
  assert.ok(renewed.capture(siteId, select('checked'), 'en'));
  local.rows.set(bookKey(), JSON.stringify(canonical));
  assert.equal(first.capture(siteId, select('checked'), 'en'), null, 'restoring old bytes cannot revive retired consent');
  assert.equal(renewed.capture(siteId, select('checked'), 'en'), null);
  const beforeAmbiguity = open();
  local.rows.set(savedKey(), JSON.stringify([place, { ...place, id: 'same-coordinate-alias' }, otherPlace]));
  assert.equal(beforeAmbiguity.capture(siteId, select('checked'), 'en'), null);
  assert.equal(open().capture(siteId, select('checked'), 'en'), null);
});

test('only the admitted non-sample account can capture a journal copy, including after an account returns', async () => {
  assert.equal(share.openAssistantJournalShare(owner), null, 'raw unadmitted storage cannot be shared');
  await admit([entry('checked', { implementationPhase: phase() })]);
  const review = open();
  actor('owner-b');
  assert.equal(review.capture(siteId, select('checked'), 'en'), null);
  assert.equal(share.openAssistantJournalShare(owner), null);
  actor(owner);
  assert.equal(review.capture(siteId, select('checked'), 'en'), null);
  const renewed = open();
  session.rows.set('imbewu_sample_mode', '1');
  events.dispatchEvent(new Event('imbewu-sample-mode-changed'));
  assert.equal(renewed.capture(siteId, select('checked'), 'en'), null);
  assert.equal(share.openAssistantJournalShare(owner), null);
});

test('an oversized selection is refused intact, and duplicate saved IDs cannot be silently merged', async () => {
  const rows = Array.from({ length: 251 }, (_, i) => entry(`row-${i}`, { implementationPhase: phase() }));
  await admit(rows);
  const review = open();
  assert.equal(review.capture(siteId, select(...rows.map(row => row.id)), 'en'), null);
  assert.equal(review.capture(siteId, select(...rows.slice(0, 250).map(row => row.id)), 'en')?.sections[0].rows.length, 250);
  const canonical = JSON.parse(local.rows.get(bookKey())!);
  local.rows.set(bookKey(), JSON.stringify({ ...canonical, journalRaw: JSON.stringify([rows[0], rows[0]]) }));
  assert.equal(share.openAssistantJournalShare(owner), null);
});

test('checking, reviewing and unchecking a journal row leaves no draft to share on reselection', async () => {
  await admit([entry('checked', { implementationPhase: phase() })]);
  const component = new URL('../components/assistant/JournalShareSelection.tsx', import.meta.url).href;
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL !== component) return next(specifier, context);
      const stubs: Record<string, string> = {
        '@/lib/auth': 'export const useAuth = () => ({loading:false,user:{uid:globalThis.__growerOperationsFixture.actor}});',
        '@/components/assistant/AssistantDeviceShare': 'export function AssistantDeviceShare(){return null;}',
      };
      return stubs[specifier] ? { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(stubs[specifier]) } : next(specifier, context);
    },
    load(url, context, next) {
      return url === component ? { shortCircuit: true, format: 'module', source: ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
      }).outputText } : next(url, context);
    },
  });
  let renderer: ReactTestRenderer | undefined;
  try {
    const { JournalShareSelection } = await import('../components/assistant/JournalShareSelection.tsx');
    await act(async () => { renderer = create(React.createElement(JournalShareSelection, { lang: 'en' })); });
    const root = renderer!.root;
    const shared = () => root.find(node => typeof node.type === 'function' && node.type.name === 'AssistantDeviceShare').props;
    act(() => root.findByType('details').props.onToggle({ currentTarget: { open: true } }));
    act(() => root.findByType('select').props.onChange({ target: { value: siteId } }));
    assert.equal(shared().withdrawOnly, true);
    assert.equal(shared().capture(), null);
    assert.equal(shared().placeId, place.id);
    act(() => root.findByType('input').props.onChange({ target: { checked: true } }));
    assert.equal(root.findByType('textarea').props.value, '');
    act(() => root.findByType('textarea').props.onChange({ target: { value: 'New leaves after rain.' } }));
    const formerCapture = shared().capture;
    assert.equal(formerCapture().sections[0].rows[0][5], 'New leaves after rain.');
    act(() => root.findByType('input').props.onChange({ target: { checked: false } }));
    assert.equal(formerCapture(), null);
    act(() => root.findByType('input').props.onChange({ target: { checked: true } }));
    assert.equal(root.findByType('textarea').props.value, '');
    assert.equal(shared().capture().sections[0].rows[0][5], null);
  } finally {
    act(() => renderer?.unmount());
    hooks.deregister();
  }
});
