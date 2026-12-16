import assert from 'node:assert/strict';
import test from 'node:test';
import type { DatedKgHarvestTarget, DatedPackHarvestTarget } from '../lib/crop-plan.ts';
import { projectBuyerFulfilment, type BuyerFulfilmentEntry, type CheckedFulfilmentSource } from '../lib/international/buyer-fulfilment.ts';
import { buyerPackingWeeks, packingWeekKey, projectBuyerOrderReview, projectBuyerPackingWeek } from '../lib/international/buyer-packing-week.ts';
import { buildBuyerPackingPrint } from '../lib/international/buyer-week-print.ts';

const siteId = 'home-garden';
const week = { start: '2026-11-02', endExclusive: '2026-11-09' };
const shorter = { start: '2026-11-02', endExclusive: '2026-11-06' };
const checkedOn = '2026-11-30';
const record: CheckedFulfilmentSource = {
  kind: 'harvest', id: 'harvest', canonicalId: 'one-harvest', fingerprint: '1'.repeat(64),
  siteId, cropKey: 'lettuce', sourceOn: '2026-11-02', unit: 'kg', quantity: 5,
};
const entry: BuyerFulfilmentEntry = {
  ...week, kind: 'harvest-allocation', sourceId: record.id, sourceFingerprint: record.fingerprint,
  on: record.sourceOn, unit: 'kg', quantity: 2,
};
const vegBox: DatedKgHarvestTarget = {
  id: 'veg-box', siteId, cropKey: 'lettuce', outlet: 'Veg box', weeklyKg: 8,
  timing: 'date-window', window: week,
};
const market: DatedPackHarvestTarget = {
  id: 'market', siteId, cropKey: 'swiss-chard', outlet: 'Market', weeklyQuantity: 12,
  unit: 'bunches', timing: 'date-window', window: week,
};

test('the sheet includes the selected site and identical week across buyer orders without mixing units', () => {
  const targets = [
    { ...vegBox, fulfilment: [entry] }, market,
    { ...vegBox, id: 'shorter', window: shorter },
    { ...vegBox, id: 'another-site', siteId: 'another-site', window: shorter },
  ];
  assert.deepEqual(buyerPackingWeeks(siteId, targets), [shorter, week]);
  assert.notEqual(packingWeekKey(shorter), packingWeekKey(week));
  const lines = projectBuyerFulfilment(targets, [record], checkedOn);
  const result = projectBuyerPackingWeek(siteId, week, targets, lines);
  assert.equal(result.overlappingOrders, 1);
  assert.deepEqual(result.orders.map(({ targetId, requested, unit, allocated, delivered }) =>
    ({ targetId, requested, unit, allocated: allocated.checked, delivered: delivered.checked })), [
    { targetId: 'market', requested: 12, unit: 'bunches', allocated: null, delivered: null },
    { targetId: 'veg-box', requested: 8, unit: 'kg', allocated: '2', delivered: null },
  ]);
  const partial = projectBuyerPackingWeek(siteId, shorter, targets, lines);
  assert.equal(partial.orders.length, 1);
  assert.equal(partial.orders[0].requested, null);
  assert.equal(partial.overlappingOrders, 2);
});

test('shared harvest limits apply across buyers before any per-order packing subtotal', () => {
  const targets = [
    { ...vegBox, fulfilment: [{ ...entry, quantity: 3 }] },
    { ...vegBox, id: 'second-box', outlet: 'Second veg box', fulfilment: [{ ...entry, quantity: 3 }] },
  ];
  const report = (sources: CheckedFulfilmentSource[]) => projectBuyerPackingWeek(
    siteId, week, targets, projectBuyerFulfilment(targets, sources, checkedOn),
  );
  assert.deepEqual(report([record]).orders.map(row => row.allocated),
    [{ checked: null, held: 1 }, { checked: null, held: 1 }]);
  assert.deepEqual(report([{ ...record, quantity: 6 }]).orders.map(row => row.allocated),
    [{ checked: '3', held: 0 }, { checked: '3', held: 0 }]);
});

test('stale or wrong-site sources remain held while an explicit zero stays visible', () => {
  const currentZero = { ...entry, quantity: 0 };
  const oldId = 'old-harvest';
  const foreignId = 'foreign-harvest';
  const targets = [{ ...vegBox, fulfilment: [
    currentZero, { ...entry, sourceId: oldId }, { ...entry, sourceId: foreignId },
  ] }];
  const sources = [
    record,
    { ...record, id: oldId, canonicalId: oldId, fingerprint: '2'.repeat(64) },
    { ...record, id: foreignId, canonicalId: foreignId, siteId: 'another-site' },
  ];
  const result = projectBuyerPackingWeek(siteId, week, targets, projectBuyerFulfilment(targets, sources, checkedOn));
  assert.deepEqual(result.orders[0].allocated, { checked: '0', held: 2 });
  assert.deepEqual(result.orders[0].delivered, { checked: null, held: 0 });
});

test('a delivery uses checked quantities but never exposes a sale reference or private buyer label', () => {
  const sale: CheckedFulfilmentSource = {
    ...record, kind: 'sale', id: 'private-sale-identifier', canonicalId: 'private-invoice',
    siteId: null, recordedBuyer: 'Private ledger description', quantity: 4,
  };
  const targets = [{ ...vegBox, fulfilment: [{
    ...entry, kind: 'delivery' as const, sourceId: sale.id, quantity: 3,
  }] }];
  const output = projectBuyerPackingWeek(siteId, week, targets, projectBuyerFulfilment(targets, [sale], checkedOn));
  assert.equal(output.orders[0].buyer, 'Veg box');
  assert.deepEqual(output.orders[0].delivered, { checked: '3', held: 0 });
  assert.doesNotMatch(JSON.stringify(output), /private-|Private ledger/);
});

test('weekly review compares checked delivery with the exact request and retains zero and held evidence', () => {
  const sale: CheckedFulfilmentSource = { ...record, kind: 'sale', id: 'delivery-sale', canonicalId: 'delivery-invoice',
    quantity: 15 };
  const delivery: BuyerFulfilmentEntry = { ...entry, kind: 'delivery', sourceId: sale.id, quantity: 3 };
  const order = (quantity: number, sources: readonly CheckedFulfilmentSource[] = [sale], sourceChecked = true) => {
    const targets = [{ ...vegBox, fulfilment: [{ ...delivery, quantity }] }];
    return projectBuyerOrderReview(siteId, week, targets, projectBuyerFulfilment(targets, sources, checkedOn), sourceChecked).orders[0];
  };
  for (const [quantity, status] of [[0, 'zero'], [3, 'below'], [8, 'matches'], [9, 'above']] as const) {
    assert.equal(order(quantity).review, status);
    assert.equal(order(quantity).checkedDelivery, String(quantity));
  }
  assert.equal(order(3, [{ ...sale, fingerprint: '2'.repeat(64) }]).review, 'held');
  assert.equal(order(3, [{ ...sale, siteId: 'another-site' }]).checkedDelivery, null);
  assert.equal(order(3, [sale], false).review, 'unavailable');
  const noEvidence = projectBuyerOrderReview(siteId, week, [market], [], true).orders[0];
  assert.equal(noEvidence.review, 'missing');
  assert.equal(noEvidence.unit, 'bunches');
  assert.equal(noEvidence.checkedDelivery, null);

  const partial = { ...vegBox, id: 'partial', window: shorter, fulfilment: [{ ...delivery, ...shorter }] };
  const targets = [{ ...vegBox, fulfilment: [delivery] }, partial, { ...vegBox, id: 'foreign', siteId: 'another-site' }];
  const reconciled = projectBuyerFulfilment(targets, [sale], checkedOn);
  const full = projectBuyerOrderReview(siteId, week, targets, reconciled, true);
  const scoped = projectBuyerOrderReview(siteId, shorter, targets, reconciled, true);
  assert.equal(full.overlappingOrders, 1);
  assert.deepEqual(full.orders.map(({ targetId, checkedDelivery }) => [targetId, checkedDelivery]), [['veg-box', '3']]);
  assert.deepEqual(scoped.orders.map(({ targetId, review }) => [targetId, review]), [['partial', 'request-unknown']]);

  const sharedTargets = [{ ...vegBox, fulfilment: [{ ...delivery, quantity: 8 }] },
    { ...vegBox, id: 'later', window: { start: '2026-11-09', endExclusive: '2026-11-16' },
      fulfilment: [{ ...delivery, start: '2026-11-09', endExclusive: '2026-11-16', on: '2026-11-09', quantity: 8 }] }];
  const shared = projectBuyerOrderReview(siteId, week, sharedTargets,
    projectBuyerFulfilment(sharedTargets, [sale], checkedOn), true).orders[0];
  assert.equal(shared.review, 'held');
  assert.equal(shared.checkedDelivery, null);
});

test('weekly review exposes the checked subtotal of held orders and compares lossless decimal totals', () => {
  const fractions = [0.3, 0.00000000000000001];
  const sales: CheckedFulfilmentSource[] = fractions.map((quantity, index) => ({
    ...record, kind: 'sale', id: `sale-${index}`, canonicalId: `sale-${index}`, quantity,
  }));
  const targets = [{ ...vegBox, weeklyKg: 0.3, fulfilment: sales.map(sale => ({
    ...entry, kind: 'delivery' as const, sourceId: sale.id, quantity: sale.quantity,
  })) }];
  const review = (sources: readonly CheckedFulfilmentSource[]) => projectBuyerOrderReview(siteId, week, targets,
    projectBuyerFulfilment(targets, sources, checkedOn), true).orders[0];
  assert.equal(review(sales).review, 'above');
  assert.equal(review(sales).checkedDelivery, '0.30000000000000001');
  assert.equal(review(sales.slice(0, 1)).review, 'held');
  assert.equal(review(sales.slice(0, 1)).checkedDelivery, '0.3');
});

test('packing and delivery review show the same exact subtotals when small checked entries add to the request', () => {
  const amounts = [0.1, 0.9, 0.00000000000000001];
  const sources: CheckedFulfilmentSource[] = (['harvest', 'sale'] as const).flatMap(kind => amounts.map((quantity, index) => {
    const id = `${kind}-${index}`;
    return { ...record, kind, id, canonicalId: id, quantity };
  }));
  const fulfilment = sources.map((source): BuyerFulfilmentEntry => ({
    ...entry, kind: source.kind === 'harvest' ? 'harvest-allocation' : 'delivery', sourceId: source.id, quantity: source.quantity,
  }));
  const targets = [{ ...vegBox, weeklyKg: 1, fulfilment }];
  const lines = projectBuyerFulfilment(targets, sources, checkedOn);
  const packing = projectBuyerPackingWeek(siteId, week, targets, lines);
  const review = projectBuyerOrderReview(siteId, week, targets, lines, true).orders[0];
  assert.equal(review.review, 'above');
  assert.equal(review.checkedDelivery, '1.00000000000000001');
  assert.equal(packing.orders[0].allocated.checked, review.checkedDelivery);
  assert.equal(packing.orders[0].delivered.checked, review.checkedDelivery);

  const report = buildBuyerPackingPrint({
    ...packing, site: 'Example garden', start: week.start, through: '2026-11-08', practice: true,
    incompleteEvidence: false,
  });
  assert.match(report, /<td>1 kg<\/td><td>1\.00000000000000001 kg<\/td><td>1\.00000000000000001 kg<\/td>/);
});

test('print preserves mixed units, zero, evidence gaps and escaped approved labels', () => {
  const targets = [{ ...vegBox, outlet: 'Veg & <box>', fulfilment: [
    { ...entry, quantity: 0 }, { ...entry, sourceId: 'private-held-record' },
  ] }, market];
  const projected = projectBuyerPackingWeek(siteId, week, targets, projectBuyerFulfilment(targets, [record], checkedOn));
  const report = buildBuyerPackingPrint({
    ...projected, site: 'A & B', start: week.start, through: '2026-11-08', practice: true,
    incompleteEvidence: true,
  });
  assert.match(report, /size:A4 portrait/);
  assert.match(report, /Content-Security-Policy/);
  assert.match(report, /DEMO · Packing and handover sheet/);
  assert.match(report, /A &amp; B/);
  assert.match(report, /Veg &amp; &lt;box&gt;/);
  assert.match(report, /12 bunches/);
  assert.match(report, /0 kg<span class="held">1 held for review<\/span>/);
  assert.match(report, /Some harvest or sale evidence is unavailable/);
  assert.match(report, /Unknown/);
  assert.doesNotMatch(report, /private-held-record|one-harvest|another-site|remaining stock|veg-box/);
});
