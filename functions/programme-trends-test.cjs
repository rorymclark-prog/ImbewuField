const assert = require('node:assert/strict');
const { test } = require('node:test');
const { indicatorTrend, programmeProductionCoverage } = require('./lib/functions/src/connector/programme-trends.js');

const today = '2026-07-12';
const periods = {
  earlier: { from: '2026-03-01', through: '2026-03-31' },
  later: { from: '2026-07-01', through: today },
};

function observed(code, observedOn, vegetableM2, stapleM2, published = true) {
  return {
    code, observedOn, vegetableM2, stapleM2, published,
    name: 'SYNTHETIC_GARDEN_NAME', evidence: 'SYNTHETIC_MEASUREMENT_NOTE',
    boundaryM2: 1000, updatedAt: '2026-07-12T10:00:00.000Z', updatedBy: 'SYNTHETIC_EDITOR',
  };
}

const rows = [
  observed('synthetic-march-first', periods.earlier.from, 12, 6),
  observed('synthetic-march-last', periods.earlier.through, 4, 8),
  observed('synthetic-july', periods.later.through, 0, 0),
  observed('synthetic-may', '2026-05-01', 100, 25),
  observed('synthetic-private', '2026-07-02', 300, 30, false),
];

test('current observations are counted by the inclusive observation dates rather than edit dates', () => {
  const result = programmeProductionCoverage(rows, periods, false, today);
  assert.equal(result.asOf, today);
  assert.equal(result.visibility, 'organisation');
  assert.match(result.basis, /cannot measure production change or impact/);
  assert.equal(result.sitesOutsidePeriods, 1);
  assert.deepEqual(result.earlier, {
    ...periods.earlier, sites: 2, firstObserved: '2026-03-01', lastObserved: '2026-03-31',
    recordedArea: { vegetableM2: 16, stapleM2: 14, combinedM2: 30, hectares: 0.003 },
  });
  assert.deepEqual(result.later, {
    ...periods.later, sites: 2, firstObserved: '2026-07-02', lastObserved: today,
    recordedArea: { vegetableM2: 300, stapleM2: 30, combinedM2: 330, hectares: 0.033 },
  });
});

test('a measured zero remains distinct from a period with no evidence', () => {
  const result = programmeProductionCoverage([rows[2]], periods, false, today);
  assert.deepEqual(result.earlier, {
    ...periods.earlier, sites: 0, firstObserved: null, lastObserved: null, recordedArea: null,
  });
  assert.deepEqual(result.later.recordedArea, { vegetableM2: 0, stapleM2: 0, combinedM2: 0, hectares: 0 });
});

test('the funder receives coverage counts with no private records or date-sliced measurements', () => {
  const result = programmeProductionCoverage(rows, periods, true, today);
  assert.equal(result.visibility, 'published');
  assert.equal(result.sitesOutsidePeriods, 1);
  assert.deepEqual(result.earlier, { ...periods.earlier, sites: 2 });
  assert.deepEqual(result.later, { ...periods.later, sites: 1 });
  assert.deepEqual(result, programmeProductionCoverage(rows.slice(0, -1), periods, true, today));
  assert.doesNotMatch(JSON.stringify(result), /synthetic|recordedArea|boundaryM2|firstObserved|lastObserved|updatedAt|updatedBy/i);
});

test('impossible, reversed, overlapping and future windows do not produce coverage figures', () => {
  const run = (requested) => programmeProductionCoverage(rows, requested, false, today);
  assert.throws(() => run({ ...periods, earlier: { ...periods.earlier, from: '2026-02-29' } }), { status: 400 });
  assert.throws(() => run({ ...periods, later: { ...periods.later, from: '2026-07-13' } }), { status: 400 });
  assert.throws(() => run({ ...periods, later: { ...periods.later, from: periods.earlier.through } }), { status: 400 });
  assert.throws(() => run({ ...periods, later: { ...periods.later, through: '2026-07-13' } }), { status: 400 });
  assert.doesNotThrow(() => run({ ...periods, later: { ...periods.later, from: '2026-04-01' } }));
});

test('a quarter nobody measured stays visible as missing instead of joining its neighbours', () => {
  const readings = [
    { date: '2026-07-01', actual: 0, evidence: 'SYNTHETIC_NOTE' },
    { date: '2025-12-31', actual: 4, evidence: 'SYNTHETIC_NOTE' },
    { date: '2025-11-02', actual: 9, evidence: 'SYNTHETIC_NOTE' },
    { date: '2026-07-13', actual: 50, evidence: 'SYNTHETIC_NOTE' },
  ];
  assert.deepEqual(indicatorTrend(readings, 'quarter', today), [
    { period: '2025-Q4', from: '2025-10-01', through: '2025-12-31', partial: false, missing: false,
      readings: [{ date: '2025-11-02', actual: 9 }, { date: '2025-12-31', actual: 4 }] },
    { period: '2026-Q1', from: '2026-01-01', through: '2026-03-31', partial: false, missing: true, readings: [] },
    { period: '2026-Q2', from: '2026-04-01', through: '2026-06-30', partial: false, missing: true, readings: [] },
    { period: '2026-Q3', from: '2026-07-01', through: today, partial: true, missing: false,
      readings: [{ date: '2026-07-01', actual: 0 }] },
  ]);
});

test('calendar months keep leap days and a start date cuts only the first period short', () => {
  const trend = indicatorTrend([{ date: '2024-02-10', actual: 1 }, { date: '2024-02-29', actual: 2 }],
    'month', '2024-03-31', '2024-02-15');
  assert.deepEqual(trend.map(({ period, from, through, partial, missing }) => [period, from, through, partial, missing]), [
    ['2024-02', '2024-02-15', '2024-02-29', true, false],
    ['2024-03', '2024-03-01', '2024-03-31', false, true],
  ]);
  assert.deepEqual(trend[0].readings, [{ date: '2024-02-29', actual: 2 }]);
  assert.deepEqual(indicatorTrend([], 'year', '2026-12-31', '2025-01-01').map(row => [row.period, row.missing, row.partial]),
    [['2025', true, false], ['2026', true, false]]);
});

test('no reading and no start date gives no periods, and an unbounded list is refused', () => {
  assert.deepEqual(indicatorTrend([], 'month', today), []);
  assert.throws(() => indicatorTrend([{ date: '1990-01-01', actual: 1 }], 'month', today), { status: 422 });
  assert.equal(indicatorTrend([{ date: '1990-01-01', actual: 1 }], 'year', today).length, 37);
});
