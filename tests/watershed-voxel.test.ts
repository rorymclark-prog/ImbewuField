import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  applyModelWatershed,
  applyTool,
  cellIndex,
  createWatershedState,
  GRID_SIZE,
  setWeatherMode,
  stepWatershed,
  undoWatershed,
  type WatershedToolId,
} from '../lib/watershed-voxel.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('all four scenarios initialize a 20x20 voxel grid cleanly', () => {
  for (const level of ['storm', 'frost', 'drought', 'sandbox'] as const) {
    const s = createWatershedState(level);
    assert.equal(s.cells.length, GRID_SIZE * GRID_SIZE);
    assert.ok(s.cells.some((c) => c.feature === 'homestead'), `${level} must include a homestead`);
  }
});

test('all 8 tools mutate terrain cleanly and undo restores the prior elevation and features', () => {
  let state = createWatershedState('sandbox');
  const startElev = state.cells[cellIndex(5, 5)].elevation;

  // Contour lock traces connected same-elevation neighbors for swales
  const swaleRes = applyTool(state, 5, 5, 'swale', { contourLock: true });
  assert.ok(swaleRes.changedIndices.length >= 2, 'contour lock must trace connected cells');
  assert.equal(swaleRes.state.cells[cellIndex(5, 5)].elevation, Math.max(1, startElev - 1));
  assert.equal(swaleRes.state.cells[cellIndex(5, 5)].feature, 'swale');

  // Undo restores exact prior elevation and feature
  const undone = undoWatershed(swaleRes.state);
  assert.equal(undone.cells[cellIndex(5, 5)].elevation, startElev);
  assert.equal(undone.cells[cellIndex(5, 5)].feature, 'none');

  // Exercise remaining 7 tools
  const tools: WatershedToolId[] = ['gabion', 'mulch', 'windbreak', 'guild', 'banana', 'veggie', 'earth'];
  tools.forEach((tool, idx) => {
    const x = 3 + idx * 2;
    const res = applyTool(state, x, 10, tool);
    assert.ok(res.changedIndices.length >= 1, `${tool} must modify at least one cell`);
    state = res.state;
  });
});

test('storm scenario captures far more rain with contour swales and gabions than bare runoff', () => {
  let bare = setWeatherMode(createWatershedState('storm'), 'rain');
  let restored = applyModelWatershed('storm');
  for (let i = 0; i < 16; i++) {
    bare = stepWatershed(bare, 0.25);
    restored = stepWatershed(restored, 0.25);
  }
  assert.ok(
    restored.metrics.waterHarvestPct > bare.metrics.waterHarvestPct + 25,
    `expected restored waterHarvestPct (${restored.metrics.waterHarvestPct}) > bare (${bare.metrics.waterHarvestPct})`,
  );
  assert.ok(
    restored.metrics.restorationScore >= 75,
    `expected restored storm score >= 75, got ${restored.metrics.restorationScore}`,
  );
});

test('frost hollow scenario lowers crop frost exposure when upper windbreak + exit channel are built', () => {
  let bareFrost = setWeatherMode(createWatershedState('frost'), 'frost');
  let managedFrost = applyModelWatershed('frost');
  for (let i = 0; i < 18; i++) {
    bareFrost = stepWatershed(bareFrost, 0.25);
    managedFrost = stepWatershed(managedFrost, 0.25);
  }
  assert.ok(
    managedFrost.metrics.basinFrostPct < bareFrost.metrics.basinFrostPct,
    `expected managed frost (${managedFrost.metrics.basinFrostPct}%) < unmanaged (${bareFrost.metrics.basinFrostPct}%)`,
  );
  assert.ok(
    managedFrost.metrics.restorationScore >= 75,
    `expected restored frost score >= 75, got ${managedFrost.metrics.restorationScore}`,
  );
});

test('drought wadi retains higher root-zone moisture with sand dams and mulch under dry wind', () => {
  let dryBare = setWeatherMode(createWatershedState('drought'), 'wind');
  let savedDam = applyModelWatershed('drought');
  for (let i = 0; i < 16; i++) {
    dryBare = stepWatershed(dryBare, 0.25);
    savedDam = stepWatershed(savedDam, 0.25);
  }
  assert.ok(
    savedDam.metrics.avgMoisturePct > dryBare.metrics.avgMoisturePct + 12,
    `expected sand-dam moisture (${savedDam.metrics.avgMoisturePct}%) well above bare (${dryBare.metrics.avgMoisturePct}%)`,
  );
  assert.ok(
    savedDam.metrics.restorationScore >= 75,
    `expected restored drought score >= 75, got ${savedDam.metrics.restorationScore}`,
  );
});

test('5-language UI copy.json has identical keys and zero emoji icons', () => {
  const copy = JSON.parse(
    readFileSync(path.join(ROOT, 'components/watershed/copy.json'), 'utf8'),
  ) as Record<string, Record<string, unknown>>;
  const langs = ['en', 'zu', 'st', 've', 'ts'];
  const enKeys = Object.keys(copy.en).sort();
  for (const lang of langs) {
    assert.deepEqual(Object.keys(copy[lang]).sort(), enKeys, `key mismatch in copy.json for ${lang}`);
  }
  const raw = readFileSync(path.join(ROOT, 'components/watershed/copy.json'), 'utf8');
  assert.doesNotMatch(raw, /\p{Extended_Pictographic}/u, 'copy.json must stay emoji-free (Lucide only)');
});
