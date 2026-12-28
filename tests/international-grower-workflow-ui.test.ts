import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import ts from 'typescript';
import { CROPS } from '../lib/crop-catalog.ts';
import { buildDemoDesignCanvasState } from '../lib/demo-farm.ts';
import { bedsFromDesignCanvas } from '../lib/design-beds-bridge.ts';
import { buildGreenHorizonCropPlan, buildGreenHorizonLettuceTarget, buildGreenHorizonPlanningDraft, buildGreenHorizonStorageSeeds } from '../lib/green-horizon-demo.ts';
import { buildRivierUitsigCropPlan, buildRivierUitsigPlanningDraft } from '../lib/rivier-uitsig-demo.ts';
import { buildRivierUitsigStorageSeeds, RIVIER_UITSIG_SITE_ID } from '../lib/rivier-uitsig-layout.ts';
import type { CropPlanState, HarvestTarget } from '../lib/crop-plan.ts';
import type { GrowerPlanningProfile, GrowerInput } from '../lib/international/grower-planning.ts';
import { inspectGrowerWorkflowSource, fingerprintGrowerWorkflowSource } from '../lib/international/grower-workflow-source.ts';
import { assembleGrowerWorkflowReview, prepareGrowerWorkflowAcceptance, type GrowerWorkflowDraft, type GrowerWorkflowReview } from '../lib/international/grower-workflow.ts';
import type { GrowerAutoPlanPanelProps } from '../components/crops/GrowerAutoPlanPanel.tsx';
import type { useGrowerOperations } from '../components/crops/useGrowerOperations.ts';
import type { GardenHarvestDay, GardenLinkedHarvest, GardenReportRead } from '../lib/international/projects/garden-report-source.ts';
import { projectBuyerFulfilment, type BuyerFulfilmentEntry, type CheckedFulfilmentSource } from '../lib/international/buyer-fulfilment.ts';
import { dailyBuyerWindows, type DailyBuyerEvidence } from '../lib/international/daily-garden-handover.ts';
import { buildDailyHandoverPrint } from '../lib/international/daily-handover-print.ts';
import type { BuyerSaleRead } from '../lib/db/cycle-harvest.ts';
import { projectHarvestAllocations } from '../lib/international/harvest-allocations.ts';
import { SAMPLE_MODE_EVENT } from '../lib/sample-mode.ts';

// Daily handover and the planner now import the sharing control. Load its
// real TSX in these signed-out fixtures so a broken named import still fails.
const shareUrl = new URL('../components/assistant/AssistantDeviceShare.tsx', import.meta.url).href;
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (context.parentURL === shareUrl && specifier === '@/lib/auth') return {
    shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent('export const useAuth = () => ({user:null,loading:false});'),
  };
  if (specifier === './auth' && context.parentURL?.endsWith('/lib/use-role-navigation.ts')) return {
    shortCircuit: true, url: 'data:text/javascript,export%20function%20useAuth()%7Breturn%20%7Brole:null%7D%7D',
  };
  return next(specifier, context);
}, load(url, context, next) {
  if (url.endsWith('/RivierSeason.module.css')) return { format: 'module', shortCircuit: true, source: 'export default {}' };
  if (url === shareUrl || /\/components\/crops\/(GrowerAutoPlanPanel|GreenHorizonProductionPlan|RivierSeason|GrowerWeeklyProduction|GrowerWeeklyRecords|GrowerDailyHandover|BuyerFulfilmentPanel)\.tsx$/.test(url)) return { format: 'module', shortCircuit: true,
    source: ts.transpileModule(readFileSync(new URL(url), 'utf8'), { compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX,
    } }).outputText };
  return next(url, context);
} });
const { default: Panel } = await import('../components/crops/GrowerAutoPlanPanel.tsx');
const { default: Season } = await import('../components/crops/RivierSeason.tsx');
const { default: ProductionPlan } = await import('../components/crops/GreenHorizonProductionPlan.tsx');
const { default: WeeklyRecords } = await import('../components/crops/GrowerWeeklyRecords.tsx');
const { default: BuyerFulfilment } = await import('../components/crops/BuyerFulfilmentPanel.tsx');
const { default: DailyHandover } = await import('../components/crops/GrowerDailyHandover.tsx');
after(() => hooks.deregister());

test('buyer print waits for the new harvest read and admits an explicitly unavailable result', async () => {
  const target = buildGreenHorizonLettuceTarget();
  const reads: ((value: GardenReportRead | null) => void)[] = [];
  let saleReads = 0;
  let releases = 0;
  const harvest: GardenReportRead = {
    records: { siteId: target.siteId, siteLabel: 'Fixture garden', sample: false, harvest: [], notes: [], incomplete: false },
    notesHeld: false, isCurrent: () => true, checkCurrent: async () => true,
    release() { releases++; }, readLinkedHarvestSources: async () => [], readLinkedHarvestDetail: async () => null,
    readLinkedHarvestDay: async () => null,
  };
  const operations = {
    status: 'ready', book: { harvestTargets: [target] }, gardenRevision: 1, isCurrent: () => true,
    readGardenReport: () => new Promise<GardenReportRead | null>(resolve => reads.push(resolve)),
    readBuyerSales: async () => { saleReads++; return null; },
  } as unknown as ReturnType<typeof useGrowerOperations>;
  let screen!: ReactTestRenderer;
  const button = (label: string) => {
    const match = screen.root.findAllByType('button').find(node => text(node).trim() === label);
    assert.ok(match);
    return match;
  };
  const print = () => button('Download weekly work and buyer summary');
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const previousSelf = Object.getOwnPropertyDescriptor(globalThis, 'self');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() });
  Object.defineProperty(globalThis, 'self', { configurable: true, value: globalThis });
  try {
    await act(async () => {
      screen = create(React.createElement(WeeklyRecords, {
        siteId: target.siteId, operations,
        fulfilment: { targetSiteId: target.siteId, targets: [target], save: { context: null, onSave: () => false as const }, beds: [], cycles: [] },
      }));
    });
    assert.equal(reads.length, 1);
    assert.equal(saleReads, 0);
    assert.equal(print().props.disabled, true);
    await act(async () => reads[0](harvest));
    assert.equal(saleReads, 1);
    assert.equal(print().props.disabled, false);
    await act(async () => button('Check harvest and sales').props.onClick());
    assert.equal(reads.length, 2);
    assert.equal(releases, 1);
    assert.equal(saleReads, 1);
    assert.equal(print().props.disabled, true);
    assert.match(text(screen.root), /Checking linked harvests/);
    await act(async () => reads[1](null));
    assert.equal(saleReads, 2);
    assert.equal(print().props.disabled, false);
    assert.match(text(screen.root), /Linked harvest quantity is unknown/);
  } finally {
    if (screen) act(() => screen.unmount());
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (previousSelf) Object.defineProperty(globalThis, 'self', previousSelf);
    else Reflect.deleteProperty(globalThis, 'self');
  }
});

function harvestTraceFixture() {
  const first = buildGreenHorizonLettuceTarget();
  const mappedSiteId = first.siteId;
  const orderSiteId = 'legacy-site-key-for-the-same-garden';
  const pickDate = first.window.start;
  const detail: GardenLinkedHarvest = {
    link: { version: 1, scope: { kind: 'mapped-site', siteId: mappedSiteId },
      eventKind: 'first-pick', plannedDate: pickDate, plantingId: 'private-cycle', bedId: 'a1' },
    cropKey: 'lettuce',
    record: { recordId: 'starting-pick', observedOn: pickDate, recordedOn: '2026-11-03', quantity: 6, unit: 'kg' },
  };
  const source: CheckedFulfilmentSource = { kind: 'harvest', id: detail.record.recordId, canonicalId: detail.record.recordId,
    fingerprint: 'a'.repeat(64), sourceOn: pickDate, cropKey: 'lettuce', siteId: mappedSiteId, unit: 'kg', quantity: 6 };
  const allocation = (quantity: number): BuyerFulfilmentEntry => ({
    ...first.window, kind: 'harvest-allocation', sourceId: source.id, sourceFingerprint: source.fingerprint,
    on: '2026-11-04', quantity, unit: 'kg',
  });
  const orders = (boxes: number, kitchen: number) => [
    { ...first, siteId: orderSiteId, outlet: 'Veg boxes', fulfilment: [allocation(boxes), { ...allocation(3), kind: 'delivery' as const }] },
    { ...first, id: 'kitchen', siteId: orderSiteId, outlet: 'Kitchen', fulfilment: [allocation(kitchen)] },
  ];
  return { detail, source, orders, mappedSiteId, orderSiteId };
}

test('daily buyers use the explicit entry dates, exact windows and whole-book source checks', () => {
  const { source, orders, mappedSiteId, orderSiteId } = harvestTraceFixture();
  const sale: CheckedFulfilmentSource = { ...source, kind: 'sale', siteId: null, sourceOn: '2026-11-06' };
  const targets = orders(2, 3).map(target => ({ ...target, fulfilment: target.fulfilment.map(entry =>
    entry.kind === 'delivery' ? { ...entry, quantity: 0 } : entry) }));
  const evidence = (rows = targets, sources = [source, sale]) => ({
    targetSiteId: orderSiteId, targets: rows, salesComplete: true, allocationsComplete: true,
    lines: projectBuyerFulfilment(rows.map(target => ({ ...target, mappedSiteId })), sources, '2026-11-30'),
  });
  const [window] = dailyBuyerWindows(evidence(), '2026-11-04');
  assert.equal(window.endExclusive, '2026-11-09');
  assert.deepEqual(window.orders.map(order => [order.buyer, order.allocations[0].status, order.allocations[0].entry.quantity]),
    [['Kitchen', 'checked', 3], ['Veg boxes', 'checked', 2]]);
  assert.equal(window.orders[1].handovers[0].entry.quantity, 0);
  assert.equal(window.orders[1].handovers[0].status, 'checked');
  assert.equal(dailyBuyerWindows(evidence(), '2026-11-06')[0].orders[1].handovers.length, 0);
  assert.deepEqual(dailyBuyerWindows(evidence(), '2026-11-09'), []);
  assert.deepEqual(dailyBuyerWindows(evidence(), '2026-11-01'), []);
  assert.deepEqual(dailyBuyerWindows(evidence(), '2026-02-30'), []);
  const shared = evidence(orders(2, 5), [source]);
  const held = dailyBuyerWindows(shared, '2026-11-04')[0].orders;
  assert.ok(held.every(order => order.allocations[0].status === 'held'));
  assert.equal(held[1].handovers[0].status, 'held');
  assert.deepEqual(dailyBuyerWindows({ ...shared, targetSiteId: 'other-garden' }, '2026-11-04'), []);

  const print = (windows: ReturnType<typeof dailyBuyerWindows>) => buildDailyHandoverPrint({
    site: 'Sample <garden>', day: '2026-11-04',
    plan: { siteId: mappedSiteId, beds: [], cycles: [], practice: true, incomplete: true },
    picking: [], harvest: null, buyers: { windows, salesComplete: false, allocationsComplete: false },
  });
  const checkedPrint = print([window]);
  assert.match(checkedPrint, /Sample &lt;garden&gt;.*2026-11-04.*UTC/);
  assert.match(checkedPrint, /DEMO · Daily harvest and buyer handover/);
  assert.match(checkedPrint, /2026-11-02 to 2026-11-08/);
  assert.match(checkedPrint, /<td>2 kg<\/td><td>0 kg<\/td>/);
  assert.match(checkedPrint, /Linked harvest for this day is unknown/);
  assert.match(checkedPrint, /Delivery status applies to the whole request window/);
  const partialPrint = print(dailyBuyerWindows(shared, '2026-11-04'));
  assert.match(partialPrint, /<td>Needs review<\/td><td>Needs review<\/td>/);
  assert.doesNotMatch(partialPrint, /<td>5 kg<\/td>|<td>0 kg<\/td>|a{64}/);
});

test('printable day downloads a checked partial snapshot and cancels if the day changes during a recheck', async ({ mock }) => {
  const { detail, mappedSiteId } = harvestTraceFixture();
  const settledDay = '2026-11-03';
  const zero = { ...detail, record: { ...detail.record, observedOn: settledDay, quantity: 0 } };
  const receipt: GardenReportRead = {
    records: { siteId: mappedSiteId, siteLabel: 'Sample garden', sample: false, harvest: [], notes: [], incomplete: false },
    notesHeld: false, isCurrent: () => true, checkCurrent: async () => true, release() {},
    readLinkedHarvestSources: async () => [], readLinkedHarvestDetail: async () => null,
    readLinkedHarvestDay: async day => ({ rows: day === settledDay ? [zero] : [], incomplete: true }),
  };
  let recheck: ((ok: boolean) => void) | null = null;
  let waitForPlan = false;
  const checkPlan = () => waitForPlan ? new Promise<boolean>(resolve => { recheck = resolve; }) : Promise.resolve(true);
  const plan = { siteId: mappedSiteId, beds: [{ id: 'a1', label: 'Mapped bed A1', areaM2: 10 }], cycles: [],
    practice: false, incomplete: false };
  const savedDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const downloads: string[] = [];
  const files: Blob[] = [];
  mock.method(URL, 'createObjectURL', (file: Blob) => { files.push(file); return 'blob:daily-handover'; });
  mock.method(URL, 'revokeObjectURL', () => {});
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    createElement() { return { download: '', click() { downloads.push(this.download); }, remove() {} }; },
    body: { appendChild() {} },
  } });
  let screen!: ReactTestRenderer;
  try {
    await act(async () => { screen = create(React.createElement(DailyHandover, {
      plan, harvest: receipt, checkingHarvest: false, buyers: null, checkPlan,
    })); });
    const changeDate = (value: string) => screen.root.findByType('input').props.onChange({ currentTarget: { value } });
    const download = () => screen.root.findAllByType('button').find(node => text(node) === 'Download printable day')!;
    await act(async () => changeDate(settledDay));
    assert.equal(download().props.disabled, false);
    await act(async () => download().props.onClick());
    assert.deepEqual(downloads, ['daily-handover-2026-11-03.html']);
    const output = await files[0].text();
    assert.match(output, /Sample garden.*2026-11-03.*UTC/);
    assert.match(output, /<td>0 kg<\/td>/);
    assert.match(output, /Some linked harvests could not be checked/);
    assert.match(output, /Buyer orders and handovers could not be checked/);
    assert.match(text(screen.root), /Daily handover downloaded/);

    waitForPlan = true;
    let downloadPending!: Promise<void>;
    await act(async () => { downloadPending = download().props.onClick(); });
    assert.ok(recheck);
    assert.equal(download().props.disabled, true);
    await act(async () => changeDate('2026-11-04'));
    await act(async () => { (recheck as ((ok: boolean) => void) | null)?.(true); await downloadPending; });
    assert.equal(downloads.length, 1);
    assert.equal(files.length, 1);
    assert.doesNotMatch(text(screen.root), /Daily handover downloaded/);
  } finally {
    if (screen) await act(async () => screen.unmount());
    if (savedDocument) Object.defineProperty(globalThis, 'document', savedDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});

test('daily harvest hides a prior date and unverified garden while retaining a checked zero', async () => {
  const { detail, mappedSiteId } = harvestTraceFixture();
  const reads = new Map<string, (value: GardenHarvestDay | null) => void>();
  const receipt: GardenReportRead = {
    records: { siteId: mappedSiteId, siteLabel: 'Sample garden', sample: false, harvest: [], notes: [], incomplete: false },
    notesHeld: false, isCurrent: () => true, checkCurrent: async () => true, release() {},
    readLinkedHarvestSources: async () => [], readLinkedHarvestDetail: async () => null,
    readLinkedHarvestDay: date => new Promise(resolve => reads.set(date, resolve)),
  };
  const checkPlan = async () => true;
  const view = (siteId = mappedSiteId) => React.createElement(DailyHandover, {
    plan: { siteId, beds: [{ id: 'a1', label: 'Mapped bed A1', areaM2: 10 }], cycles: [], practice: false, incomplete: false },
    harvest: receipt, checkingHarvest: false, buyers: null, checkPlan,
  });
  let screen!: ReactTestRenderer;
  try {
    await act(async () => { screen = create(view()); });
    const changeDate = (value: string) => screen.root.findByType('input').props.onChange({ currentTarget: { value } });
    await act(async () => changeDate('2026-11-02'));
    await act(async () => changeDate('2026-11-03'));
    await act(async () => reads.get('2026-11-02')!({ rows: [detail], incomplete: false }));
    assert.doesNotMatch(text(screen.root), /6 kg recorded/);
    await act(async () => reads.get('2026-11-03')!({ rows: [{ ...detail,
      record: { ...detail.record, observedOn: '2026-11-03', quantity: 0 } }], incomplete: true }));
    assert.match(text(screen.root), /Mapped bed A1.*Lettuce/);
    assert.match(text(screen.root), /0 kg recorded/);
    assert.match(text(screen.root), /Some linked harvests could not be checked/);
    await act(async () => screen.update(view('other-garden')));
    assert.doesNotMatch(text(screen.root), /0 kg recorded|Sample garden/);
    assert.match(text(screen.root), /Linked harvest for this day is unknown/);
  } finally {
    if (screen) await act(async () => screen.unmount());
  }
});

test('daily buyer lines recheck harvest, sale and plan evidence without carrying old checked quantities across dates', async () => {
  const { detail, source, orders, mappedSiteId, orderSiteId } = harvestTraceFixture();
  const targets = orders(2, 3);
  let harvestCurrent = true;
  let salesCurrent = true;
  let planCurrent = true;
  const sale: CheckedFulfilmentSource = { ...source, kind: 'sale', siteId: null };
  const sales: BuyerSaleRead = { sources: [sale], isCurrent: () => true, incomplete: false, checkCurrent: async () => salesCurrent };
  const receipt: GardenReportRead = {
    records: { siteId: mappedSiteId, siteLabel: 'Sample garden', sample: false, harvest: [detail.record], notes: [], incomplete: false },
    notesHeld: false, isCurrent: () => true, checkCurrent: async () => harvestCurrent, release() {},
    readLinkedHarvestSources: async () => [source], readLinkedHarvestDetail: async () => detail,
    readLinkedHarvestDay: async day => harvestCurrent ? { rows: day === detail.record.observedOn ? [detail] : [], incomplete: false } : null,
  };
  const operations = {
    status: 'ready', book: { harvestTargets: targets }, gardenRevision: 1, isCurrent: () => true,
    readBuyerSales: async () => sales, checkCurrent: async () => planCurrent,
  } as unknown as ReturnType<typeof useGrowerOperations>;
  const renderDay = (buyers: DailyBuyerEvidence | null, saleReceipt: BuyerSaleRead | null) => React.createElement(DailyHandover, {
    plan: { siteId: mappedSiteId, beds: [], cycles: [], practice: false, incomplete: false },
    harvest: receipt, checkingHarvest: false, buyers, sales: saleReceipt, checkPlan: operations.checkCurrent,
  });
  let screen!: ReactTestRenderer;
  try {
    await act(async () => { screen = create(React.createElement(BuyerFulfilment, {
      siteId: mappedSiteId, targetSiteId: orderSiteId, targets, operations, harvest: receipt,
      save: { context: null, onSave: () => false as const }, practice: false, beds: [], cycles: [],
      checkingHarvest: false, checkRevision: 0, onRecheckHarvest() {}, renderDay,
    })); });
    const changeDate = async (value: string) => act(async () => {
      screen.root.findAllByType('input').find(input => input.props.type === 'date')!.props.onChange({ currentTarget: { value } });
    });
    const content = () => text(screen.root.findByProps({ id: 'daily-harvest-handover' }));
    await changeDate('2026-11-04');
    assert.match(content(), /Checked allocation: 2 kg/);
    assert.match(content(), /Recorded handover: 3 kg/);
    assert.match(content(), /Window delivery status\. Checked delivery is below the request\.Activity on 2026-11-04 \(UTC\)/);
    await changeDate('2026-11-05');
    assert.match(content(), /Window delivery status\. Checked delivery is below the request\.Activity on 2026-11-05 \(UTC\)No handover recorded for this date/);
    assert.doesNotMatch(content(), /Recorded handover:|Checked allocation:/);

    harvestCurrent = false;
    await changeDate('2026-11-04');
    assert.match(content(), /Linked harvest for this day is unknown/);
    assert.match(content(), /Saved allocation needs review/);
    assert.doesNotMatch(content(), /Checked allocation/);
    assert.match(content(), /Recorded handover: 3 kg/);

    salesCurrent = false;
    harvestCurrent = true;
    await changeDate('2026-11-05');
    await changeDate('2026-11-04');
    assert.match(content(), /Checked allocation: 2 kg/);
    assert.match(content(), /Saved handover needs review/);
    assert.doesNotMatch(content(), /Recorded handover/);

    planCurrent = false;
    harvestCurrent = false;
    await changeDate('2026-11-03');
    assert.match(content(), /Buyer orders and handovers could not be checked/);
    assert.doesNotMatch(content(), /Veg boxes|Requested for this window/);
  } finally {
    if (screen) await act(async () => screen.unmount());
  }
});

test('daily handover opens the exact overlapping buyer window and preserves the date on recheck', async () => {
  const weekly = buildGreenHorizonLettuceTarget();
  const short = { ...weekly, id: 'short-window', outlet: 'Short window', window: { ...weekly.window, endExclusive: '2026-11-06' } };
  const targets = [weekly, short];
  const sales = { sources: [], incomplete: true, isCurrent: () => true, checkCurrent: async () => true };
  let reads = 0, focus = 0;
  const disclosure = { open: false, querySelector: () => ({ focus() { focus++; } }) };
  const operations = {
    status: 'ready', book: { harvestTargets: targets }, gardenRevision: 1, isCurrent: () => true,
    readGardenReport: async () => { reads++; return null; },
    readBuyerSales: async () => sales, checkCurrent: async () => true,
  } as unknown as ReturnType<typeof useGrowerOperations>;
  const view = (orders = targets, source = operations, readOnly = false) => React.createElement(WeeklyRecords, {
    siteId: weekly.siteId, operations: source,
    daily: {
      plan: { siteId: weekly.siteId, beds: [], cycles: [], practice: false, incomplete: false }, targetSiteId: weekly.siteId,
    },
    fulfilment: {
      targetSiteId: weekly.siteId, targets: orders, beds: [], cycles: [],
      save: readOnly ? undefined : {
        context: null, onSave() { assert.fail('Navigation and recheck must not write buyer records'); },
      },
    },
  });
  let screen!: ReactTestRenderer;
  const date = () => screen.root.findByProps({ id: 'daily-harvest-handover' }).findByProps({ type: 'date' });
  const review = () => screen.root.findByProps({ 'aria-label': 'Weekly buyer order review' });
  const windowAction = (end: string) => screen.root.findByProps({ 'aria-label': `Review buyer orders from 2026-11-02 to ${end}` });
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const previousSelf = Object.getOwnPropertyDescriptor(globalThis, 'self');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() });
  Object.defineProperty(globalThis, 'self', { configurable: true, value: globalThis });
  try {
    await act(async () => { screen = create(view(), { createNodeMock: element => element.type === 'details' ? disclosure : null }); });
    await act(async () => date().props.onChange({ currentTarget: { value: '2026-11-04' } }));
    await act(async () => windowAction('2026-11-05').props.onClick());
    assert.equal(disclosure.open, true);
    assert.equal(focus, 1);
    assert.match(text(review()), /Short window.*Delivery evidence could not be fully checked/);
    assert.doesNotMatch(text(review()), /Weekly veg boxes/);
    const check = screen.root.findAllByType('button').find(button => text(button) === 'Check harvest and sales');
    assert.ok(check);
    await act(async () => check.props.onClick());
    assert.equal(reads, 2);
    assert.equal(date().props.value, '2026-11-04');
    assert.match(text(review()), /Short window/);
    await act(async () => windowAction('2026-11-08').props.onClick());
    assert.match(text(review()), /Weekly veg boxes/);
    assert.doesNotMatch(text(review()), /Short window/);
    await act(async () => screen.update(view([short], {
      ...operations, gardenRevision: 2, book: { ...operations.book, harvestTargets: [short] },
    } as typeof operations)));
    assert.match(text(review()), /The selected request window is no longer saved/);
    assert.equal(date().props.value, '2026-11-04');
    await act(async () => screen.update(view([short], {
      ...operations, gardenRevision: 3, book: { ...operations.book, harvestTargets: [short] },
      async readBuyerSales() { assert.fail('A worked example must not read buyer sales.'); },
    } as typeof operations, true)));
    await act(async () => windowAction('2026-11-05').props.onClick());
    assert.match(text(review()), /Short window.*Delivery evidence could not be fully checked/);
    assert.equal(screen.root.findAllByProps({ 'aria-label': 'Buyer entry' }).length, 0);
  } finally {
    if (screen) await act(async () => screen.unmount());
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (previousSelf) Object.defineProperty(globalThis, 'self', previousSelf);
    else Reflect.deleteProperty(globalThis, 'self');
  }
});

test('daily no-order fallback distinguishes a checked empty book from rejected saved orders', async () => {
  const target = buildGreenHorizonLettuceTarget();
  const atSite = { plan: { siteId: target.siteId, beds: [], cycles: [], practice: false, incomplete: false }, targetSiteId: target.siteId };
  let reopened = 0;
  const view = (raw: unknown, ready = true) => React.createElement(WeeklyRecords, {
    siteId: target.siteId,
    daily: atSite,
    operations: {
      status: ready ? 'ready' : 'held', book: ready ? { harvestTargets: raw } : null, gardenRevision: 1,
      isCurrent: () => ready, readGardenReport: async () => null, checkCurrent: async () => ready,
      refresh: async () => { reopened++; },
    } as unknown as ReturnType<typeof useGrowerOperations>,
  });
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const previousSelf = Object.getOwnPropertyDescriptor(globalThis, 'self');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() });
  Object.defineProperty(globalThis, 'self', { configurable: true, value: globalThis });
  let screen!: ReactTestRenderer;
  try {
    await act(async () => { screen = create(view([])); });
    await act(async () => screen.root.findByType('input').props.onChange({ currentTarget: { value: target.window.start } }));
    assert.match(text(screen.root), /No saved buyer request windows include this day/);
    await act(async () => screen.update(view([{ ...target, fulfilment: [{ quantity: 3 }] }])));
    assert.doesNotMatch(text(screen.root), /No saved buyer request windows/);
    assert.match(text(screen.root), /Buyer orders and handovers could not be checked/);
    await act(async () => screen.update(view(null, false)));
    const refresh = screen.root.findAllByType('button').find(node => text(node).trim() === 'Refresh day’s records');
    assert.ok(refresh);
    assert.equal(refresh.props.disabled, false);
    await act(async () => refresh.props.onClick());
    assert.equal(reopened, 1);
    await act(async () => screen.update(view([])));
    assert.match(text(screen.root), /No saved buyer request windows include this day/);
  } finally {
    if (screen) await act(async () => screen.unmount());
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (previousSelf) Object.defineProperty(globalThis, 'self', previousSelf);
    else Reflect.deleteProperty(globalThis, 'self');
  }
});

test('one harvest reconciles all orders before showing checked amounts or any buyer name', () => {
  const { detail, source, orders, orderSiteId } = harvestTraceFixture();
  const project = (raw: unknown, sources: readonly CheckedFulfilmentSource[] | null = [source]) =>
    projectHarvestAllocations(detail, sources, raw, orderSiteId, '2026-11-30');

  const reconciled = project(orders(2, 3));
  assert.equal(reconciled.status, 'ready');
  assert.deepEqual(reconciled.rows.map(row => [row.buyer, row.entry.quantity, row.entry.start, row.entry.endExclusive]),
    [['Veg boxes', 2, '2026-11-02', '2026-11-09'], ['Kitchen', 3, '2026-11-02', '2026-11-09']]);
  const explicitZero = project(orders(0, 0));
  assert.equal(explicitZero.status, 'ready');
  assert.deepEqual(explicitZero.rows.map(row => row.entry.quantity), [0, 0]);
  assert.deepEqual(project(undefined), { status: 'ready', rows: [] });
  assert.deepEqual(project(orders(2, 5)), { status: 'held', reason: 'outside-quantity' });
  const [first, second] = orders(2, 3);
  assert.deepEqual(project([first, second, { ...second }]), { status: 'held', reason: 'orders-unavailable' });
  assert.deepEqual(project([first, { ...second, siteId: 'foreign-garden', outlet: 'Private other buyer' }]),
    { status: 'held', reason: 'needs-review' });
  assert.deepEqual(project(orders(2, 3), [{ ...source, fingerprint: 'b'.repeat(64) }]),
    { status: 'held', reason: 'needs-review' });
  assert.deepEqual(project(orders(2, 3), [source, { ...source, id: 'other-copy' }]),
    { status: 'held', reason: 'source-unavailable' });
  assert.deepEqual(project(orders(2, 3), null), { status: 'held', reason: 'source-unavailable' });
});

test('weekly harvest details recheck the selected pick after refresh and withdraw on garden change', async () => {
  const { detail, source, orders, mappedSiteId } = harvestTraceFixture();
  detail.record.quantity = 6.123456789012345;
  const targets = orders(2.1234567890123457, 3).map(order => ({ ...order, siteId: mappedSiteId }));
  let finish: ((result: GardenLinkedHarvest | null) => void) | null = null;
  const receipt: GardenReportRead = {
    records: { siteId: mappedSiteId, siteLabel: 'Sample', sample: false, harvest: [detail.record], notes: [], incomplete: false },
    notesHeld: false, isCurrent: () => true, checkCurrent: async () => true,
    release() {}, readLinkedHarvestSources: async () => [{ ...source, quantity: detail.record.quantity }],
    readLinkedHarvestDetail: () => new Promise(resolve => { finish = resolve; }),
    readLinkedHarvestDay: async () => null,
  };
  const operations = {
    status: 'ready', book: { harvestTargets: targets }, gardenRevision: 1, isCurrent: () => true,
    readGardenReport: async (id: string) => id === mappedSiteId ? receipt : null,
  } as unknown as ReturnType<typeof useGrowerOperations>;
  const view = (siteId = mappedSiteId, sourceOperations = operations) =>
    React.createElement(WeeklyRecords, { siteId, operations: sourceOperations });
  const accessible = (screen: ReactTestRenderer, label: string) =>
    screen.root.findAllByType('button').find(node => text(node).trim() === label);
  let screen!: ReactTestRenderer;
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const previousSelf = Object.getOwnPropertyDescriptor(globalThis, 'self');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() });
  Object.defineProperty(globalThis, 'self', { configurable: true, value: globalThis });
  try {
    await act(async () => { screen = create(view()); });
    await act(async () => accessible(screen, 'View harvest details')?.props.onClick());
    assert.match(text(screen.root), /Checking harvest details/);
    await act(async () => finish?.(detail));
    const region = screen.root.findByProps({ 'aria-label': 'Harvest details' });
    assert.match(text(region), /Recorded harvest · 6\.123456789012345 kgPicked · 2026-11-02Entered · 2026-11-03/);
    assert.match(text(region), /a1 · Lettuce · planned first pick 2026-11-02/);
    assert.match(text(region), /Veg boxes · 2\.1234567890123457 kgAllocated 2026-11-04Order window 2026-11-02 to before 2026-11-09/);
    assert.match(text(region), /Kitchen · 3 kg/);
    assert.doesNotMatch(text(region), /delivery|completed|stock/i);
    const refreshedReceipt = { ...receipt };
    const refreshed = { ...operations, gardenRevision: 2,
      readGardenReport: async (id: string) => id === mappedSiteId ? refreshedReceipt : null };
    await act(async () => screen.update(view(mappedSiteId, refreshed)));
    assert.match(text(screen.root), /Checking harvest details/);
    assert.doesNotMatch(text(screen.root), /Veg boxes|Kitchen/);
    await act(async () => finish?.(detail));
    assert.match(text(screen.root), /Veg boxes · 2\.1234567890123457 kg/);
    await act(async () => { window.dispatchEvent(new Event(SAMPLE_MODE_EVENT)); });
    assert.doesNotMatch(text(screen.root), /Veg boxes|Kitchen|Hide harvest details/);
    await act(async () => accessible(screen, 'View harvest details')?.props.onClick());
    await act(async () => screen.update(view('another-garden')));
    await act(async () => finish?.(detail));
    assert.doesNotMatch(text(screen.root), /Private other buyer|Veg boxes|Harvest details/);
  } finally {
    if (screen) act(() => screen.unmount());
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (previousSelf) Object.defineProperty(globalThis, 'self', previousSelf);
    else Reflect.deleteProperty(globalThis, 'self');
  }
});

test('weekly order review scopes each delivery to the saved order and exact window', async () => {
  const first = buildGreenHorizonLettuceTarget();
  const sale: CheckedFulfilmentSource = { kind: 'sale', id: 'private-sale-doc', canonicalId: 'private-invoice-line',
    fingerprint: 'a'.repeat(64), cropKey: 'lettuce', siteId: first.siteId, sourceOn: first.window.start,
    unit: 'kg', quantity: 6, recordedBuyer: 'Private ledger buyer' };
  const delivery: BuyerFulfilmentEntry = { ...first.window, kind: 'delivery',
    sourceId: sale.id, sourceFingerprint: sale.fingerprint, on: sale.sourceOn, unit: 'kg', quantity: 3 };
  const box = { ...first, fulfilment: [delivery] };
  const zero = { ...first, id: 'zero-target', outlet: 'Cafe', fulfilment: [{ ...delivery, quantity: 0 }] };
  const market = { id: 'market', siteId: first.siteId, cropKey: 'carrots', outlet: 'Market',
    timing: 'date-window', window: first.window, unit: 'bunches', weeklyQuantity: 6 } satisfies HarvestTarget;
  const partial = { ...first, id: 'partial-week', outlet: 'Short window', window: { ...first.window, endExclusive: '2026-11-06' } };
  const foreign = { ...first, id: 'foreign-target', siteId: 'other-site', outlet: 'Other garden buyer' };
  const targets = [box, zero, market, partial, foreign];
  const operations = {
    status: 'ready', book: { harvestTargets: targets }, gardenRevision: 1, isCurrent: () => true,
    readBuyerSales: async () => ({ sources: [sale], incomplete: false, isCurrent: () => true, checkCurrent: async () => true }),
  } as unknown as ReturnType<typeof useGrowerOperations>;
  const render = (source = operations, siteId = first.siteId) => React.createElement(BuyerFulfilment, {
    siteId, targetSiteId: siteId, targets: targets.filter(target => target.siteId === siteId),
    operations: source, harvest: null, practice: false,
    save: { context: null, onSave() { assert.fail('The review must not write a buyer record'); } },
    beds: [], cycles: [], checkingHarvest: false, checkRevision: 0, onRecheckHarvest() {},
  });
  let screen!: ReactTestRenderer;
  const review = () => screen.root.findByProps({ 'aria-label': 'Weekly buyer order review' });
  const rows = () => review().findByProps({ 'aria-label': 'Buyer orders for review' });
  const showOrders = async (value: string) => {
    const filter = review().findAllByType('select').find(node => node.findAllByType('option')
      .some(option => option.props.value === 'records'));
    assert.ok(filter);
    await act(async () => filter.props.onChange({ target: { value } }));
  };
  try {
    await act(async () => { screen = create(render()); });
    const disclosure = screen.root.findAllByType('details').find(node =>
      node.findAllByType('summary').some(summary => text(summary).trim() === 'Weekly order review'));
    assert.ok(disclosure);
    await act(async () => disclosure.props.onToggle({ currentTarget: { open: true } }));
    assert.match(text(review()), /Requested8 kgChecked delivery3 kgChecked delivery is below the request/);
    assert.match(text(review()), /2026-11-02 · 3 kg · Checked/);
    assert.doesNotMatch(text(review()), /Other garden buyer|Private ledger buyer|private-sale-doc/);
    await showOrders('differences');
    assert.match(text(rows()), /Checked delivery3 kgChecked delivery is below the request/);
    assert.match(text(rows()), /Cafe.*Checked delivery0 kgChecked delivery is zero/);
    assert.doesNotMatch(text(rows()), /Market|Short window|Other garden buyer/);
    await showOrders('records');
    assert.match(text(rows()), /Market.*6 bunchesChecked deliveryUnknown/);
    assert.doesNotMatch(text(rows()), /Cafe|Weekly veg boxes/);
    const week = review().findAllByType('select').find(node => node.props.value === '["2026-11-02","2026-11-09"]');
    assert.ok(week);
    await act(async () => week.props.onChange({ target: { value: '["2026-11-02","2026-11-06"]' } }));
    assert.match(text(rows()), /Short window/);
    assert.doesNotMatch(text(rows()), /3 kg|Weekly veg boxes/);
    await act(async () => week.props.onChange({ target: { value: '["2026-11-02","2026-11-09"]' } }));

    const incomplete = {
      ...operations, gardenRevision: 2,
      readBuyerSales: async () => ({ sources: [sale], incomplete: true, isCurrent: () => true, checkCurrent: async () => true }),
    } as typeof operations;
    await act(async () => screen.update(render(incomplete)));
    assert.match(text(rows()), /Checked delivery3 kgDelivery evidence could not be fully checked/);
    await showOrders('differences');
    assert.match(text(review()), /No buyer orders match this view/);
    await showOrders('records');
    const changed = {
      ...operations, gardenRevision: 3,
      readBuyerSales: async () => ({ sources: [{ ...sale, fingerprint: 'b'.repeat(64) }],
        incomplete: false, isCurrent: () => true, checkCurrent: async () => true }),
    } as typeof operations;
    await act(async () => screen.update(render(changed)));
    assert.match(text(review()), /Checked deliveryUnknownSome saved delivery entries need review/);
    assert.doesNotMatch(text(review()), /Checked delivery is below/);
    await act(async () => screen.update(render(changed, foreign.siteId)));
    assert.match(text(review()), /Other garden buyer/);
    assert.doesNotMatch(text(review()), /Weekly veg boxes|3 kg/);
  } finally {
    if (screen) act(() => screen.unmount());
  }
});

test('weekly fulfilment and its download show exact harvested, allocated and delivered totals', async ({ mock }) => {
  const first = buildGreenHorizonLettuceTarget();
  const sources: CheckedFulfilmentSource[] = (['harvest', 'sale'] as const).flatMap(kind =>
    [0.3, 0.00000000000000001].map((quantity, index): CheckedFulfilmentSource => {
      const id = `${kind}-${index}`;
      return { kind, id, canonicalId: id, fingerprint: 'a'.repeat(64), cropKey: 'lettuce', siteId: first.siteId,
        sourceOn: first.window.start, unit: 'kg', quantity };
    }));
  const target = { ...first, fulfilment: sources.map((source): BuyerFulfilmentEntry => ({
    ...first.window, kind: source.kind === 'harvest' ? 'harvest-allocation' : 'delivery', sourceId: source.id,
    sourceFingerprint: source.fingerprint, on: source.sourceOn, unit: 'kg', quantity: source.quantity,
  })) };
  const harvest: GardenReportRead = {
    records: { siteId: target.siteId, siteLabel: 'Fixture garden', sample: false, harvest: [], notes: [], incomplete: false },
    notesHeld: false, isCurrent: () => true, checkCurrent: async () => true, release() {},
    readLinkedHarvestSources: async () => sources.filter(source => source.kind === 'harvest'),
    readLinkedHarvestDetail: async () => null, readLinkedHarvestDay: async () => null,
  };
  const operations = {
    status: 'ready', book: { harvestTargets: [target] }, gardenRevision: 1, isCurrent: () => true, checkCurrent: async () => true,
    readBuyerSales: async () => ({ sources: sources.filter(source => source.kind === 'sale'), incomplete: false,
      isCurrent: () => true, checkCurrent: async () => true }),
  } as unknown as ReturnType<typeof useGrowerOperations>;
  const files: Blob[] = [];
  mock.method(URL, 'createObjectURL', (file: Blob) => { files.push(file); return 'blob:weekly-buyer-summary'; });
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    createElement: () => ({ click() {}, remove() {} }), body: { appendChild() {} },
  } });
  let screen!: ReactTestRenderer;
  try {
    await act(async () => { screen = create(React.createElement(BuyerFulfilment, {
      siteId: target.siteId, targetSiteId: target.siteId, targets: [target], operations, harvest,
      save: { context: null, onSave: () => false as const }, practice: false, beds: [], cycles: [],
      checkingHarvest: false, checkRevision: 0, onRecheckHarvest() {},
    })); });
    const total = '0.30000000000000001 kg';
    const labels = ['Harvested in this garden', 'Allocated to this order', 'Recorded delivery'];
    const weeklyTotals = screen.root.findAllByType('dl').map(node => text(node));
    for (const label of labels) assert.ok(weeklyTotals.some(value => value.includes(`${label}${total}`)), label);

    const download = screen.root.findAllByType('button').find(node => text(node) === 'Download weekly work and buyer summary');
    assert.ok(download);
    await act(async () => download.props.onClick());
    assert.equal(files.length, 1);
    const html = await files[0].text();
    for (const label of labels) assert.ok(html.includes(`<dt>${label}</dt><dd>${total}</dd>`), label);
  } finally {
    if (screen) await act(async () => screen.unmount());
    if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});

test('packing print cannot release a closed sheet or omit a corrupt saved order', async () => {
  const target = buildGreenHorizonLettuceTarget();
  const details = { open: true };
  let checkCount = 0, prepared = 0, clicked = 0;
  const harvest: GardenReportRead = {
    records: { siteId: target.siteId, siteLabel: 'Fixture garden', sample: false, harvest: [], notes: [], incomplete: false },
    notesHeld: false, isCurrent: () => true, checkCurrent: async () => true,
    release() {}, readLinkedHarvestSources: async () => null, readLinkedHarvestDetail: async () => null,
    readLinkedHarvestDay: async () => null,
  };
  const operations = {
    status: 'ready', book: { harvestTargets: [target] }, gardenRevision: 1, isCurrent: () => true,
    readBuyerSales: async () => ({ sources: [], incomplete: false, isCurrent: () => true, checkCurrent: async () => true }),
    checkCurrent: async () => {
      if (++checkCount === 2) details.open = false;
      return true;
    },
  } as unknown as ReturnType<typeof useGrowerOperations>;
  const props = {
    siteId: target.siteId, targetSiteId: target.siteId, targets: [target], operations,
    harvest, save: { context: null, onSave: () => false as const }, practice: false,
    beds: [], cycles: [], checkingHarvest: false, checkRevision: 0, onRecheckHarvest() {},
  };
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    createElement: () => ({ click: () => clicked++, remove() {} }),
    body: { appendChild: () => prepared++ },
  } });
  let screen!: ReactTestRenderer;
  const download = () => screen.root.findAllByType('button')
    .find(node => text(node).trim() === 'Download printable packing sheet');
  try {
    await act(async () => {
      screen = create(React.createElement(BuyerFulfilment, props), { createNodeMock: element =>
        element.type === 'details' ? details : null });
    });
    const packingDetails = screen.root.findAllByType('details').find(node =>
      node.findAllByType('summary').some(summary => text(summary).trim() === 'Packing and handover sheet'));
    assert.ok(packingDetails);
    await act(async () => packingDetails.props.onToggle({ currentTarget: details }));
    assert.equal(download()?.props.disabled, false);
    assert.match(text(screen.root), /Some harvest or sale evidence is unavailable/);
    await act(async () => download()?.props.onClick());
    assert.equal(checkCount, 2);
    assert.equal(prepared, 1);
    assert.equal(clicked, 0);

    const corrupted = {
      ...operations, book: { harvestTargets: [target, { ...target, siteId: 'other-site' }] },
    } as unknown as ReturnType<typeof useGrowerOperations>;
    await act(async () => screen.update(React.createElement(BuyerFulfilment, { ...props, operations: corrupted })));
    assert.match(text(screen.root), /The saved buyer orders need review before the packing sheet can be prepared/);
    assert.equal(download(), undefined);
    assert.ok(screen.root.findAllByType('button').some(node => text(node).trim() === 'Download weekly work and buyer summary'));
  } finally {
    if (screen) act(() => screen.unmount());
    if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});

test('the example opens with staggered worked cycles, explicit weekly gaps and unresolved sowing dates', () => {
  const { siteId } = buildGreenHorizonLettuceTarget();
  const beds = bedsFromDesignCanvas(JSON.parse(buildGreenHorizonStorageSeeds()[`imbewu_design_canvas_${siteId}`]));
  const plan = buildGreenHorizonCropPlan();
  const original = JSON.stringify(plan);
  const render = () => renderToStaticMarkup(React.createElement(ProductionPlan, { siteId, beds, plan, source: null }));
  const html = render();
  assert.match(html, /Green Horizon production plan/);
  assert.match(html, /8 kg\/week of Lettuce/);
  assert.match(html, /field entry 1 Oct 2026 · pick 2 Nov 2026 – 4 Nov 2026/);
  assert.match(html, /Estimated 11\.52 kg for the cycle/);
  assert.match(html, /A2 · Roots.*Carrots.*Saved sowing month · October/);
  assert.match(html, /B1 · Leafy greens.*Swiss [Cc]hard.*field entry 8 Oct 2026 · pick 9 Nov 2026 – 11 Nov 2026/);
  assert.match(html, /Weekly production and buyer orders/);
  assert.match(html, /Planned 0 bunches \(practice entry\)/);
  assert.match(html, /Planning gap of 12 bunches/);
  assert.match(html, /Quantity gap unknown/);
  assert.match(html, /Available in example/);
  assert.match(html, /Delivery quantity is unknown/);
  assert.match(html, /Some requested dates fall outside this picking window/);
  assert.match(html, /<button[^>]+>Review the practice crop cycle<\/button>/);
  assert.equal(JSON.stringify(plan), original, 'reading Production never accepts a cycle or writes to the sample');
  const { weeklyKg: _weeklyKg, timing: _timing, window, ...targetSeed } = buildGreenHorizonLettuceTarget();
  plan.harvestTargets = [{ ...targetSeed, weeklyQuantity: 4, unit: 'bunches', timing: 'date-window', window }];
  assert.match(render(), /4 bunches\/week of Lettuce/);
  plan.harvestTargets = [{ ...targetSeed, weeklyQuantity: 4, unit: 'bunches', startMonth: '2026-11', endMonth: '2026-12' }];
  assert.match(render(), /4 bunches\/week of Lettuce from 1 Nov 2026 to before 1 Jan 2027/);
  const [seedProfile] = plan.growerPlanningProfiles!;
  plan.growerPlanningProfiles = [{ ...seedProfile, inputs: { ...seedProfile.inputs,
    establishment: own('transplant', 'method'), nurseryDays: own(1, 'days'),
  } }];
  assert.match(render(), /Worked example · field entry 1 Oct 2026/);
  assert.doesNotMatch(render(), /Worked example · sow/);
  plan.harvestTargets = [];
  assert.doesNotMatch(render(), /Worked example|4 bunches\/week/);
});

test('the production overview reads the accepted cycle from the plan after reopening', async () => {
  const { siteId } = buildGreenHorizonLettuceTarget();
  const raw = JSON.parse(buildGreenHorizonStorageSeeds()[`imbewu_design_canvas_${siteId}`]);
  const source = await fingerprintGrowerWorkflowSource(inspectGrowerWorkflowSource({
    kind: 'studio-canvas', sourceId: siteId, raw, sourceRevision: 'green-horizon-reviewed-plan-fixture',
  }));
  assert.equal(source.status, 'ready');
  const book = buildGreenHorizonCropPlan();
  const practice = buildGreenHorizonPlanningDraft();
  const draft = { ...practice, assumptionsConfirmed: true, available: practice.available.map(row => ({ ...row, confirmed: true })) };
  const review = assembleGrowerWorkflowReview({ scope: source.scope, source, book, draft, recordedAt });
  assert.equal(review.status, 'review');
  const accepted = prepareGrowerWorkflowAcceptance({ scope: source.scope, source, book, review,
    binding: { draft, source, recordedAt }, acceptedAt: recordedAt,
    plantingIds: [{ cycleId: review.proposal.cycles[0].cycleId, plantingId: 'accepted-green-horizon-preview' }] });
  assert.equal(accepted.status, 'prepared');
  const html = renderToStaticMarkup(React.createElement(ProductionPlan, { siteId, beds: source.beds, plan: accepted.book, source }));
  assert.match(html, /Saved plan as accepted · field entry 1 Oct 2026 · picking 2 Nov 2026 – 4 Nov 2026/);
  assert.doesNotMatch(html, /Worked example · field entry 1 Oct 2026/);
  assert.match(html, /A1 · Salad greens · 2 Nov 2026 – 4 Nov 2026 · accepted plan/);
});

test('Rivier Uitsig shows two fictional sow and pick cycles on the mapped beds before explicit acceptance', async () => {
  const siteId = RIVIER_UITSIG_SITE_ID;
  const raw = JSON.parse(buildRivierUitsigStorageSeeds()[`imbewu_design_canvas_${siteId}`]);
  const source = await fingerprintGrowerWorkflowSource(inspectGrowerWorkflowSource({
    kind: 'studio-canvas', sourceId: siteId, raw, sourceRevision: 'rivier-uitsig-practice-render-fixture',
  }));
  assert.equal(source.status, 'ready');
  if (source.status !== 'ready') assert.fail('Practice bed geometry must pass the native planner source checks');
  const plan = buildRivierUitsigCropPlan();
  const practice = buildRivierUitsigPlanningDraft();
  const render = (book: CropPlanState) => renderToStaticMarkup(React.createElement(ProductionPlan, {
    siteId, beds: source.beds, plan: book, source, rivierPractice: practice,
  }));
  const first = render(plan);
  assert.match(first, /Rivier Uitsig production plan/);
  assert.match(first, /Play season/);
  assert.match(first, /aria-label="Season date" aria-valuetext="2 Nov"/);
  assert.match(first, /34\.56 kg/);
  assert.match(first, /12 bunches short/);
  assert.match(first, /Planned <b>0 bunches<\/b>/);
  assert.match(first, /Planned <b>—<\/b>/);
  assert.match(first, /Catalogue/);
  assert.match(first, /Bed sheet/);
  assert.match(first, /16 mapped beds · 460\.8 m²/);
  assert.match(first, /14 other mapped beds/);
  assert.match(first, /Crop, sowing and picking dates are unknown/);
  assert.match(first, /Actual harvest, sales and deliveries are unknown/);
  assert.match(first, /Worked example · direct sowing 1 Oct 2026 · pick 2 Nov 2026 – 4 Nov 2026/);
  assert.match(first, /Worked example · direct sowing 8 Oct 2026 · pick 9 Nov 2026 – 11 Nov 2026/);
  assert.match(first, /Estimated 17\.28 kg for the cycle/);
  assert.doesNotMatch(first, /Saved plan as accepted/);
  assert.deepEqual(plan.plantings, [], 'viewing the practice plan does not save an accepted cycle');
  assert.equal(practice.assumptionsConfirmed, false);
  assert.ok(practice.available.every(bed => !bed.confirmed));

  const draft = { ...practice, assumptionsConfirmed: true, available: practice.available.map(row => ({ ...row, confirmed: true })) };
  const review = assembleGrowerWorkflowReview({ scope: source.scope, source, book: plan, draft, recordedAt });
  assert.equal(review.status, 'review');
  if (review.status !== 'review') assert.fail('Both practice cycles must be reviewable');
  assert.deepEqual(review.proposal.cycles.map(cycle => cycle.bedId), [
    'rivier-uitsig-bed-a01', 'rivier-uitsig-bed-b01',
  ]);
  const accepted = prepareGrowerWorkflowAcceptance({ scope: source.scope, source, book: plan, review,
    binding: { draft, source, recordedAt }, acceptedAt: recordedAt,
    plantingIds: review.proposal.cycles.map((cycle, index) => ({ cycleId: cycle.cycleId, plantingId: `rivier-uitsig-practice-${index}` })) });
  assert.equal(accepted.status, 'prepared');
  if (accepted.status !== 'prepared') assert.fail('The confirmed review must prepare both sample cycles for saving');
  const reopened = render(accepted.book);
  assert.equal(reopened.match(/Saved plan as accepted · direct sowing/g)?.length, 2);
  assert.match(reopened, /34\.56 kg/, 'accepted cycles replace the drafts in the chart without double counting');
  assert.doesNotMatch(reopened, /Worked example · direct sowing/);
  assert.match(reopened, /Actual harvest, sales and deliveries are unknown/);
});

// Synthetic review fixtures. These are neither crop instructions nor equipment defaults.
const recordedAt = '2026-11-03T12:00:00.000Z';
const scope = { kind: 'mapped-site' as const, siteId: 'site:0.00000,0.00000' };
const own = <T, U extends string>(value: T, unit: U): GrowerInput<T, U> => ({ state: 'provided', value, unit,
  provenance: { kind: 'grower-estimate', recordedAt } });
const profile: GrowerPlanningProfile = { version: 1, profileId: 'private-profile-id', cropKey: CROPS[0].key, scope, inputs: {
  plantsPerM2: own(1, 'plants/m2'), yieldKgPerM2: own(2, 'kg/m2/cycle'), establishment: own('direct', 'method'),
  nurseryDays: { state: 'missing', reason: 'not-applicable' }, fieldEntryToFirstHarvestDays: own(1, 'days'), pickingDays: own(1, 'days'),
  fieldOccupancyDays: own(2, 'days'), turnaroundDays: own(1, 'days'), allowedEntryMonths: own([2], 'utc-months'),
} };
const target: HarvestTarget = { id: 'private-buyer-target-id', siteId: scope.siteId, cropKey: profile.cropKey,
  weeklyKg: 7, startMonth: '2028-02', endMonth: '2028-02', marketablePercent: 50 };
const canvas = buildDemoDesignCanvasState();
canvas.siteId = scope.siteId; canvas.frame.centerLat = 0; canvas.frame.centerLng = 0;
canvas.items = [{ ...canvas.items.find(item => item.defId === 'veg_bed')!, id: 'private-bed-id', label: 'Fixture bed', wM: 3, hM: 2 }];
canvas.zones = []; canvas.lines = [];
const inspected = await fingerprintGrowerWorkflowSource(inspectGrowerWorkflowSource({ kind: 'studio-canvas', sourceId: scope.siteId,
  raw: canvas, sourceRevision: 'private-fixture-raw-receipt' }));
assert.equal(inspected.status, 'ready');
if (inspected.status !== 'ready') throw Error('The authored fixture source must be valid');
const source = inspected;
const book: CropPlanState = { version: 1, plantings: [], harvestTargets: [target], growerPlanningProfiles: [profile], updatedAt: 1 };
function text(node: ReactTestInstance | string): string { return typeof node === 'string' ? node : node.children.map(child => text(child as ReactTestInstance | string)).join(''); }
function mount() {
  let renderer!: ReactTestRenderer;
  let pending: ((draft: GrowerWorkflowDraft) => Promise<GrowerWorkflowReview>) | null = null;
  const attempts: GrowerWorkflowDraft[] = [];
  const props: GrowerAutoPlanPanelProps = { scope, source, sourceName: 'Synthetic saved garden', sourceIssue: null, checking: false,
    contextRevision: 1, profiles: [profile], targets: [target], targetSiteId: scope.siteId,
    onRefresh: async () => {}, onReview: async draft => {
      attempts.push(structuredClone(draft));
      return pending ? pending(draft) : assembleGrowerWorkflowReview({ scope: props.scope, source: props.source, book, draft, recordedAt });
    } };
  act(() => { renderer = create(React.createElement(Panel, props)); });
  const field = (label: string) => {
    const node = renderer.root.findAllByType('label').find(item => text(item).startsWith(label));
    assert.ok(node, `Missing actual review field: ${label}`);
    return node.findAll(item => item.type === 'input' || item.type === 'select')[0];
  };
  return { props, attempts, get renderer() { return renderer; }, text: () => text(renderer.root), field,
    change(label: string, value: string) { act(() => field(label).props.onChange({ target: { value } })); },
    check(label: string, checked = true) { act(() => field(label).props.onChange({ target: { checked } })); },
    async click(label: string) { const node = renderer.root.findAllByType('button').find(item => text(item) === label); assert.ok(node); await act(async () => { await node.props.onClick(); }); },
    update(values: Partial<GrowerAutoPlanPanelProps>) { Object.assign(props, values); act(() => renderer.update(React.createElement(Panel, props))); },
    defer(callback: typeof pending) { pending = callback; }, dispose() { act(() => renderer.unmount()); } };
}
function fill(screen: ReturnType<typeof mount>) {
  screen.check(`Include ${CROPS[0].name}`);
  assert.equal(screen.field('Growing estimate for this target').props.value, '', 'a matching profile must still be chosen explicitly');
  screen.change('Growing estimate for this target', profile.profileId);
  screen.change('First planning date', '2028-02-01'); screen.change('Planning ends before', '2028-03-01'); screen.change('Search work limit', '1000');
  screen.check(`I confirm availability for ${source.beds[0].label}`); screen.change('Available from', '2028-02-01'); screen.change('Available until', '2028-03-01');
  screen.check('I supply these planning dates and availability as my estimates.');
}

test('practice input loading uses current matching target, estimate and bed without confirming choices', async () => {
  const originalSelf = Object.getOwnPropertyDescriptor(globalThis, 'self');
  Object.defineProperty(globalThis, 'self', { configurable: true, value: globalThis });
  const screen = mount();
  try {
    screen.update({ practiceDraft: {
      planningStart: '2028-02-01', planningEndExclusive: '2028-03-01', maxAssessments: '1000',
      targetProfiles: [{ targetId: target.id, profileId: profile.profileId }],
      available: [{ bedId: source.beds[0].id, start: '2028-02-01', endExclusive: '2028-03-01', confirmed: false }],
      assumptionsConfirmed: false,
    } });
    const load = () => screen.renderer.root.findAllByType('button').find(item => text(item) === 'Load practice inputs');
    assert.equal(load()?.props.disabled, false);
    screen.update({ targets: [] });
    assert.equal(load()?.props.disabled, true);
    await screen.click('Load practice inputs');
    assert.equal(screen.field('First planning date').props.value, '');
    screen.update({ targets: [target], profiles: [{ ...profile, cropKey: 'other-crop' }] });
    assert.equal(load()?.props.disabled, true);
    screen.update({ profiles: [profile] });
    await screen.click('Load practice inputs');
    assert.equal(screen.field('First planning date').props.value, '2028-02-01');
    assert.equal(screen.field('Growing estimate for this target').props.value, profile.profileId);
    assert.equal(screen.field('I confirm availability').props.checked, false);
    assert.equal(screen.field('I supply these planning dates').props.checked, false);
    assert.deepEqual(screen.attempts, []);
  } finally {
    screen.dispose();
    if (originalSelf) Object.defineProperty(globalThis, 'self', originalSelf);
    else Reflect.deleteProperty(globalThis, 'self');
  }
});

// Locate the actual rendered row, so ordinary edits never reuse a callback
// captured before a sibling was inserted or removed.
function intervals(screen: ReturnType<typeof mount>, bedLabel = source.beds[0].label) {
  return screen.renderer.root.findAllByType('label').filter(node => text(node).startsWith(`I confirm availability for ${bedLabel} ·`))
    .map(label => {
      const row = label.parent!;
      return { label, confirm: label.findByType('input'), dates: row.findAllByType('input').filter(node => node.props.type === 'date'),
        remove: row.findByType('button') };
    });
}
function availabilityButton(screen: ReturnType<typeof mount>, bedLabel = source.beds[0].label) {
  const button = screen.renderer.root.findAllByType('button').find(node => node.props['aria-label']?.startsWith(`Add availability interval for ${bedLabel},`));
  assert.ok(button); return button;
}
function addInterval(screen: ReturnType<typeof mount>, bedLabel = source.beds[0].label) {
  act(() => availabilityButton(screen, bedLabel).props.onClick());
}
function dateInterval(screen: ReturnType<typeof mount>, index: number, start: string, end: string, bedLabel = source.beds[0].label) {
  act(() => intervals(screen, bedLabel)[index].dates[0].props.onChange({ target: { value: start } }));
  act(() => intervals(screen, bedLabel)[index].dates[1].props.onChange({ target: { value: end } }));
}
function confirmInterval(screen: ReturnType<typeof mount>, index: number, checked: boolean, bedLabel = source.beds[0].label) {
  act(() => intervals(screen, bedLabel)[index].confirm.props.onChange({ target: { checked } }));
}
function intervalValues(screen: ReturnType<typeof mount>, bedLabel = source.beds[0].label) {
  return intervals(screen, bedLabel).map(row => ({ start: row.dates[0].props.value, endExclusive: row.dates[1].props.value, confirmed: row.confirm.props.checked }));
}

test('recurring buyer-demand decimals stay readable while the reviewed request and calculations remain exact', async () => {
  const screen = mount();
  try {
    const fractionalTarget = { ...target, weeklyKg: 1 };
    screen.update({ targets: [fractionalTarget] });
    let reviewed: GrowerWorkflowReview | undefined, before = '';
    screen.defer(async draft => {
      reviewed = assembleGrowerWorkflowReview({ scope, source, book: { ...book, harvestTargets: [fractionalTarget] }, draft, recordedAt });
      before = JSON.stringify(reviewed);
      return reviewed;
    });
    fill(screen); await screen.click('Review automatic crop plan');
    assert.match(screen.text(), /Buyer demand: ≈4\.143 kg/);
    assert.match(screen.text(), /Gross estimated cycle capacity needed: ≈8\.286 kg/);
    assert.equal(JSON.stringify(reviewed), before, 'formatting must never round the actual request, dates, capacities or proposal');
    assert.doesNotMatch(screen.text(), /4\.142857142857143/);
  } finally { screen.dispose(); }
});

test('automatic own-plan controls start without dates, budgets, profile selections or assumed free beds', async () => {
  const screen = mount(); try {
    for (const input of screen.renderer.root.findAllByType('input')) {
      if (input.props.type === 'checkbox') assert.equal(input.props.checked, false); else assert.equal(input.props.value, '');
    }
    await screen.click('Review automatic crop plan');
    assert.match(screen.text(), /Confirm that you supply these planning dates/);
    assert.equal(screen.attempts.length, 1);
    assert.deepEqual(screen.attempts[0].available, []);
    assert.deepEqual(screen.attempts[0].targetProfiles, []);
    assert.doesNotMatch(screen.text(), /Proposed whole-bed crop cycles/);
  } finally { screen.dispose(); }
});

test('actual buyer/profile/availability choices produce a proposal without writing a crop or promising weekly deliveries', async () => {
  const screen = mount(), before = JSON.stringify(book);
  try {
    fill(screen); await screen.click('Review automatic crop plan');
    assert.match(screen.text(), /Proposed whole-bed crop cycles/);
    assert.match(screen.text(), /Buyer demand: 29 kg/); assert.match(screen.text(), /Gross estimated cycle capacity needed: 58 kg/);
    assert.match(screen.text(), /Weekly delivery quantities remain unverified/);
    assert.match(screen.text(), /12 kg for this whole cycle/);
    assert.match(screen.text(), /No crop cycle has been added to your saved plan/);
    assert.equal(JSON.stringify(book), before);
    assert.equal(screen.renderer.root.findAllByType('button').some(node => /Add .*plan|Accept/.test(text(node))), false);
    for (const hidden of [profile.profileId, target.id, source.sourceKey, source.sourceRevision, source.geometryFingerprint, source.beds[0].id]) assert.equal(screen.text().includes(hidden), false);
  } finally { screen.dispose(); }
});

test('an edited review cannot display a late proposal from the prior controls', async () => {
  const screen = mount(); let complete!: (value: GrowerWorkflowReview) => void;
  try {
    fill(screen); screen.defer(async () => new Promise(resolve => { complete = resolve; }));
    const pending = screen.click('Review automatic crop plan');
    screen.change('Search work limit', '500');
    const draft = screen.attempts[0]; complete(assembleGrowerWorkflowReview({ scope, source, book, draft, recordedAt }));
    await pending; assert.doesNotMatch(screen.text(), /Proposed whole-bed crop cycles|12 kg for this whole cycle/);
  } finally { screen.dispose(); }
});

test('source or account invalidation clears an existing proposal immediately', async () => {
  const screen = mount(); try {
    fill(screen); await screen.click('Review automatic crop plan'); assert.match(screen.text(), /Proposed whole-bed crop cycles/);
    screen.update({ contextRevision: 2, source: null, sourceIssue: 'Current context changed.' });
    assert.doesNotMatch(screen.text(), /Proposed whole-bed crop cycles|12 kg for this whole cycle/);
    const action = screen.renderer.root.findAllByType('button').find(node => text(node) === 'Review automatic crop plan')!;
    assert.equal(action.props.disabled, true);
  } finally { screen.dispose(); }
});

test('two confirmed intervals for one saved bed reach the real planner separately without inferred gap availability', async () => {
  const screen = mount(), before = JSON.stringify(canvas);
  try {
    fill(screen); dateInterval(screen, 0, '2028-02-01', '2028-02-10');
    addInterval(screen);
    assert.deepEqual(intervalValues(screen), [
      { start: '2028-02-01', endExclusive: '2028-02-10', confirmed: true },
      { start: '', endExclusive: '', confirmed: false },
    ]);
    dateInterval(screen, 1, '2028-02-20', '2028-03-01'); confirmInterval(screen, 1, true);
    await screen.click('Review automatic crop plan');
    assert.match(screen.text(), /Proposed whole-bed crop cycles/);
    assert.match(screen.text(), /Gaps are unavailable/);
    assert.match(screen.text(), /end day is outside that interval/);
    assert.match(screen.text(), /Adjacent intervals stay separate/);
    const request = screen.attempts.at(-1)!;
    assert.deepEqual(request.available, [
      { bedId: source.beds[0].id, start: '2028-02-01', endExclusive: '2028-02-10', confirmed: true },
      { bedId: source.beds[0].id, start: '2028-02-20', endExclusive: '2028-03-01', confirmed: true },
    ], 'private row identities must not change the established workflow DTO');
    const actual = assembleGrowerWorkflowReview({ scope, source, book, draft: request, recordedAt });
    assert.equal(actual.status, 'review');
    if (actual.status === 'review') {
      assert.ok(actual.proposal.cycles.length > 0);
      for (const cycle of actual.proposal.cycles) {
        // Compare actual proposal interval fields without supplying a parallel planner.
        assert.ok(request.available.some(window => window.start <= cycle.assessment.schedule.fieldEntryDate
          && cycle.assessment.schedule.nextFieldEntryDate <= window.endExclusive));
      }
    }
    assert.equal(JSON.stringify(canvas), before);
  } finally { screen.dispose(); }
});

test('each interval has associated unique controls and removing one preserves its siblings and other saved beds', async () => {
  const screen = mount();
  try {
    const secondBed = { ...source.beds[0], id: 'private-second-bed', label: 'Second fixture bed' };
    screen.update({ source: { ...source, beds: [...source.beds, secondBed] } });
    fill(screen); addInterval(screen);
    dateInterval(screen, 1, '2028-02-20', '2028-03-01'); confirmInterval(screen, 1, true);
    dateInterval(screen, 0, '2028-02-11', '2028-02-15', secondBed.label);
    confirmInterval(screen, 0, true, secondBed.label);
    const ids: string[] = [];
    for (const bed of [source.beds[0], secondBed]) for (const row of intervals(screen, bed.label)) {
      for (const input of [row.confirm, ...row.dates]) {
        ids.push(input.props.id);
        assert.equal(input.parent!.props.htmlFor, input.props.id);
        assert.match(input.props.type === 'checkbox' ? input.parent!.props.className : input.props.className, /min-h-11/);
      }
      assert.match(row.remove.props.className, /min-h-11/);
      assert.match(row.remove.props['aria-label'], /growing space \d/);
    }
    assert.equal(new Set(ids).size, ids.length);
    assert.match(availabilityButton(screen).props.className, /min-h-11/);
    const secondBefore = intervalValues(screen, secondBed.label);
    dateInterval(screen, 0, '2028-02-02', '2028-02-09');
    assert.deepEqual(intervalValues(screen)[1], { start: '2028-02-20', endExclusive: '2028-03-01', confirmed: true });
    act(() => intervals(screen)[0].remove.props.onClick());
    assert.deepEqual(intervalValues(screen), [{ start: '2028-02-20', endExclusive: '2028-03-01', confirmed: true }]);
    assert.deepEqual(intervalValues(screen, secondBed.label), secondBefore);
    await screen.click('Review automatic crop plan');
    assert.equal(screen.attempts.at(-1)!.available.length, 2);
    assert.equal(screen.attempts.at(-1)!.available.filter(row => row.bedId === secondBed.id).length, 1);
  } finally { screen.dispose(); }
});

test('confirmation is per interval and unconfirming immediately withdraws the displayed proposal without discarding dates', async () => {
  const screen = mount();
  try {
    fill(screen); dateInterval(screen, 0, '2028-02-01', '2028-02-10'); addInterval(screen);
    dateInterval(screen, 1, '2028-02-20', '2028-03-01');
    assert.deepEqual(intervalValues(screen).map(row => row.confirmed), [true, false]);
    confirmInterval(screen, 1, true); await screen.click('Review automatic crop plan');
    assert.match(screen.text(), /Proposed whole-bed crop cycles/);
    confirmInterval(screen, 0, false);
    assert.doesNotMatch(screen.text(), /Proposed whole-bed crop cycles/);
    assert.deepEqual(intervalValues(screen), [
      { start: '2028-02-01', endExclusive: '2028-02-10', confirmed: false },
      { start: '2028-02-20', endExclusive: '2028-03-01', confirmed: true },
    ]);
  } finally { screen.dispose(); }
});

test('removed row callbacks cannot edit a shifted sibling or lend its dates and confirmation to a replacement first row', () => {
  const screen = mount();
  try {
    fill(screen); addInterval(screen); dateInterval(screen, 1, '2028-02-20', '2028-03-01');
    const removed = intervals(screen)[0], edit = removed.dates[0].props.onChange, check = removed.confirm.props.onChange, remove = removed.remove.props.onClick;
    act(() => remove());
    const remaining = intervalValues(screen);
    act(() => { edit({ target: { value: '2028-02-25' } }); check({ target: { checked: true } }); remove(); });
    assert.deepEqual(intervalValues(screen), remaining);
    const last = intervals(screen)[0], lastId = last.confirm.props.id, lastCheck = last.confirm.props.onChange, lastDate = last.dates[0].props.onChange;
    act(() => last.remove.props.onClick());
    assert.notEqual(intervals(screen)[0].confirm.props.id, lastId);
    assert.deepEqual(intervalValues(screen), [{ start: '', endExclusive: '', confirmed: false }]);
    act(() => { lastDate({ target: { value: '2028-02-20' } }); lastCheck({ target: { checked: true } }); });
    assert.deepEqual(intervalValues(screen), [{ start: '', endExclusive: '', confirmed: false }]);
    assert.equal(intervals(screen)[0].remove.props.disabled, true);
    confirmInterval(screen, 0, true);
    assert.deepEqual(intervalValues(screen), [{ start: '', endExclusive: '', confirmed: true }], 'only a fresh explicit handler may materialize the new row');
  } finally { screen.dispose(); }
});

for (const kind of ['source', 'account'] as const) test(`retained interval Add, Remove and confirmation handlers withdraw after ${kind} changes`, () => {
  const screen = mount();
  try {
    fill(screen); addInterval(screen);
    const oldAdd = availabilityButton(screen).props.onClick, oldRemove = intervals(screen)[0].remove.props.onClick,
      oldConfirm = intervals(screen)[1].confirm.props.onChange;
    screen.update(kind === 'source' ? { source: { ...source } } : { contextRevision: 2 });
    const before = intervalValues(screen);
    act(() => { oldAdd(); oldRemove(); oldConfirm({ target: { checked: true } }); });
    assert.deepEqual(intervalValues(screen), before);
    addInterval(screen);
    assert.equal(intervals(screen).length, 3, 'the current context retains working explicit controls');
  } finally { screen.dispose(); }
});

for (const edit of ['add', 'date', 'remove', 'unconfirm'] as const) test(`a late review cannot survive an availability ${edit}`, async () => {
  const screen = mount(); let complete!: (value: GrowerWorkflowReview) => void;
  try {
    fill(screen); screen.defer(async () => new Promise(resolve => { complete = resolve; }));
    const waiting = screen.click('Review automatic crop plan');
    if (edit === 'add') addInterval(screen);
    if (edit === 'date') dateInterval(screen, 0, '2028-02-02', '2028-03-01');
    if (edit === 'remove') act(() => intervals(screen)[0].remove.props.onClick());
    if (edit === 'unconfirm') confirmInterval(screen, 0, false);
    complete(assembleGrowerWorkflowReview({ scope, source, book, draft: screen.attempts[0], recordedAt }));
    await waiting;
    assert.doesNotMatch(screen.text(), /Proposed whole-bed crop cycles|12 kg for this whole cycle/);
  } finally { screen.dispose(); }
});

test('an interval edit synchronously revokes an in-flight acceptance and a retained Save cannot accept the withdrawn review', async () => {
  const screen = mount(); let calls = 0, isCurrent!: () => boolean, complete!: () => void;
  try {
    screen.update({ onAccept: async (_review, current) => {
      calls++; isCurrent = current; await new Promise<void>(resolve => { complete = resolve; }); return { status: 'superseded' };
    } });
    fill(screen); await screen.click('Review automatic crop plan');
    const save = screen.renderer.root.findAllByType('button').find(node => /^Save all \d+ planned crop cycles$/.test(text(node)));
    assert.ok(save, 'the real reviewed proposal must be eligible for its parent acceptance boundary');
    const staleSave = save.props.onClick;
    act(() => staleSave()); assert.equal(calls, 1); assert.equal(isCurrent(), true);
    const edit = intervals(screen)[0].confirm.props.onChange;
    act(() => { edit({ target: { checked: false } }); assert.equal(isCurrent(), false); });
    await act(async () => { complete(); });
    act(() => staleSave()); assert.equal(calls, 1);
  } finally { screen.dispose(); }
});

test('overlapping checked intervals show the real model hold instead of treating a repeated bed as a duplicate selection', async () => {
  const screen = mount();
  try {
    fill(screen); addInterval(screen); dateInterval(screen, 1, '2028-02-10', '2028-02-20'); confirmInterval(screen, 1, true);
    await screen.click('Review automatic crop plan');
    assert.match(screen.text(), /Confirmed intervals for the same growing space overlap/);
    assert.doesNotMatch(screen.text(), /Proposed whole-bed crop cycles/);
  } finally { screen.dispose(); }
});

test('interval area labels abbreviate saved fractional measurements without rounding the source or real planner capacity', async () => {
  const screen = mount();
  try {
    // Synthetic engineering dimensions exercise the long tails observed on
    // calibrated sample plots; the display must not replace measured authority.
    const fractionalCanvas = structuredClone(canvas);
    fractionalCanvas.items[0].wM = 7.000064527197272; fractionalCanvas.items[0].hM = 3;
    const fractionalSource = await fingerprintGrowerWorkflowSource(inspectGrowerWorkflowSource({ kind: 'studio-canvas', sourceId: scope.siteId,
      raw: fractionalCanvas, sourceRevision: 'private-fractional-raw-receipt' }));
    assert.equal(fractionalSource.status, 'ready');
    if (fractionalSource.status !== 'ready') throw Error('The fractional saved geometry fixture must remain readable');
    const area = fractionalSource.beds[0].areaM2;
    assert.ok(area > 21 && area < 21.001);
    const canvasBefore = JSON.stringify(fractionalCanvas), sourceBefore = JSON.stringify(fractionalSource);
    screen.update({ source: fractionalSource }); fill(screen); addInterval(screen);
    for (const row of intervals(screen)) {
      assert.match(text(row.label), /· ≈21 m² ·/);
      assert.equal(text(row.label).includes(String(area)), false);
    }
    await screen.click('Review automatic crop plan');
    const request = screen.attempts.at(-1)!;
    assert.deepEqual(request.available, [
      { bedId: fractionalSource.beds[0].id, start: '2028-02-01', endExclusive: '2028-03-01', confirmed: true },
      { bedId: fractionalSource.beds[0].id, start: '', endExclusive: '', confirmed: false },
    ]);
    const actual = assembleGrowerWorkflowReview({ scope, source: fractionalSource, book, draft: request, recordedAt });
    assert.equal(actual.status, 'review');
    if (actual.status === 'review') {
      assert.ok(actual.proposal.cycles.length > 0);
      for (const cycle of actual.proposal.cycles) assert.equal(cycle.assessment.capacity.measuredAreaM2, area);
    }
    assert.equal(JSON.stringify(fractionalSource), sourceBefore);
    assert.equal(JSON.stringify(fractionalCanvas), canvasBefore);
  } finally { screen.dispose(); }
});

test('the confirmed DEMO plan link uses real Next client navigation without reseeding the active sample book', async () => {
  const previous = new Map(['window', 'self', 'Storage', 'localStorage', 'sessionStorage', 'fetch', 'IS_REACT_ACT_ENVIRONMENT']
    .map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  class MemoryStorage {
    rows = new Map<string, string>();
    get length() { return this.rows.size; }
    key(index: number) { return [...this.rows.keys()][index] ?? null; }
    getItem(key: string) { return this.rows.get(key) ?? null; }
    setItem(key: string, value: string) { this.rows.set(key, String(value)); }
    removeItem(key: string) { this.rows.delete(key); }
    clear() { this.rows.clear(); }
  }
  let hardNavigations = 0, network = 0, sampleChanges = 0, prefetches = 0;
  const hardNavigate = () => { hardNavigations++; throw Error('Task navigation must not reload the DEMO document'); };
  const location = { assign: hardNavigate, replace: hardNavigate, reload: hardNavigate,
    get href() { return 'https://example.invalid/facilitator/crops'; }, set href(_value: string) { hardNavigate(); } };
  const local = new MemoryStorage(), session = new MemoryStorage();
  const browser = Object.assign(new EventTarget(), { localStorage: local, sessionStorage: session, location });
  for (const [key, value] of Object.entries({ window: browser, self: globalThis, Storage: MemoryStorage,
    localStorage: local, sessionStorage: session, IS_REACT_ACT_ENVIRONMENT: true,
    fetch: () => { network++; throw Error('The navigation fixture must not fetch'); } })) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const samples = await import('../lib/sample-mode.ts');
  let renderer: ReactTestRenderer | undefined;
  const pushes: string[] = [];
  const changed = () => { sampleChanges++; };
  try {
    assert.equal(samples.enterSampleMode(), true);
    // Use the genuine sandbox with a distinct existing engineering fixture. This
    // checks the navigation boundary, not whether an acceptance write occurred.
    samples.setSandboxCropPlan(structuredClone(book));
    const retained = samples.getSandboxCropPlan(), before = JSON.stringify(retained);
    browser.addEventListener(samples.SAMPLE_MODE_EVENT, changed);
    function Destination() {
      assert.equal(samples.isSampleMode(), true);
      assert.equal(samples.getSandboxCropPlan(), retained, 'client navigation must retain the actual module-owned sample object');
      return React.createElement('p', { 'data-task-route': true }, JSON.stringify(samples.getSandboxCropPlan()));
    }
    function Host() {
      const [path, setPath] = React.useState('/facilitator/crops');
      const router = { back() {}, forward() {}, refresh: hardNavigate, replace: hardNavigate,
        prefetch() { prefetches++; }, push(href: string) { pushes.push(href); setPath(href); } };
      return React.createElement(AppRouterContext.Provider, { value: router }, path === '/cropplan'
        ? React.createElement(Destination)
        : React.createElement(Panel, { scope, source, sourceName: 'Synthetic saved garden', sourceIssue: null, checking: false,
          contextRevision: 1, profiles: [profile], targets: [target], targetSiteId: scope.siteId,
          onRefresh: async () => {}, onReview: async () => { throw Error('Navigation must not run a crop review'); },
          acceptance: { status: 'confirmed', rows: 1, sample: true } }));
    }
    act(() => { renderer = create(React.createElement(Host)); });
    const link = renderer!.root.findByType('a');
    assert.equal(link.props.href, '/cropplan'); assert.equal(text(link), 'Open dated work in the Task Planner');
    const status = renderer!.root.findAllByType('p').find(node => node.props.role === 'status'
      && text(node).includes('Open dated work in the Task Planner'));
    assert.ok(status); assert.match(text(status), /DEMO — 1 planned crop cycles saved in the example workspace/);
    assert.equal(typeof link.props.onClick, 'function', 'a plain anchor reloads and loses the in-memory sample book');
    const event = { currentTarget: { nodeName: 'A', getAttribute: () => null }, defaultPrevented: false,
      metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, nativeEvent: { which: 1 },
      preventDefault() { this.defaultPrevented = true; } };
    await act(async () => link.props.onClick(event));
    assert.equal(event.defaultPrevented, true, 'the real Link must suppress native document navigation');
    assert.deepEqual(pushes, ['/cropplan']);
    assert.equal(text(renderer!.root.findByProps({ 'data-task-route': true })), before);
    assert.equal(JSON.stringify(samples.getSandboxCropPlan()), before);
    assert.equal(sampleChanges, 0); assert.equal(hardNavigations, 0); assert.equal(prefetches, 0); assert.equal(network, 0);
  } finally {
    if (renderer) act(() => renderer!.unmount());
    browser.removeEventListener(samples.SAMPLE_MODE_EVENT, changed); samples.exitSampleMode();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test('Rivier catalogue uses the picking years, excluding the boundary day and the sowing year', async () => {
  let screen!: ReactTestRenderer;
  const cycle = (start: string, end: string) => ({
    siteId: 'practice', bedId: start, plantingId: null, targetId: null, basis: 'worked-example' as const,
    cropKey: 'lettuce', wholeCycleKg: 1, schedule: {
      fieldEntryDate: '2025-12-20', nurseryStartDate: null, firstHarvestDate: start,
      harvestEndExclusiveDate: end, fieldClearDate: end, nextFieldEntryDate: end,
    },
  });
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'self');
  Object.defineProperty(globalThis, 'self', { configurable: true, value: globalThis });
  try {
    await act(async () => { screen = create(React.createElement(Season, {
    beds: [], occupied: new Set<string>(), targets: [], area: 0, onReview() {}, titleId: 'season', weekly: null, children: null,
    cycles: [cycle('2026-12-30', '2027-01-03'), cycle('2027-12-31', '2028-01-01')],
    })); });
    await act(async () => screen.root.findAllByType('button').find(b => text(b) === 'Catalogue')!.props.onClick());
    const body = text(screen.root);
    assert.match(body, /Harvest calendar · 2026 \/ 2027/);
    assert.match(body, /30 Dec 2026 – 2 Jan 2027/);
    assert.match(body, /31 Dec 2027/);
    assert.doesNotMatch(body, /2025|2028/);
    assert.match(body, /Orders are closed/);
  } finally {
    if (screen) await act(async () => screen.unmount());
    if (previous) Object.defineProperty(globalThis, 'self', previous);
    else Reflect.deleteProperty(globalThis, 'self');
  }
});
