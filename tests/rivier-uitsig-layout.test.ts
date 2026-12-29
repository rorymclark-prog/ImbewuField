import assert from 'node:assert/strict';
import test from 'node:test';
import { describeRivierImageryProvenance, RIVIER_MAP_CAMERA, RIVIER_MAP_LINK, rivierGround, rivierSatelliteFrame } from '../lib/rivier-satellite.ts';
import { ESRI_ATTRIBUTION, MAPBOX_ATTRIBUTION } from '../lib/basemap-imagery.ts';
import { makeMercatorProjector } from '../lib/design-canvas.ts';
import type { FeatureCollection, Polygon } from 'geojson';
import { fieldBlockRectangleFootprint } from '../lib/bed-block.ts';
import { computeCanvasFrame, normaliseCanvasState, projectorForFrame, type PlacedItem, type ZoneShape } from '../lib/design-canvas.ts';
import { designSiteIdFromLocation, mergeFarmShapesIntoDesignState } from '../lib/design-studio.ts';
import { fingerprintGrowerWorkflowSource, inspectGrowerWorkflowSource } from '../lib/international/grower-workflow-source.ts';
import {
  buildRivierUitsigStorageSeeds, RIVIER_UITSIG_BANKS, RIVIER_UITSIG_BEDS,
  RIVIER_UITSIG_FIELDS, RIVIER_UITSIG_SITE, RIVIER_UITSIG_SITE_ID,
} from '../lib/rivier-uitsig-layout.ts';

const seeds = buildRivierUitsigStorageSeeds();
const raw = JSON.parse(seeds[`imbewu_design_canvas_${RIVIER_UITSIG_SITE_ID}`]);
const canvas = normaliseCanvasState(raw, RIVIER_UITSIG_SITE_ID);
assert.ok(canvas);

test('Rivier highlights the image on screen throughout a failed source switch and its retry', () => {
  const view = { satellite: true, safe: false, failed: false, loading: false, alternative: false,
    canCompare: true, credit: MAPBOX_ATTRIBUTION };
  const fallback = describeRivierImageryProvenance({ ...view, imageryError: 'Esri denied access.' });
  assert.equal(fallback.active, 'mapbox');
  assert.equal(fallback.providerLabel, MAPBOX_ATTRIBUTION);
  assert.match(fallback.captureDateNote, /unknown/);
  assert.match(fallback.fallbackNotice ?? '', /denied.*Showing Mapbox.*Esri to retry/);
  const retrying = describeRivierImageryProvenance({ ...view, loading: true });
  assert.equal(retrying.active, 'mapbox');
  assert.match(retrying.fallbackNotice ?? '', /Trying Esri/);
  const recovered = describeRivierImageryProvenance({ ...view, credit: ESRI_ATTRIBUTION });
  assert.equal(recovered.active, 'esri');
  assert.equal(recovered.fallbackNotice, null);
  assert.match(recovered.captureDateNote, /archive/);
  const failedSwitch = describeRivierImageryProvenance({ ...view, alternative: true, credit: ESRI_ATTRIBUTION });
  assert.equal(failedSwitch.active, 'esri');
  assert.match(failedSwitch.fallbackNotice ?? '', /Mapbox to retry/);
  for (const change of [{ alternative: true }, { canCompare: false }]) {
    assert.equal(describeRivierImageryProvenance({ ...view, ...change }).fallbackNotice, null);
  }
  for (const change of [{ failed: true }, { safe: true }, { satellite: false }, { loading: true, credit: undefined }]) {
    assert.equal(describeRivierImageryProvenance({ ...view, ...change }).active, undefined);
  }
});

test('the four approximate fields produce the same blank frame at readback', () => {
  assert.equal(designSiteIdFromLocation(RIVIER_UITSIG_SITE), RIVIER_UITSIG_SITE_ID);
  const shapes: FeatureCollection<Polygon> = JSON.parse(seeds.imbewu_farm_shapes);
  assert.equal(shapes.features.length, 4);
  assert.deepEqual(RIVIER_UITSIG_FIELDS.map(field => [field.id, field.approximateAreaHa]),
    [['F01', 1.04], ['F02', 1.36], ['F03', 1.242], ['V01', 0.846]]);
  const merged = mergeFarmShapesIntoDesignState(shapes, {
    siteId: RIVIER_UITSIG_SITE_ID, layers: [], generatedPlan: null, updatedAt: canvas.updatedAt,
  }, RIVIER_UITSIG_SITE_ID);
  assert.ok(merged.layers.every(layer => layer.layerType === 'cultivation'));
  assert.deepEqual(computeCanvasFrame(merged.layers, RIVIER_UITSIG_SITE.lat, RIVIER_UITSIG_SITE.lon).frame, canvas.frame);
  assert.equal(canvas.baseMode, 'blank');
  assert.equal(canvas.blankMPerPx, canvas.frame.mPerPx);
  assert.ok(Math.abs(canvas.frame.centerLat - 0.5) < 0.01 && Math.abs(canvas.frame.centerLng - 0.5) < 0.01);
  assert.ok(!canvas.customBase);
});

test('only the sixteen attached bed rectangles enter the checked capacity', async () => {
  for (const bank of canvas.zones) {
    assert.equal(bank.fieldBlock?.mode, 'beds');
    assert.equal(canvas.items.filter(item => item.fieldBlockId === bank.id).length, 8);
  }
  const checked = await fingerprintGrowerWorkflowSource(inspectGrowerWorkflowSource({
    kind: 'studio-canvas', sourceId: RIVIER_UITSIG_SITE_ID, sourceRevision: 'rivier-layout-fixture', raw,
  }));
  assert.equal(checked.status, 'ready');
  if (checked.status !== 'ready') return;
  assert.equal(checked.heldBeds.length, 0);
  assert.deepEqual(checked.beds.map(bed => bed.id), RIVIER_UITSIG_BEDS.map(bed => bed.id));
  assert.ok(checked.measuredAreas.every(bed => bed.basis === 'explicit-saved-dimensions'));
  assert.ok(Math.abs(checked.beds.reduce((sum, bed) => sum + bed.areaM2, 0) - 460.8) < 1e-9);
});

test('projected outlines and native footprint corners preserve the source scale and orientation', () => {
  const shapes: FeatureCollection<Polygon> = JSON.parse(seeds.imbewu_farm_shapes);
  const origin = RIVIER_UITSIG_FIELDS[0].outlineM[0];
  const coordinate = shapes.features[0].geometry.coordinates[0][0];
  const project = projectorForFrame(canvas.frame);
  const [anchorX, anchorY] = project(coordinate);
  const widthM = canvas.frame.imgW * canvas.frame.mPerPx;
  const heightM = canvas.frame.imgH * canvas.frame.mPerPx;
  const metres = ([x, y]: readonly number[]) => [origin[0] + (x - anchorX) * widthM, origin[1] - (y - anchorY) * heightM];
  const assertNear = (actual: readonly number[], expected: readonly number[], label: string) => {
    assert.ok(Math.hypot(actual[0] - expected[0], actual[1] - expected[1]) < 0.025, label);
  };

  for (const [index, field] of RIVIER_UITSIG_FIELDS.entries()) {
    const mapped = shapes.features[index].geometry.coordinates[0];
    assert.equal(mapped.length, field.outlineM.length);
    mapped.forEach((coordinate, vertex) => assertNear(metres(project(coordinate)), field.outlineM[vertex], field.id));
  }
  for (const [index, bank] of RIVIER_UITSIG_BANKS.entries()) {
    const points: ZoneShape['points'] = canvas.zones[index].points;
    assert.equal(points.length + 1, bank.outlineM.length);
    points.forEach((point, vertex) => assertNear(metres(point), bank.outlineM[vertex], bank.id));
  }
  for (const [index, bed] of RIVIER_UITSIG_BEDS.entries()) {
    const item: PlacedItem = canvas.items[index];
    assert.equal(item.wM, 1.2);
    assert.equal(item.hM, 24);
    assert.ok(item.wM && item.hM);
    const footprint = fieldBlockRectangleFootprint({ ...item, wM: item.wM, hM: item.hM }, canvas.frame).map(metres);
    for (const corner of bed.outlineM.slice(0, -1)) {
      assert.ok(footprint.some(([x, y]) => Math.hypot(x - corner[0], y - corner[1]) < 0.025), bed.label);
    }
  }
});

test('satellite pixels line up with the original KML at all four fields without moving practice beds', () => {
  const view = rivierSatelliteFrame(canvas.frame);
  const position = makeMercatorProjector(view.centerLng, view.centerLat, view.zoom, view.imgW, view.imgH, 0, 0);
  const drawing = projectorForFrame(canvas.frame);
  const shapes: FeatureCollection<Polygon> = JSON.parse(seeds.imbewu_farm_shapes);
  // Source vertices from the original field survey drawing, not generated from the transform.
  const firstCorners = [[30.1006389, -29.4268333], [30.1009222, -29.4274583],
    [30.1032417, -29.4262222], [30.0994028, -29.4276917]];
  for (const [i, point] of firstCorners.entries()) {
    const [x, y] = position(point);
    const [u, v] = drawing(shapes.features[i].geometry.coordinates[0][0]);
    assert.ok(Math.abs(x - u * view.imgW) < 0.3 && Math.abs(y - v * view.imgH) < 0.3, 'KML corner ' + i);
  }
  assert.equal(canvas.frame.centerLat, raw.frame.centerLat);
  assert.equal(canvas.frame.centerLng, raw.frame.centerLng);
});

test('wider imagery doubles coverage while the normal map opens on the ground, without a practice pin', () => {
  const saved = JSON.stringify(canvas.frame);
  const view = rivierSatelliteFrame(canvas.frame);
  const wide = rivierSatelliteFrame(canvas.frame, true);
  assert.equal(wide.zoom, view.zoom - 1);
  assert.ok(Math.abs(wide.centerLng - RIVIER_MAP_CAMERA.longitude) < 0.00001);
  assert.ok(Math.abs(wide.centerLat - RIVIER_MAP_CAMERA.latitude) < 0.00001);
  assert.equal(RIVIER_MAP_LINK, '/farmer?locate=rivier-uitsig');
  const project = makeMercatorProjector(wide.centerLng, wide.centerLat, wide.zoom, wide.imgW, wide.imgH, 0, 0);
  const draw = projectorForFrame(canvas.frame);
  const shapes: FeatureCollection<Polygon> = JSON.parse(seeds.imbewu_farm_shapes);
  const [u,v] = draw(shapes.features[3].geometry.coordinates[0][0]);
  const [x,y] = project([30.0994028, -29.4276917]);
  assert.ok(Math.abs(2*x - wide.imgW/2 - u*wide.imgW) < 0.3);
  assert.ok(Math.abs(2*y - wide.imgH/2 - v*wide.imgH) < 0.3);
  assert.equal(JSON.stringify(canvas.frame), saved);
});

test('default wide view and detail view both keep all four traced fields inside frame bounds', () => {
  const shapes: FeatureCollection<Polygon> = JSON.parse(seeds.imbewu_farm_shapes);
  assert.deepEqual(RIVIER_UITSIG_FIELDS.map(field => field.id), ['F01', 'F02', 'F03', 'V01']);
  assert.equal(shapes.features.length, 4);
  for (const wide of [true, false]) {
    const view = rivierSatelliteFrame(canvas.frame, wide);
    const project = makeMercatorProjector(view.centerLng, view.centerLat, view.zoom, view.imgW, view.imgH, 0, 0);
    for (const [index, field] of RIVIER_UITSIG_FIELDS.entries()) {
      for (const coord of shapes.features[index].geometry.coordinates[0]) {
        const [x, y] = project(rivierGround([coord[0], coord[1]]));
        assert.ok(x >= 0 && x <= view.imgW && y >= 0 && y <= view.imgH,
          `${field.id} vertex escaped the satellite frame (wide=${wide})`);
      }
    }
  }
});
