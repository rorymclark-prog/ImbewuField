import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAX_SATELLITE_SHIFT_M, NO_SHIFT, alignmentReport, clampShift, describeShift, savedShift, shiftChecked, shiftPixels, shiftedFrame } from '../lib/satellite-shift.ts';
import { ESRI_ATTRIBUTION, MAPBOX_ATTRIBUTION, providerOfCredit } from '../lib/basemap-imagery.ts';
import { projectorForFrame } from '../lib/design-canvas.ts';
import { versionForEditing } from '../lib/studio-version-restore.ts';
import { savedDesignChanges } from '../lib/saved-design-changes.ts';
import type { DesignCanvasState } from '../lib/design-canvas.ts';

const siteId = 'site:-27.65875,31.95423';
const frame = { centerLng: 31.95423, centerLat: -27.65875, zoom: 18.1, imgW: 960, imgH: 640, mPerPx: 0.24671 };
const checkedAt = '2027-01-02T10:00:00.000Z';
const refLayers = { boundary: [], house: [], driveway: [] };
const plan: DesignCanvasState = { siteId, rev: 3, updatedAt: checkedAt, step: 'base', frame, items: [], lines: [], zones: [] };

test('a picture moved east and north puts the same roof further right and up by that many metres', () => {
  const view = shiftedFrame(frame, { eastM: 4, northM: 1.5 });
  // A roof in the provider's picture, at the middle of the drawing before the move.
  const roof: [number, number] = [frame.centerLng, frame.centerLat];
  const [x0, y0] = projectorForFrame(frame)(roof), [x1, y1] = projectorForFrame(view)(roof);
  const px = [(x1 - x0) * frame.imgW, (y1 - y0) * frame.imgH];
  assert.ok(Math.abs(px[0] * frame.mPerPx - 4) < 0.1, String(px[0] * frame.mPerPx));
  assert.ok(px[0] > 0 && px[1] < 0);
  assert.ok(Math.abs(px[0] / -px[1] - 4 / 1.5) < 0.01);
  // The live slide before the refetch and the refetched picture must agree, or it jumps on release.
  const slide = shiftPixels(frame, NO_SHIFT, { eastM: 4, northM: 1.5 });
  assert.ok(Math.abs(slide[0] - px[0]) < 0.05 && Math.abs(slide[1] - px[1]) < 0.05, JSON.stringify({ slide, px }));
});

test('no shift leaves the view untouched, and a slide back to the painted place is nothing', () => {
  assert.equal(shiftedFrame(frame, null), frame);
  assert.equal(shiftedFrame(frame, NO_SHIFT), frame);
  assert.deepEqual(shiftPixels(frame, { eastM: 2, northM: 3 }, { eastM: 2, northM: 3 }), [0, 0]);
});

test('a damaged or missing entry means unchecked, and zero means someone looked', () => {
  const good = { eastM: 0, northM: 0, checkedAt };
  assert.equal(savedShift({ esri: good }, 'esri'), good);
  assert.equal(savedShift({ esri: good }, 'mapbox'), null);
  assert.equal(savedShift({ esri: good }, null), null);
  for (const bad of [null, 4, 'x', {}, { ...good, eastM: '4' }, { ...good, northM: NaN },
    { ...good, eastM: MAX_SATELLITE_SHIFT_M + 1 }, { ...good, checkedAt: 5 }])
    assert.equal(savedShift({ esri: bad }, 'esri'), null);
  for (const bad of [undefined, null, 'esri', 3]) assert.equal(savedShift(bad, 'esri'), null);
});

// Found on the real page: one nudge, or "Put picture back", read as "lined up" and would have let
// an AI map through with nobody having confirmed the fit.
test('moving the picture is not the same as confirming it lines up', () => {
  const moved = { eastM: 3.5, northM: -1.5 };
  assert.equal(savedShift({ esri: moved }, 'esri'), moved);
  assert.equal(shiftChecked({ esri: moved }, 'esri'), false);
  assert.equal(shiftChecked({ esri: { eastM: 0, northM: 0 } }, 'esri'), false);
  assert.equal(shiftChecked({ esri: { ...moved, checkedAt } }, 'esri'), true);
  assert.equal(shiftChecked({ esri: { ...moved, checkedAt } }, 'mapbox'), false);
  assert.equal(alignmentReport(undefined, 'esri'), 'unchecked');
  assert.deepEqual(alignmentReport({ esri: moved }, 'esri'), { ...moved, confirmed: false });
  assert.deepEqual(alignmentReport({ esri: { ...moved, checkedAt } }, 'esri'), { ...moved, checkedAt, confirmed: true });
  const glossy = readFileSync('components/design/DesignGlossy.tsx', 'utf8');
  assert.match(glossy, /satelliteSource && !shiftChecked\(state\.satelliteShift, satelliteSource\)/);
});

test('a move is held to a sane distance and described in plain words', () => {
  assert.deepEqual(clampShift({ eastM: 99, northM: -99 }), { eastM: MAX_SATELLITE_SHIFT_M, northM: -MAX_SATELLITE_SHIFT_M });
  assert.deepEqual(clampShift({ eastM: NaN, northM: 0.1 + 0.2 }), { eastM: 0, northM: 0.3 });
  assert.equal(describeShift({ eastM: 4, northM: -1.6 }), '4.0 m east, 1.6 m south');
  assert.equal(describeShift(NO_SHIFT), 'not moved');
});

test('the credit on the pixels names the provider, and an unknown credit names none', () => {
  assert.equal(providerOfCredit(ESRI_ATTRIBUTION), 'esri');
  assert.equal(providerOfCredit(MAPBOX_ATTRIBUTION), 'mapbox');
  for (const credit of [undefined, null, '', 'Someone else']) assert.equal(providerOfCredit(credit), null);
});

test('opening an older copy keeps the picture where it was lined up, and a copy without one stays clean', () => {
  const esri = { eastM: 3.5, northM: -1, checkedAt };
  assert.deepEqual(versionForEditing({ ...plan, satelliteShift: { esri } }, plan).satelliteShift, { esri });
  assert.ok(!('satelliteShift' in versionForEditing(plan, plan)));
});

test('the list of changes names a moved picture', () => {
  const changes = JSON.stringify(savedDesignChanges({ state: plan, refLayers, frame }, { state: { ...plan, satelliteShift: { esri: { eastM: 1, northM: 0, checkedAt } } }, refLayers, frame }));
  assert.match(changes, /Satellite picture position/);
});

// Two fingerprints of one drawing. If only one sees the shift, a map drawn on the old picture
// looks current on one side and stale on the other.
test('Studio and the connector fingerprint the shift in the same place', () => {
  const studio = readFileSync('components/design/DesignGlossy.tsx', 'utf8');
  const connector = readFileSync('functions/src/connector/studio-maps.ts', 'utf8');
  assert.match(studio, /blankMPerPx: s\.blankMPerPx, satelliteShift: s\.satelliteShift,/);
  assert.match(connector, /blankMPerPx, satelliteShift,\s/);
});

// Found on a real garden with a dated base map: the button opened the read-only 2019 map, which
// has no arrows, so nobody could line anything up from there.
test('"Move the picture" opens the working base, where the arrows are', () => {
  const page = readFileSync('app/design/page.tsx', 'utf8');
  assert.match(page, /onLineUpPicture=\{\(\) => \{ setStep\('base'\); setEditBase\(true\); \}\}/);
  // The reset must only run off the Base step, or it would undo the line above.
  assert.match(page, /if \(terrainStep !== 'base'\) setEditBase\(false\);/);
});
