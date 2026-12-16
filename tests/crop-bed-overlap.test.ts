import assert from 'node:assert/strict';
import test from 'node:test';

import { cropByKey } from '@/lib/crop-catalog';
import {
  bedEntryMonth, bedOverlapFraction, bedOverlapWarning, benchmarkAreaConflictDetails, harvestEndMonthForCrop,
  type PlanBed, type Planting,
} from '@/lib/crop-plan';

const bed: PlanBed = { id: 'bed-1', label: 'Bed 1', areaM2: 12 };

function planting(id: string, cropKey: string, sowMonth: number, areaFraction = 1): Planting {
  return { id, bedId: bed.id, cropKey, sowMonth, areaFraction };
}

function pickerWarning(candidate: Planting, saved: Planting[], month: number, year = 2026) {
  const crop = cropByKey(candidate.cropKey);
  assert.ok(crop);
  return bedOverlapWarning(
    candidate.bedId, bedEntryMonth(candidate.sowMonth, crop), harvestEndMonthForCrop(candidate.sowMonth, crop),
    candidate.areaFraction ?? 1, saved, candidate.id, { now: { year, month }, candidate },
  );
}

test('a saved December tray sowing warns before its January bed reservation is double-booked', () => {
  const cabbage = planting('cabbage', 'cabbage', 12);
  const radish = planting('radish', 'radish', 12);

  assert.deepEqual(pickerWarning(radish, [cabbage], 12)?.clashes, [{ cropName: 'Cabbage', months: [1] }]);
  assert.equal(bedOverlapFraction(bed.id, 12, 1, [cabbage]), 1);
  assert.deepEqual(benchmarkAreaConflictDetails([cabbage, radish], [bed], 12).map(conflict =>
    conflict.plantings.map(row => row.plantingId)), [['cabbage', 'radish']]);
});

test('successions using the same half of a bed at different times leave the other half available', () => {
  const saved = [planting('december', 'radish', 12, 0.5), planting('april', 'radish', 4, 0.5)];
  const cabbage = planting('cabbage', 'cabbage', 11, 0.5);

  assert.equal(pickerWarning(cabbage, saved, 11), null);
  assert.equal(bedOverlapFraction(bed.id, 12, 6, saved), 0.5);
  assert.deepEqual(benchmarkAreaConflictDetails([...saved, cabbage], [bed], 11), []);
});

test('the warning lists only months over capacity and the peak simultaneous share', () => {
  const saved = [planting('december', 'radish', 12, 0.5), planting('january', 'radish', 1, 0.5)];
  const cabbage = planting('cabbage', 'cabbage', 11, 0.5);

  assert.deepEqual(pickerWarning(cabbage, saved, 11), {
    committedFraction: 1, totalFraction: 1.5, cropNames: ['Radish'], clashes: [{ cropName: 'Radish', months: [1] }],
  });
});

test('a finished observation does not double-book the same sowing month next year', () => {
  const saved = { ...planting('past-crop', 'radish', 1), existing: true };
  const candidate = planting('next-crop', 'radish', 1);

  assert.equal(pickerWarning(candidate, [saved], 11), null);
  assert.equal(pickerWarning(saved, [candidate], 11), null, 'the picker also checks an observed candidate in its own year');
});

test('a crop already growing in December keeps its January reservation', () => {
  const saved = { ...planting('observed', 'radish', 12), existing: true };
  const candidate = planting('new-year', 'radish', 1);

  assert.deepEqual(pickerWarning(candidate, [saved], 1, 2027)?.clashes, [{ cropName: 'Radish', months: [1] }]);
});

test('a dated starter only holds its saved year and needs a confirmed sowing after it is missed', () => {
  const candidate = planting('december', 'radish', 12);
  const january = planting('starter', 'radish', 1);

  assert.deepEqual(pickerWarning(candidate, [{ ...january, once: '2027-01' }], 12)?.clashes,
    [{ cropName: 'Radish', months: [1] }]);
  assert.equal(pickerWarning(candidate, [{ ...january, once: '2026-01' }], 12), null);
  assert.equal(pickerWarning(candidate, [{ ...january, once: '2027-01', awaitingSowingConfirmation: true }], 12), null);
  assert.equal(pickerWarning(candidate, [{ ...january, existing: true, confirmedOnceSowing: '2026-01' }], 12), null);
  const decemberStarter = { ...planting('missed-starter', 'radish', 12), once: '2026-12' };
  assert.equal(pickerWarning(january, [decemberStarter], 1, 2027), null, 'an unsettled stamp does not prove sowing');
});

test('recurring December and January sowings warn when their next occurrences first meet', () => {
  const saved = planting('december', 'radish', 12);
  const candidate = planting('january', 'radish', 1);

  assert.deepEqual(pickerWarning(candidate, [saved], 1)?.clashes, [{ cropName: 'Radish', months: [1] }]);
  assert.equal(bedOverlapFraction(bed.id, 1, 2, [saved]), 1);
});
