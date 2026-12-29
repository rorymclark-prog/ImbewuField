import assert from 'node:assert/strict';
import test from 'node:test';
import { siteObservations } from '../functions/src/connector/site-observations.ts';

test('advice receives recorded cultivation and site evidence with independent dates and scope', () => {
  const observations = siteObservations(
    { rainfall: 0, rainfallSource: 'grower-entered' },
    {
      savedAt: '2026-07-14T10:00:00.000Z',
      marketType: 'local-market',
      marketEvidence: { notes: 'Grower asked a local seller about stock.', source: 'Discussion at the stall', observedOn: '2026-07-12' },
      soilCondition: 'compacted', soilAmendments: ['compost'], landPrepMethod: 'hand',
      existingCrops: ['herbs'], existingGrowingAreaM2: 17, existingGrowingAreaSource: 'manual',
      farmingPractice: 'experimenting', challenges: ['water', 'erosion'],
      productionConditions: { frost: 'yes', frostMonths: [8, 6, 8, 13, '7'], drainage: 'stays-wet', drySeasonWater: 'limited' },
    },
    {
      localWind: { prevailingFrom: 'NNE', strongestFrom: 'SSW', recordedAt: '2026-06-07T08:30:00+02:00' },
      zones: [
        { id: 'bank-a', feature: 'terrace_bank', name: 'Upper terrace', measuredSlopePct: 0, levelM: 123 },
        { id: 'orchard-a', feature: 'orchard', measuredSlopePct: 23 },
      ],
    },
  );

  assert.deepEqual(observations.rainfall, { annualMm: 0, source: 'grower-entered' });
  assert.equal(observations.field.surveySavedAt, '2026-07-14T10:00:00.000Z');
  assert.equal(observations.field.soilCondition, 'compacted');
  assert.deepEqual(observations.field.soilAmendments, ['compost']);
  assert.deepEqual(observations.field.productionConditions, {
    frost: 'yes', frostMonths: [6, 8], drainage: 'stays-wet', drySeasonWater: 'limited', sunlight: null,
  });
  assert.deepEqual(observations.field.cultivation, {
    existingCrops: ['herbs'], existingGrowingAreaM2: 17, existingGrowingAreaSource: 'manual',
    farmingPractice: 'experimenting', challenges: ['water'],
  });
  assert.deepEqual(observations.localWind, {
    prevailingFrom: 'NNE', strongestFrom: 'SSW', recordedAt: '2026-06-07T08:30:00+02:00', source: 'grower-observed',
  });
  assert.deepEqual(observations.terrain, { wholeSiteSlopePct: null, zoneSlopeReadingsTruncated: false,
    zoneSlopeReadings: [{ zoneId: 'bank-a', name: 'Upper terrace', slopePct: 0, source: 'grower-entered-zone-measurement' }] });
  assert.deepEqual(observations.market, {
    observedOn: '2026-07-12', marketType: 'local-market', independentlyVerified: false,
    notes: 'Grower asked a local seller about stock.', source: 'Discussion at the stall',
  });
});

test('legacy defaults, invalid evidence and unrelated account data cannot become advice inputs', () => {
  const observations = siteObservations(
    { rainfall: 600, elevation: 0 },
    {
      savedAt: '2026-07-14T10:00:00.000Z',
      productionConditions: { frost: 'no', frostMonths: [7], drainage: 'invented', soilReport: 'PRIVATE' },
      marketEvidence: { notes: 'Buyer to verify', observedOn: '2026-02-30', quote: 'PRIVATE' },
      reportedProduction: [{ incomeZar: 20 }], budget: 'PRIVATE', notes: 'PRIVATE', existingGrowingAreaM2: -5,
    },
    {
      slopePct: 11,
      localWind: { prevailingFrom: 'N', strongestFrom: 'BAD', recordedAt: 'invalid' },
      zones: [
        { feature: 'terrace_bank', id: 'bad-percent', measuredSlopePct: -1 },
        { feature: 'terrace_bank', name: 'without ID', measuredSlopePct: 2 },
      ],
    },
  );

  assert.equal(observations.rainfall, null);
  assert.deepEqual(observations.terrain.zoneSlopeReadings, []);
  assert.equal(observations.terrain.wholeSiteSlopePct, null);
  assert.equal(observations.market?.observedOn, null);
  assert.equal(observations.market?.independentlyVerified, false);
  assert.equal(observations.localWind?.strongestFrom, null);
  assert.equal(observations.localWind?.recordedAt, null);
  assert.equal(observations.field.productionConditions.drainage, null);
  assert.deepEqual(observations.field.productionConditions.frostMonths, []);
  assert.equal(observations.field.cultivation.existingGrowingAreaM2, null);
  assert.doesNotMatch(JSON.stringify(observations), /PRIVATE|incomeZar/);
  assert.equal(siteObservations(null, null, null).market, null);
});
