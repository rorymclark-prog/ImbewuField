import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test, { after, beforeEach } from 'node:test';
import { bindMountedAccountLocalStorageUid } from '../lib/account-local-storage.ts';
import { cycleHarvestDocumentId, makeCycleHarvestLink } from '../lib/cycle-harvest.ts';
import type { GrowerJournalLink } from '../lib/field-journal.ts';
import { buildGreenHorizonCropPlan, buildGreenHorizonLettuceTarget, buildGreenHorizonPlanningDraft, buildGreenHorizonStorageSeeds } from '../lib/green-horizon-demo.ts';
import {
  addSandboxProduction, deleteSandboxProduction, enterSampleMode, exitSampleMode, getSandboxProduction, setSandboxCropPlan, updateSandboxSale,
} from '../lib/sample-mode.ts';

const user = 'owner';
const oldDay = '2026-08-04';
const observedOn = '2026-08-06';
const recordId = 'picked-1';
const rowPath = 'production_logs/' + recordId;
const linkPath = 'user_map_data/' + user + '/data/' + cycleHarvestDocumentId(recordId);
const plan: GrowerJournalLink = {
  version: 1, scope: { kind: 'mapped-site', siteId: 'site:0.00000,0.00000' },
  plantingId: 'accepted-cycle', bedId: 'bed-a', eventKind: 'first-pick', plannedDate: oldDay,
};
const row = { profile_id: user, crop: 'Cabbage', quantity: 2, unit: 'bunches', kg: null, logged_at: '2026-08-09T10:21:00Z' };

type Data = Record<string, unknown>;
const state = {
  documents: new Map<string, Data>(), pending: new Set<string>(), denied: new Set<string>(),
  auth: { currentUser: { uid: user } }, reads: 0, writes: 0, duringTransactionGet: null as (() => void) | null,
};
Object.assign(globalThis, { __cycleHarvestTest: state });

const mockedFirestore = `
const s=globalThis.__cycleHarvestTest;
export function collection(db,...segments){return segments.join('/')}
export function doc(collection,id){return collection+'/'+id}
export function where(field,op,value){return {field,value}}
export function query(path,condition){return {path,condition}}
function snapshot(path){
  if(s.denied.has(path))throw Error('permission denied');
  const value=s.documents.get(path);
  return {id:path.split('/').at(-1),exists:()=>!!value,data:()=>value,
    metadata:{fromCache:false,hasPendingWrites:s.pending.has(path)}};
}
export async function getDocFromServer(path){s.reads++;return snapshot(path);}
export async function getDocsFromServer({path,condition}){
  s.reads++;
  const docs=[...s.documents].filter(([key,value])=>key.slice(0,key.lastIndexOf('/'))===path
    && value[condition.field]===condition.value).map(([key])=>snapshot(key));
  return {docs,metadata:{fromCache:false}};
}
export async function runTransaction(db, action){
  const staged=[];
  const result=await action({get:async path=>{
    const snap=snapshot(path);s.reads++;s.duringTransactionGet?.();return snap;
  },set:(path,value)=>staged.push([path,value]),delete:path=>staged.push([path,null])});
  for(const [path,value] of staged){if(value===null)s.documents.delete(path);else s.documents.set(path,value);s.writes++;}
  return result;
}
`;
const adapter = new URL('../lib/db/cycle-harvest.ts', import.meta.url).href;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL === adapter && specifier === 'firebase/firestore') return {
      shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(mockedFirestore),
    };
    if (context.parentURL === adapter && specifier === '../firebase/init') return {
      shortCircuit: true,
      url: 'data:text/javascript,' + encodeURIComponent('export const getFirebase=()=>({auth:globalThis.__cycleHarvestTest.auth,db:{}})'),
    };
    return next(specifier, context);
  },
});
const { captureBuyerSaleEvidence, captureCycleHarvestReport, captureGardenCycleHarvest, deleteHarvestRecord, linkExistingCycleHarvest, readCycleHarvestOptions, unlinkExistingCycleHarvest } = await import('../lib/db/cycle-harvest.ts');
after(() => hooks.deregister());

class TestStorage {
  data = new Map<string, string>();
  get length() { return this.data.size; }
  key(index: number) { return [...this.data.keys()][index] ?? null; }
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) { this.data.set(key, value); }
  removeItem(key: string) { this.data.delete(key); }
  clear() { this.data.clear(); }
}
const current = () => true;
beforeEach(() => {
  const localStorage = new TestStorage(), sessionStorage = new TestStorage();
  Object.assign(globalThis, { Storage: TestStorage, localStorage, sessionStorage,
    window: Object.assign(new EventTarget(), { localStorage, sessionStorage }) });
  state.documents.clear();
  state.pending.clear();
  state.denied.clear();
  state.reads = 0;
  state.writes = 0;
  state.duringTransactionGet = null;
  state.auth.currentUser = { uid: user };
  bindMountedAccountLocalStorageUid(user);
  state.documents.set(rowPath, row);
});
function association(planRef = plan, date = observedOn, id = recordId) {
  const link = makeCycleHarvestLink(planRef, 'cabbage', { recordId: id, observedOn: date });
  assert.ok(link);
  return link;
}
async function displayed() {
  const result = await readCycleHarvestOptions('cabbage', current);
  assert.equal(result.status, 'ready');
  assert.equal(result.options.length, 1);
  return result.options[0];
}

test('one explicit cycle link retains observed day and the canonical record across repeat and competing writes', async () => {
  const option = await displayed();
  assert.equal(option.enteredAt, '2026-08-09');
  assert.deepEqual((await captureCycleHarvestReport(plan, 'cabbage', current)).evidence,
    { status: 'ready', rows: [], incomplete: false });
  const link = association();
  assert.deepEqual(await linkExistingCycleHarvest(link, option, current), { status: 'saved' });
  assert.deepEqual(await linkExistingCycleHarvest(link, option, current), { status: 'saved' });
  assert.deepEqual(await linkExistingCycleHarvest(association({ ...plan, plantingId: 'other-cycle' }), option, current), { status: 'conflict' });
  assert.deepEqual(await linkExistingCycleHarvest(association(plan, '2026-08-05'), option, current), { status: 'conflict' });
  assert.equal(state.writes, 1);
  assert.strictEqual(state.documents.get(rowPath), row);
  assert.strictEqual(state.documents.get(linkPath), link);
  assert.equal('quantity' in link || 'unit' in link, false);
  const harvested = await captureCycleHarvestReport(plan, 'cabbage', current);
  assert.deepEqual(harvested.evidence, { status: 'ready', rows: [{ recordId, observedOn, quantity: 2, unit: 'bunches' }], incomplete: false });
  assert.equal(await harvested.checkCurrent(), true);
  assert.deepEqual((await captureCycleHarvestReport({ ...plan, plantingId: 'other-cycle' }, 'cabbage', current)).evidence,
    { status: 'ready', rows: [], incomplete: false });
});

test('changed, pending, withdrawn and foreign source records cannot gain a link', async () => {
  const option = await displayed(), link = association();
  assert.deepEqual(await linkExistingCycleHarvest(association(plan, '2099-11-25'), option, current), { status: 'held' });
  state.documents.set(rowPath, { ...row, quantity: 3 });
  assert.deepEqual(await linkExistingCycleHarvest(link, option, current), { status: 'held' });
  state.documents.set(rowPath, { ...row, profile_id: 'somebody-else' });
  assert.deepEqual(await linkExistingCycleHarvest(link, option, current), { status: 'held' });
  state.documents.set(rowPath, row);
  state.pending.add(rowPath);
  assert.deepEqual(await linkExistingCycleHarvest(link, option, current), { status: 'held' });
  state.pending.clear();
  state.duringTransactionGet = () => { state.auth.currentUser = { uid: 'switched' }; };
  assert.deepEqual(await linkExistingCycleHarvest(link, option, current), { status: 'held' });
  assert.equal(state.writes, 0);
  assert.equal(state.documents.has(linkPath), false);
});

test('garden read keeps recorded day and guarded explicit zero without changing harvest entry', async () => {
  const option = await displayed();
  assert.equal((await linkExistingCycleHarvest(association(), option, current)).status, 'saved');
  const before = await captureGardenCycleHarvest(plan, 'cabbage', current);
  assert.deepEqual(before.evidence, { status: 'ready', incomplete: false,
    rows: [{ recordId, observedOn, recordedOn: '2026-08-09', quantity: 2, unit: 'bunches' }] });
  state.documents.set(rowPath, { ...row, logged_at: '2026-08-09T23:58:00-02:00', unit: 'kg', kg: 0, quantity: 0 });
  assert.equal(await before.checkCurrent(), false);
  const zero = await captureGardenCycleHarvest(plan, 'cabbage', current);
  assert.deepEqual(zero.evidence, { status: 'ready', incomplete: false,
    rows: [{ recordId, observedOn, recordedOn: '2026-08-10', quantity: 0, unit: 'kg' }] });
  assert.deepEqual((await readCycleHarvestOptions('cabbage', current)).options, []);
  assert.deepEqual((await captureCycleHarvestReport(plan, 'cabbage', current)).evidence,
    { status: 'ready', rows: [], incomplete: true });
  state.documents.set(rowPath, { ...row, logged_at: '2026-08-09Tbad' });
  const unknownDate = await captureGardenCycleHarvest(plan, 'cabbage', current);
  assert.equal(unknownDate.evidence.status, 'ready');
  if (unknownDate.evidence.status === 'ready') assert.equal(unknownDate.evidence.rows[0]?.recordedOn, null);
  assert.equal(await zero.checkCurrent(), false);
  const foreign = await captureGardenCycleHarvest({ ...plan, scope: { kind: 'mapped-site', siteId: 'site:1.00000,0.00000' } }, 'cabbage', current);
  assert.deepEqual(foreign.evidence, { status: 'ready', rows: [], incomplete: true });
  state.documents.set(rowPath, { ...row, profile_id: 'somebody-else' });
  assert.deepEqual((await captureGardenCycleHarvest(plan, 'cabbage', current)).evidence,
    { status: 'ready', rows: [], incomplete: true });
  assert.equal(state.writes, 1);
});

test('export rechecks after a quantity edit and omits unavailable or changed-product records', async () => {
  assert.deepEqual(await linkExistingCycleHarvest(association(), await displayed(), current), { status: 'saved' });
  const prior = await captureCycleHarvestReport(plan, 'cabbage', current);
  state.documents.set(rowPath, { ...row, quantity: 3 });
  assert.equal(await prior.checkCurrent(), false);
  assert.deepEqual((await captureCycleHarvestReport(plan, 'cabbage', current)).evidence, {
    status: 'ready', rows: [{ recordId, observedOn, quantity: 3, unit: 'bunches' }], incomplete: false,
  });
  state.documents.set(rowPath, { ...row, crop: 'Tomatoes' });
  assert.deepEqual((await captureCycleHarvestReport(plan, 'cabbage', current)).evidence,
    { status: 'ready', rows: [], incomplete: true });
  state.documents.delete(rowPath);
  state.denied.add(rowPath);
  assert.deepEqual((await captureCycleHarvestReport(plan, 'cabbage', current)).evidence,
    { status: 'ready', rows: [], incomplete: true });
});

test('sample links use the existing sample harvest book and are withdrawn on deletion or session restart', async () => {
  assert.equal(enterSampleMode(), true);
  addSandboxProduction({ crop: 'Cabbage', quantity: 4, unit: 'crates', kg: null });
  const options = await readCycleHarvestOptions('cabbage', current);
  const selected = options.options.find(option => option.unit === 'crates');
  assert.ok(selected);
  const link = association(plan, observedOn, selected.recordId);
  const original = getSandboxProduction();
  assert.deepEqual(await linkExistingCycleHarvest(link, selected, current), { status: 'saved' });
  assert.strictEqual(getSandboxProduction(), original);
  const reused = await captureCycleHarvestReport(plan, 'cabbage', current);
  assert.deepEqual(reused.evidence, { status: 'ready', rows: [
    { recordId: selected.recordId, observedOn, quantity: 4, unit: 'crates' },
  ], incomplete: false });
  deleteSandboxProduction(selected.recordId);
  assert.equal(reused.isCurrent(), false);
  assert.equal(await reused.checkCurrent(), false);
  assert.deepEqual((await captureCycleHarvestReport(plan, 'cabbage', current)).evidence, { status: 'ready', rows: [], incomplete: true });
  exitSampleMode();
  assert.equal(state.reads, 0);
  assert.equal(state.writes, 0);
  assert.equal((window.localStorage as unknown as TestStorage).data.size, 0);
  assert.equal(enterSampleMode(), true);
  assert.deepEqual((await captureCycleHarvestReport(plan, 'cabbage', current)).evidence, { status: 'ready', rows: [], incomplete: false });
  exitSampleMode();
});

test('Green Horizon can link its own practice harvest, with no access after switching or restarting', async () => {
  assert.equal(enterSampleMode('green-horizon'), true);
  const { siteId, window: { start } } = buildGreenHorizonLettuceTarget();
  const reference: GrowerJournalLink = {
    version: 1, scope: { kind: 'mapped-site', siteId }, plantingId: 'green-horizon-bed-a1-planting',
    bedId: 'green-horizon-bed-a1', eventKind: 'first-pick', plannedDate: start,
  };
  const { readCanvasSourceReceipt } = await import('../lib/design-canvas.ts');
  const { inspectGrowerWorkflowSource, fingerprintGrowerWorkflowSource } = await import('../lib/international/grower-workflow-source.ts');
  const { assembleGrowerWorkflowReview, prepareGrowerWorkflowAcceptance } = await import('../lib/international/grower-workflow.ts');
  // This Node fixture sets up Storage after loading sample-mode. Populate the
  // practice data the browser's storage shim would otherwise provide.
  const seeds = buildGreenHorizonStorageSeeds();
  for (const [key, value] of Object.entries(seeds)) window.localStorage.setItem(key, value);
  const receipt = readCanvasSourceReceipt(siteId);
  assert.equal(receipt.status, 'ready');
  const source = await fingerprintGrowerWorkflowSource(inspectGrowerWorkflowSource({
    kind: 'studio-canvas', sourceId: siteId, raw: receipt.raw, sourceRevision: receipt.revision,
  }));
  assert.equal(source.status, 'ready');
  const book = buildGreenHorizonCropPlan();
  const practice = buildGreenHorizonPlanningDraft();
  const draft = { ...practice, assumptionsConfirmed: true, available: practice.available.map(row => ({ ...row, confirmed: true })) };
  const recordedAt = '2026-11-27T09:00:00.000Z';
  const review = assembleGrowerWorkflowReview({ scope: source.scope, source, book, draft, recordedAt });
  assert.equal(review.status, 'review');
  const accepted = prepareGrowerWorkflowAcceptance({ scope: source.scope, source, book, review,
    binding: { draft, source, recordedAt }, acceptedAt: recordedAt,
    plantingIds: [{ cycleId: review.proposal.cycles[0].cycleId, plantingId: reference.plantingId }] });
  assert.equal(accepted.status, 'prepared');
  setSandboxCropPlan(accepted.book);
  const options = await readCycleHarvestOptions('lettuce', current, reference);
  assert.equal(options.status, 'ready');
  const selected = options.options.find(option => option.recordId === 'green-horizon-example-harvest');
  assert.ok(selected);
  const link = makeCycleHarvestLink(reference, 'lettuce', { recordId: selected.recordId, observedOn: start });
  assert.ok(link);
  assert.deepEqual(await linkExistingCycleHarvest(link, selected, current), { status: 'saved' });
  const report = await captureGardenCycleHarvest(reference, 'lettuce', current);
  assert.deepEqual(report.evidence, {
    status: 'ready', rows: [{ recordId: selected.recordId, observedOn: start, recordedOn: start, quantity: 6, unit: 'kg' }],
    incomplete: false,
  });
  assert.equal(await report.checkCurrent(), true);

  const { loadGrowerOperationsSources } = await import('../lib/international/grower-operations-source.ts');
  const { openGardenReport } = await import('../lib/international/projects/garden-report-source.ts');
  const operations = await loadGrowerOperationsSources();
  assert.equal(operations.status, 'ready');
  const garden = await openGardenReport(operations, siteId, current);
  assert.ok(garden);
  assert.deepEqual(await garden.readLinkedHarvestDetail(selected.recordId), {
    record: { recordId: selected.recordId, observedOn: start, recordedOn: start, quantity: 6, unit: 'kg' },
    link: reference, cropKey: 'lettuce',
  });
  assert.equal(await garden.readLinkedHarvestDetail('different-pick'), null);
  assert.equal(await openGardenReport(operations, 'site:1.00000,0.00000', current), null);

  const pending = readCycleHarvestOptions('lettuce', current, reference);
  assert.equal(enterSampleMode(), true);
  assert.deepEqual(await pending, { status: 'held', options: [] });
  assert.equal(await garden.readLinkedHarvestDetail(selected.recordId), null);
  garden.release();
  for (const key of Object.keys(seeds)) window.localStorage.removeItem(key);
  assert.equal(await report.checkCurrent(), false);
  assert.deepEqual(await linkExistingCycleHarvest(link, selected, current), { status: 'held' });
  assert.equal(enterSampleMode('green-horizon'), true);
  const restarted = await readCycleHarvestOptions('lettuce', current, reference);
  assert.equal(restarted.status, 'ready');
  assert.deepEqual(restarted.linked, []);
  assert.ok(restarted.options.some(option => option.recordId === selected.recordId));
  assert.equal(state.reads, 0);
  assert.equal(state.writes, 0);
  exitSampleMode();
});

test('only the exact current private link can be removed even when its harvest is unavailable', async () => {
  const option = await displayed();
  const link = association();
  assert.deepEqual(await linkExistingCycleHarvest(link, option, current), { status: 'saved' });
  const report = await captureCycleHarvestReport(plan, 'cabbage', current);
  assert.deepEqual(await unlinkExistingCycleHarvest(association({ ...plan, plantingId: 'wrong' }), current), { status: 'conflict' });
  assert.deepEqual(await unlinkExistingCycleHarvest(association(plan, '2026-08-05'), current), { status: 'conflict' });
  assert.deepEqual(await unlinkExistingCycleHarvest(association({ ...plan, bedId: 'other-bed' }), current), { status: 'conflict' });
  assert.deepEqual(await unlinkExistingCycleHarvest(association({ ...plan, scope: { kind: 'mapped-site', siteId: 'site:1.00000,1.00000' } }), current), { status: 'conflict' });
  assert.deepEqual(await unlinkExistingCycleHarvest(link, () => false), { status: 'held' });
  assert.equal(state.writes, 1);
  // The row was edited to another product, so the old cycle still offers its association for removal only.
  state.documents.set(rowPath, { ...row, crop: 'Tomatoes' });
  const picker = await readCycleHarvestOptions('cabbage', current, plan);
  assert.deepEqual(picker, { status: 'ready', options: [], linked: [{ recordId, observedOn }] });
  assert.deepEqual(await unlinkExistingCycleHarvest(link, current), { status: 'saved' });
  assert.deepEqual(await unlinkExistingCycleHarvest(link, current), { status: 'saved' });
  assert.equal(state.writes, 2);
  assert.equal(state.documents.get(rowPath)?.crop, 'Tomatoes');
  assert.equal(state.documents.has(linkPath), false);
  assert.equal(await report.checkCurrent(), false);
  assert.deepEqual((await captureCycleHarvestReport(plan, 'cabbage', current)).evidence,
    { status: 'ready', rows: [], incomplete: false });
  state.documents.set(rowPath, row);
  assert.deepEqual(await linkExistingCycleHarvest(association(plan, '2026-08-05'), option, current), { status: 'saved' });
  assert.equal(state.documents.get(linkPath)?.observedOn, '2026-08-05');
});

test('a grower can delete a harvest saved twice, but not one that a crop cycle report rests on', async () => {
  // Recent harvests had no delete at all, so a harvest saved twice after reconnecting stayed in every total.
  const duplicatePath = 'production_logs/picked-2';
  state.documents.set(duplicatePath, row);
  assert.equal(await deleteHarvestRecord('picked-2'), 'deleted');
  assert.equal(state.documents.has(duplicatePath), false);
  assert.strictEqual(state.documents.get(rowPath), row);
  assert.equal(state.writes, 1);
  // Deleting a linked record would leave the cycle's progress report quietly short.
  const option = await displayed();
  assert.deepEqual(await linkExistingCycleHarvest(association(), option, current), { status: 'saved' });
  const writes = state.writes;
  assert.equal(await deleteHarvestRecord(recordId), 'linked');
  assert.strictEqual(state.documents.get(rowPath), row);
  assert.equal(state.writes, writes);
  // Once the grower removes the link, the same delete goes through.
  assert.deepEqual(await unlinkExistingCycleHarvest(association(), current), { status: 'saved' });
  assert.equal(await deleteHarvestRecord(recordId), 'deleted');
  assert.equal(state.documents.has(rowPath), false);
  assert.equal(await deleteHarvestRecord(recordId), 'missing');
});

test('a harvest that belongs to someone else, or a signed-out phone, cannot delete anything', async () => {
  state.documents.set('production_logs/foreign', { ...row, profile_id: 'someone-else' });
  assert.equal(await deleteHarvestRecord('foreign'), 'missing');
  assert.ok(state.documents.has('production_logs/foreign'));
  assert.equal(await deleteHarvestRecord('../escape'), 'held');
  state.auth.currentUser = null as unknown as { uid: string };
  assert.equal(await deleteHarvestRecord(recordId), 'held');
  assert.strictEqual(state.documents.get(rowPath), row);
  assert.equal(state.writes, 0);
});

test('in the practice garden a duplicate harvest is removed from the sample book, and a linked one is kept', async () => {
  assert.equal(enterSampleMode(), true);
  addSandboxProduction({ crop: 'Cabbage', quantity: 3, unit: 'bunches', kg: null });
  addSandboxProduction({ crop: 'Cabbage', quantity: 3, unit: 'bunches', kg: null });
  const [first, second] = getSandboxProduction();
  assert.equal(await deleteHarvestRecord(first.id), 'deleted');
  assert.equal(getSandboxProduction().some(entry => entry.id === first.id), false);
  const options = await readCycleHarvestOptions('cabbage', current);
  const selected = options.options.find(option => option.recordId === second.id);
  assert.ok(selected);
  assert.deepEqual(await linkExistingCycleHarvest(association(plan, observedOn, second.id), selected, current), { status: 'saved' });
  assert.equal(await deleteHarvestRecord(second.id), 'linked');
  assert.ok(getSandboxProduction().some(entry => entry.id === second.id));
  exitSampleMode();
  assert.equal(state.reads, 0);
  assert.equal(state.writes, 0);
});

test('an unreadable sample flag holds the operation even with a signed-in Firebase owner', async () => {
  Object.defineProperty(window, 'sessionStorage', { configurable: true, get() { throw Error('Storage unavailable'); } });
  assert.deepEqual(await readCycleHarvestOptions('cabbage', current), { status: 'held', options: [] });
  const report = await captureCycleHarvestReport(plan, 'cabbage', current);
  assert.deepEqual(report.evidence, { status: 'held' });
  assert.equal(state.reads, 0);
  assert.equal(state.writes, 0);
});

const salePath = 'sales_logs/sale-a';
const sale = { profile_id: user, crop: 'Lettuce', kg: 4, sold_at: '2026-08-10T00:10:00+02:00' };

test('sale evidence reads the current owner and withdraws a changed ledger quantity', async () => {
  state.documents.set(salePath, sale);
  state.documents.set('sales_logs/foreign', { ...sale, profile_id: 'another-owner' });
  const read = await captureBuyerSaleEvidence(current);
  assert.ok(read);
  assert.deepEqual(read.sources.map(source => ({ id: source.id, quantity: source.quantity, unit: source.unit,
    day: source.sourceOn, site: source.siteId, crop: source.cropKey })),
  [{ id: 'sale-a', quantity: 4, unit: 'kg', day: '2026-08-09', site: null, crop: 'lettuce' }]);
  assert.equal(read.incomplete, false);
  assert.equal(await read.checkCurrent(), true);
  state.documents.set(salePath, { ...sale, kg: 3 });
  assert.equal(await read.checkCurrent(), false);
  assert.equal(state.writes, 0);
  state.auth.currentUser = { uid: 'another-owner' };
  assert.equal(read.isCurrent(), false);
});

test('an invoice mirror is held even if its duplicate is waiting for server confirmation', async () => {
  const invoice = { invoice_id: 'invoice-one', invoice_line: 0 };
  state.documents.set(salePath, { ...sale, ...invoice, invoice_source_sale: true });
  state.documents.set('sales_logs/generated', { ...sale, ...invoice });
  state.pending.add('sales_logs/generated');
  const read = await captureBuyerSaleEvidence(current);
  assert.ok(read);
  assert.deepEqual(read.sources, []);
  assert.equal(read.incomplete, true);
  state.documents.delete('sales_logs/generated');
  assert.equal(await read.checkCurrent(), false);
  const confirmed = await captureBuyerSaleEvidence(current);
  assert.ok(confirmed);
  assert.deepEqual(confirmed.sources.map(source => source.id), ['sale-a']);
});

test('same-day sales retain each recorded buyer for selection and detect buyer changes', async () => {
  state.documents.set(salePath, { ...sale, buyer: '  North Market  ' });
  state.documents.set('sales_logs/sale-b', { ...sale, buyer: 'Western Café' });
  state.documents.set('sales_logs/sale-c', { ...sale, buyer: ' ' });
  const read = await captureBuyerSaleEvidence(current);
  assert.ok(read);
  assert.deepEqual(read.sources.map(source => [source.id, source.recordedBuyer]), [
    ['sale-a', 'North Market'], ['sale-b', 'Western Café'], ['sale-c', null],
  ]);
  state.documents.set(salePath, { ...sale, buyer: 'Another Market' });
  assert.equal(await read.checkCurrent(), false);
});

test('sample sale evidence is withdrawn after an edit and cannot cross a reset', async () => {
  enterSampleMode('green-horizon');
  const before = await captureBuyerSaleEvidence(current);
  assert.ok(before);
  assert.equal(before.sources[0]?.quantity, 4);
  const partial = buildGreenHorizonCropPlan().harvestTargets?.[0]?.fulfilment?.[0];
  assert.equal(partial?.quantity, 3);
  assert.equal(before.sources[0].fingerprint, partial?.sourceFingerprint);
  updateSandboxSale(before.sources[0].id, { kg: 5 });
  assert.equal(before.isCurrent(), false);
  const edited = await captureBuyerSaleEvidence(current);
  assert.ok(edited);
  assert.equal(edited.sources[0]?.quantity, 5);
  assert.notEqual(edited.sources[0]?.fingerprint, before.sources[0]?.fingerprint);
  exitSampleMode();
  enterSampleMode('green-horizon');
  assert.equal(edited.isCurrent(), false);
  assert.equal(state.reads, 0);
});
