import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import ts from 'typescript';
import { accountLocalStorageKey, bindMountedAccountLocalStorageUid } from '../lib/account-local-storage.ts';
import {
  cropProposalClaimId, cropProposalFinishConfirmed, cropProposalGeometryHash, cropProposalRequestFromHash,
  prepareAssistantCropProposal, readAssistantCropProposal, readCropProposalDrawing, type AssistantCropProposal,
} from '../lib/assistant-crop-proposal.ts';
import { CROPS, FROST_FREE_CALENDAR_CITED, hasVerifiedSchedule } from '../lib/crop-catalog.ts';
import { sowMarksForPattern } from '../lib/crop-calendar.ts';
import { cropPlanWriteToken, loadCropPlanWithWriteAdmission, saveCropPlanWithReceipt, type CropPlanState } from '../lib/crop-plan.ts';
import { canonicalJson } from '../lib/shape-sync/protocol.ts';
import { initialiseCropPlanFixture, releaseCropPlanFixture } from './crop-plan-storage-fixture.ts';

const requestId = 'c'.repeat(64);
const siteId = 'site:-30.00000,31.00000';
const otherSite = 'site:-30.50000,31.00000';
const owner = 'synthetic-owner';
const now = new Date(2026, 0, 3);
const bed = { id: 'east-bed', label: 'East bed', areaM2: 8 };
const cropKey = 'carrots';
const sowMonth = sowMarksForPattern(cropKey, 'summer').indexOf('B') + 1;
assert.ok(sowMonth > 0);
const proposal: AssistantCropProposal = {
  requestId, siteId, siteName: 'Fictional garden', geometryHash: 'a'.repeat(64), calendar: 'summer',
  rows: [{ bedId: bed.id, cropKey, sowMonth, areaFraction: 1 }],
  expiresAt: now.getTime() + 10_000,
};
const book: CropPlanState = {
  version: 1, updatedAt: now.getTime() - 10_000,
  plantings: [{ id: 'different-garden-row', bedId: 'other-bed', cropKey, sowMonth }],
  sowingCalendarChoices: [{ scopeId: siteId, calendar: 'summer', chosenAt: now.getTime() }],
};

test('a review must name one or more exact beds, the selected garden and one unchanged proposal identity', () => {
  assert.equal(cropProposalRequestFromHash('#cropProposal=' + requestId), requestId);
  assert.equal(cropProposalRequestFromHash('#cropProposal=' + requestId + '&other=1'), null);
  assert.deepEqual(readAssistantCropProposal(proposal, siteId, requestId), proposal);
  assert.equal(readAssistantCropProposal(proposal, otherSite, requestId), null);
  assert.equal(readAssistantCropProposal(proposal, siteId, 'b'.repeat(64)), null);
  assert.equal(readAssistantCropProposal({ ...proposal, rows: [...proposal.rows, ...proposal.rows] }, siteId, requestId), null);
  assert.equal(readAssistantCropProposal({ ...proposal, rows: [{ ...proposal.rows[0], areaFraction: null }] }, siteId, requestId), null);
  assert.equal(readAssistantCropProposal({ ...proposal, rows: [{ ...proposal.rows[0], sowMonth: 13 }] }, siteId, requestId), null);
  assert.equal(readAssistantCropProposal({ ...proposal, geometryHash: 'unknown' }, siteId, requestId), null);
  assert.equal(cropProposalClaimId({ claimId: 'f'.repeat(64) }), 'f'.repeat(64));
  assert.equal(cropProposalClaimId({ claimId: 'public' }), null);
});

test('a valid proposal appends annual sowings without replacing other plantings or settings', () => {
  const before = JSON.stringify(book);
  const prepared = prepareAssistantCropProposal(proposal, book, [bed], now);
  assert.equal(prepared.status, 'ready');
  if (prepared.status !== 'ready') return;
  assert.equal(JSON.stringify(book), before);
  assert.deepEqual(prepared.book.plantings, [...book.plantings,
    { id: 'assistant-' + requestId + '-0', bedId: bed.id, cropKey, sowMonth }]);
  assert.deepEqual(prepared.book.sowingCalendarChoices, book.sowingCalendarChoices);
  assert.deepEqual(prepareAssistantCropProposal(proposal, prepared.book, [bed], now), { status: 'held', reason: 'duplicate' });
});

test('the review holds missing beds, oversubscribed beds and timing the catalogue cannot verify', () => {
  assert.deepEqual(prepareAssistantCropProposal(proposal, book, [], now), { status: 'held', reason: 'bed' });
  const sameBed = { ...proposal.rows[0], areaFraction: 0.6 };
  assert.deepEqual(prepareAssistantCropProposal({ ...proposal, rows: [sameBed] },
    book, [{ ...bed, kind: 'plot' }], now), { status: 'held', reason: 'bed' });
  const occupying = { ...book, plantings: [{ id: 'existing-plan', bedId: bed.id, cropKey: 'beetroot', sowMonth, areaFraction: 0.5 }] };
  assert.deepEqual(prepareAssistantCropProposal({ ...proposal, rows: [sameBed] }, occupying, [bed], now),
    { status: 'held', reason: 'overlap' });
  assert.equal(prepareAssistantCropProposal({ ...proposal, rows: [{ ...sameBed, areaFraction: 0.5 }] }, occupying, [bed], now).status, 'ready');
  const unknown = { ...occupying, plantings: [{ ...occupying.plantings[0], cropKey: 'unknown-crop' }] };
  assert.deepEqual(prepareAssistantCropProposal(proposal, unknown, [bed], now), { status: 'held', reason: 'unverified' });
  const hasUncitedWindow = CROPS.find(crop => hasVerifiedSchedule(crop) && !FROST_FREE_CALENDAR_CITED.has(crop.key)
    && sowMarksForPattern(crop.key, 'all-year').includes('B'));
  assert.ok(hasUncitedWindow);
  const month = sowMarksForPattern(hasUncitedWindow.key, 'all-year').indexOf('B') + 1;
  assert.deepEqual(prepareAssistantCropProposal({ ...proposal, calendar: 'all-year',
    rows: [{ ...proposal.rows[0], cropKey: hasUncitedWindow.key, sowMonth: month }] }, book, [bed], now),
  { status: 'held', reason: 'calendar' });
});

test('a successful HTTP response alone does not confirm the remote save status', () => {
  const receipt = { requestId, siteId, source: 'device-reported', savedRows: 1, status: 'saved' };
  assert.equal(cropProposalFinishConfirmed(receipt, proposal, true), true);
  assert.equal(cropProposalFinishConfirmed({ ...receipt, savedRows: 0, status: 'failed' }, proposal, false), true);
  assert.equal(cropProposalFinishConfirmed({ ...receipt, savedRows: 0 }, proposal, true), false);
  assert.equal(cropProposalFinishConfirmed({ ...receipt, siteId: otherSite }, proposal, true), false);
  assert.equal(cropProposalFinishConfirmed({ ...receipt, source: 'unverified' }, proposal, true), false);
});

class FixtureStorage {
  getItem(key: string) { return (this as unknown as Record<string, string>)[key] ?? null; }
  setItem(key: string, value: string) { Object.defineProperty(this, key, { configurable: true, enumerable: true, value, writable: true }); }
  removeItem(key: string) { Reflect.deleteProperty(this, key); }
}

test('the browser uses leased planner storage and refuses ambiguous drawing beds', async () => {
  const localStorage = new FixtureStorage(), sessionStorage = new FixtureStorage();
  const window = Object.assign(new EventTarget(), { localStorage, sessionStorage });
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  for (const [key, value] of Object.entries({ window, localStorage, sessionStorage })) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  bindMountedAccountLocalStorageUid(owner);
  try {
    await initialiseCropPlanFixture();
    const canvas = {
      siteId, step: 'base', updatedAt: now.toISOString(), lines: [], zones: [],
      frame: { centerLat: -30, centerLng: 31, zoom: 18, imgW: 960, imgH: 640, mPerPx: 0.1 },
      items: [{ id: bed.id, defId: 'veg_bed', x: 0.2, y: 0.3, label: bed.label, wM: 2, hM: 4 }],
    };
    const key = accountLocalStorageKey('imbewu_design_canvas_' + siteId, owner);
    localStorage.setItem(key, JSON.stringify(canvas));
    const drawing = readCropProposalDrawing(siteId, owner, new Set([bed.id]));
    assert.ok(drawing);
    assert.equal(drawing.beds[0].id, bed.id);
    assert.equal(drawing.beds[0].areaM2, bed.areaM2);
    const expectedGeometry = canonicalJson([canvas.frame, canvas.items, canvas.lines, canvas.zones, {}]);
    assert.equal(await cropProposalGeometryHash(drawing.geometry), createHash('sha256').update(expectedGeometry).digest('hex'));
    assert.equal(readCropProposalDrawing(siteId, 'different-owner', new Set([bed.id])), null);
    const otherKey = accountLocalStorageKey('imbewu_design_canvas_' + otherSite, owner);
    localStorage.setItem(otherKey, JSON.stringify({ ...canvas, siteId: otherSite }));
    assert.equal(readCropProposalDrawing(siteId, owner, new Set([bed.id])), null);
    localStorage.removeItem(otherKey);
    localStorage.setItem(key, JSON.stringify({ ...canvas, zones: [{ id: bed.id }] }));
    assert.equal(readCropProposalDrawing(siteId, owner, new Set([bed.id])), null);

    const loaded = loadCropPlanWithWriteAdmission();
    const prepared = prepareAssistantCropProposal(proposal, loaded.book, drawing.beds, now);
    assert.equal(prepared.status, 'ready');
    if (prepared.status !== 'ready') return;
    assert.equal(saveCropPlanWithReceipt(prepared.book, { writeIsCurrent: () => false }).saved, false);
    assert.equal(cropPlanWriteToken(), loaded.token);
    const receipt = saveCropPlanWithReceipt(prepared.book, { writeIsCurrent: () => cropPlanWriteToken() === loaded.token });
    assert.equal(receipt.saved, true);
    assert.deepEqual(loadCropPlanWithWriteAdmission().book, prepared.book);
  } finally {
    releaseCropPlanFixture();
    bindMountedAccountLocalStorageUid(null);
    for (const key of ['window', 'localStorage', 'sessionStorage']) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test('opening the proposal only reviews it and a changed plan after claim cannot write', async () => {
  const url = new URL('../components/crops/AssistantCropProposalReview.tsx', import.meta.url).href;
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL !== url) return next(specifier, context);
      const stubs: Record<string, string> = {
        '@/lib/auth': 'export const useAuth = () => ({user: globalThis.__cropProposalActor, loading: false});',
        '@/lib/firebase/init': 'export const getFirebase = () => ({auth:{currentUser:globalThis.__cropProposalActor}});',
        '@/lib/account-local-storage': 'export const activeAccountUid = () => globalThis.__cropProposalActor.uid;',
        '@/lib/sample-mode': 'export const isSampleMode = () => false;',
      };
      return stubs[specifier] ? { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(stubs[specifier]) }
        : next(specifier, context);
    },
    load(source, context, next) {
      return source === url ? { shortCircuit: true, format: 'module', source: ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
      }).outputText } : next(source, context);
    },
  });
  const location = { pathname: '/facilitator/crops', hash: '#cropProposal=' + requestId, search: '?canvasSite=' + encodeURIComponent(siteId) };
  const window = Object.assign(new EventTarget(), { location, history: { replaceState() { location.hash = ''; } } });
  const geometry = 'fixture geometry';
  const review = { ...proposal, geometryHash: await cropProposalGeometryHash(geometry), expiresAt: Date.now() + 60_000 };
  const calls: Record<string, unknown>[] = [];
  let releaseClaim!: (response: Response) => void;
  let markClaim!: () => void;
  let markFinish!: () => void;
  const claimSeen = new Promise<void>(resolve => { markClaim = resolve; });
  const finished = new Promise<void>(resolve => { markFinish = resolve; });
  let valid = true, commits = 0;
  const globals = {
    window, __cropProposalActor: { uid: owner, getIdToken: async () => 'synthetic-token' },
    fetch: async (target: unknown, options: RequestInit) => {
      assert.equal(target, '/api/assistant/crop-proposals');
      assert.equal(new Headers(options.headers).get('Authorization'), 'Bearer synthetic-token');
      const body = JSON.parse(String(options.body));
      calls.push(body);
      if (body.action === 'review') return Response.json(review);
      if (body.action === 'claim') return new Promise<Response>(resolve => { releaseClaim = resolve; markClaim(); });
      markFinish();
      return Response.json({ requestId, siteId, source: 'device-reported', savedRows: 0, status: 'failed' });
    },
  };
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, value });
  let rendered: ReactTestRenderer | undefined;
  const content = (node: ReactTestInstance | string): string => typeof node === 'string' ? node : node.children.map(content).join('');
  try {
    const { default: Review } = await import('../components/crops/AssistantCropProposalReview.tsx');
    await act(async () => {
      rendered = create(React.createElement(Review, { siteId, beds: [bed],
        prepare: () => ({ geometry, isCurrent: () => valid, commit: () => { commits += 1; return true; } }) }));
    });
    assert.ok(rendered);
    assert.deepEqual(calls, [{ action: 'review', siteId, requestId }]);
    assert.match(content(rendered.root), /Carrots.*East bed/);
    const save = rendered.root.findAllByType('button').find(node => content(node) === 'Save plantings to my plan');
    assert.ok(save);
    await act(async () => { save.props.onClick(); await claimSeen; });
    valid = false;
    await act(async () => {
      releaseClaim(Response.json({ ...review, claimId: 'd'.repeat(64) }));
      await finished;
    });
    assert.equal(commits, 0);
    assert.deepEqual(calls.slice(1), [{ action: 'claim', siteId, requestId },
      { action: 'finish', siteId, requestId, claimId: 'd'.repeat(64), status: 'failed' }]);
    assert.match(content(rendered.root), /could not be saved/);
  } finally {
    if (rendered) act(() => rendered?.unmount());
    hooks.deregister();
    for (const key of Object.keys(globals)) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
