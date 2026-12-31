import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { groundFeatureLayer, type GroundFeatureKind } from '../lib/design-canvas.ts';
import { GROUND_FEATURES } from '../lib/design-elements.ts';

// PLACE-THEN-VANISH, for ground features. app/design/page.tsx cannot be rendered here (this repo
// has no React test harness — see tests/design-diet.test.ts for the same source-pinning approach
// used for other page.tsx-level behaviour), so this test pins the fix at both the level a unit
// test CAN reach:
//
// 1. Every GroundFeatureKind (house/patio/lawn/…, traced on the Base step) resolves through
//    groundFeatureLayer to a layer key the guard actually knows how to force on — 'ground' or
//    'planting', never a third value the effect below wouldn't cover.
// 2. app/design/page.tsx contains the force-on guard, in the same shape as the two existing water
//    guards immediately above it (armed → the shape's layer switches on), rather than the
//    "arm and never touch a layer" code the Base step chips used to run.
//
// Without the guard: a farmer who turns "Existing" off (a normal declutter action, done from a
// totally different step) and later returns to Base to trace one more house/patio/lawn ring gets
// a shape that saves, and ticks the step-guide off, but never appears on their own screen —
// DesignCanvas.tsx gates every ground-feature ring's render on
// `activeLayers[groundFeatureLayer(z.feature)]` with no exception for "just drawn".

const page = readFileSync(new URL('../app/design/page.tsx', import.meta.url), 'utf8');

test('every ground feature kind resolves to a layer the guard can force on', () => {
  const kinds = Object.keys(GROUND_FEATURES) as GroundFeatureKind[];
  assert.ok(kinds.length > 0);
  for (const kind of kinds) {
    const layer = groundFeatureLayer(kind);
    assert.ok(
      layer === 'ground' || layer === 'planting',
      `groundFeatureLayer('${kind}') returned '${layer}', which the page's areaFeature guard does not know about`,
    );
  }
});

test('arming a ground-feature area tool force-shows its own layer, like the water tools already do', () => {
  // The guard must react to `areaFeature` (what the Base-step chips and the step-guide's "Do
  // this" arm) and route it through the exact function that decides the shape's render layer —
  // not a hand-rolled second copy that could drift from groundFeatureLayer.
  assert.match(
    page,
    /useEffect\(\(\) => \{\s*if \(!areaFeature\) return;\s*const key = groundFeatureLayer\(areaFeature\);\s*setActiveLayers\(/,
    'no effect forces the ground/planting layer on when areaFeature is armed — a Base-step trace can save invisibly',
  );
  // And it must be wired to the same setter the water guards use, so a farmer's traced ring
  // actually reaches the ActiveLayers state the canvas renders from.
  assert.match(page, /\[areaFeature\]\);/);
});

import { datedBaseMap, type VersionEntry } from '../lib/design-versions.ts';
import { uniqueAnnualFlight, type HistoricalPhoto } from '../lib/studio-photo-history.ts';
import { zoneLayerKey } from '../lib/design-layer-membership.ts';
import { ELEMENT_CATALOG, DESIGN_LAYER_KEYS, type DesignLayerState } from '../lib/design-elements.ts';
import ts from 'typescript';

test('a later garden, a recovery copy and another site cannot displace the corrected historical base', () => {
  const versions = ['2019 Base Map','2019 Base Map — Single platform','Future layout','Before restoring','2019 Base Map'].map(
    (name,i) => ({siteId:i===4?'other':'garden', name, createdAt:'2026-12-0'+(i+1)}) as VersionEntry);
  const base = datedBaseMap(versions,'garden');
  assert.equal(base?.entry,versions[1]);
  assert.equal(base?.year,'2019');
  assert.equal(datedBaseMap(versions.slice(2),'garden'),null);
  const rows = ['after_2022-06-28.png','before_2019-07-07.png'].map((name,i) =>
    ({original:{name},draft:{id:String(i)}}) as HistoricalPhoto);
  assert.equal(uniqueAnnualFlight(rows,'2019'),'1');
  assert.equal(uniqueAnnualFlight([...rows,rows[1]],'2019'),'');
  assert.equal(uniqueAnnualFlight(rows,'2020'),'');
});

test('proposed garden polygons leave Existing and follow Planting even when a later survey has existing beds', () => {
  for (const feature of ['veg_garden','orchard'] as const) {
    assert.equal(zoneLayerKey({feature,status:'proposed'}),'planting');
    assert.equal(zoneLayerKey({feature,status:'existing'}),'ground');
    assert.equal(zoneLayerKey({feature}),'ground');
  }
  assert.equal(zoneLayerKey({feature:'house',status:'proposed'}),'structures');
  assert.equal(zoneLayerKey({feature:'driveway',status:'proposed'}),'access');
});

test('each Studio view replaces the previous overlays without inheriting optional layers', () => {
  const definitions = page.slice(page.indexOf('const ELEMENT_LAYER_KEYS'),page.indexOf('// Pre-seed mapping'));
  const js = ts.transpileModule(definitions,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  const focus = new Function('ELEMENT_CATALOG', js+';return applyStepFocus;')(ELEMENT_CATALOG) as (step:string)=>DesignLayerState;
  for (const step of ['base','sector','water','earthworks','zones','planting','structures','review','glossy']) {
    const layers = focus(step);
    assert.deepEqual(Object.keys(layers).sort(),[...DESIGN_LAYER_KEYS].sort());
    assert.equal(layers.sector,step==='sector');
    assert.equal(layers.contours,step==='water'||step==='earthworks');
    assert.equal(layers.zones,['zones','review','glossy'].includes(step));
    // A new thematic view starts without the blanket recorded-area fill.
    assert.equal(layers.ground,['base','review','glossy'].includes(step));
    assert.equal(layers.boundary,true);
    assert.equal(layers.labels,true);
    if (step==='base'||step==='sector') {
      assert.equal(layers.planting||layers.water||layers.structures||layers.earthworks,false);
    }
    layers.sector = !layers.sector;
    assert.equal(focus(step).sector,step==='sector');
  }
});

import { historicalBaseView, type DesignCanvasState } from '../lib/design-canvas.ts';

test('a dated base keeps its original gate and fence, never future rows, zones or water lines', () => {
  const source = {step:'review', items:[{id:'gate',status:'existing'},{id:'bed',status:'proposed'}],
    lines:[{id:'fence',status:'existing'},{id:'drip',status:'proposed'}],
    zones:[{id:'roof',feature:'house'},{id:'rows',feature:'veg_garden',status:'proposed'},
      {id:'effort',zone:1,status:'existing'}]} as unknown as DesignCanvasState;
  const before = JSON.stringify(source);
  const view = historicalBaseView(source);
  assert.deepEqual([...view.items,...view.lines,...view.zones].map(x => x.id),['gate','fence','roof']);
  assert.equal(JSON.stringify(source),before);
});
