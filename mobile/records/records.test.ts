import test from 'node:test';
import assert from 'node:assert/strict';
import { productionDraft, storedQuantity } from './production-data.ts';
import { plotPlan, readPlans } from './plan-data.ts';

test('a count uses its recorded unit and cannot become weight evidence', () => {
  assert.deepEqual(productionDraft(' Vegetable harvest ', '2,5', 'crates'), {
    crop: 'Vegetable harvest',
    quantity: 2.5,
    unit: 'crates',
    kg: null,
  });
  assert.equal(productionDraft('Eggs', '2,5', 'eggs'), null);
  assert.equal(productionDraft('Eggs', '12 eggs', 'eggs'), null);
  assert.equal(productionDraft('Eggs', '0', 'eggs'), null);
  assert.equal(storedQuantity({ unit: 'eggs', quantity: 12, kg: 12 }), null);
  assert.equal(storedQuantity({ quantity: 12, kg: 12 }), null);
  assert.deepEqual(storedQuantity({ kg: 2.5 }), { quantity: 2.5, unit: 'kg', kg: 2.5 });
});

const site = 'site:-30.00000,30.00000';
const updatedAt = '2026-01-02T10:00:00Z';
const drawing = {
  siteId: site,
  updatedAt,
  frame: { imgW: 800, imgH: 400 },
  items: [{ x: 0.125, y: 0.2, defId: 'rain_barrel' }],
  zones: [
    {
      feature: 'boundary',
      points: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    },
  ],
  lines: [
    {
      kind: 'path',
      points: [
        [0.125, 0.2],
        [0.25, 0.45],
      ],
    },
  ],
};

test('a plan keeps registered proportions and never moves saved geometry', () => {
  const snapshot = JSON.stringify({ [site]: drawing });
  const places = { places: [{ lat: -30, lon: 30, id: 'place-1', name: 'Named garden' }] };
  const [plan] = readPlans(snapshot, undefined, {}, places);
  assert.equal(plan.title, 'Named garden');
  assert.equal(plan.features[0].status, 'existing');
  assert.deepEqual(plan.features[1].paths, [drawing.lines[0].points]);
  assert.deepEqual(plan.features[2].paths, [[[0.125, 0.2]]]);
  const plot = plotPlan(plan);
  assert.ok(plot);
  const [[start, end]] = plot.features[1].paths;
  assert.equal(end[0] - start[0], end[1] - start[1]);
  assert.deepEqual(plot.features[2].paths[0][0], start);
  assert.equal(JSON.stringify({ [site]: drawing }), snapshot);
});

test('a sync tombstone hides drawings older than the deletion but allows a later new start', () => {
  const canvas = JSON.stringify({ [site]: drawing });
  assert.deepEqual(
    readPlans(canvas, undefined, { sites: { [site]: Date.parse(updatedAt) + 1 } }, undefined),
    [],
  );
  assert.equal(
    readPlans(canvas, undefined, { sites: { [site]: Date.parse(updatedAt) - 1 } }, undefined).length,
    1,
  );
});

test('mapped polygons preserve interior holes and reject an outline with a missing vertex', () => {
  const outer = [
    [30, -30],
    [30.1, -30],
    [30.1, -30.1],
    [30, -30.1],
    [30, -30],
  ];
  const hole = [
    [30.01, -30.01],
    [30.02, -30.01],
    [30.02, -30.02],
    [30.01, -30.01],
  ];
  const mapped = JSON.stringify({
    [site]: {
      siteId: site,
      updatedAt,
      layers: [
        {
          siteId: site,
          layerType: 'property_boundary',
          geometry: { type: 'Polygon', coordinates: [outer, hole] },
        },
        {
          siteId: site,
          layerType: 'access',
          geometry: { type: 'LineString', coordinates: [[30, -30], null, [30.1, -30.1]] },
        },
      ],
    },
  });
  const [plan] = readPlans(undefined, mapped, undefined, undefined);
  assert.equal(plan.features.length, 1);
  assert.deepEqual(plan.features[0].paths, [outer, hole]);
  assert.equal(plotPlan(plan)?.features[0].paths.length, 2);
});
