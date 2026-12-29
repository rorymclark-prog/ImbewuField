import test from 'node:test';
import assert from 'node:assert/strict';
import { addVersion, readVersion, readVersionIndex, versionKey, versionIndexKey, type VersionEntry } from '../lib/design-versions.ts';
import { versionForEditing } from '../lib/studio-version-restore.ts';
import type { DesignCanvasState } from '../lib/design-canvas.ts';

const siteId = 'site:-29.00000,31.00000';
const plan: DesignCanvasState = {
  siteId, rev: 3, updatedAt: '2026-03-01T00:00:00Z', step: 'water',
  frame: { centerLng:31, centerLat:-29, zoom:18, imgW:960, imgH:640, mPerPx:0.4 },
  items: [{ id:'tank', defId:'jojo_2500', x:0.2, y:0.3 }], lines:[], zones:[],
};
const entry: VersionEntry = {
  id:'a'.repeat(64), siteId, placeId:'one', name:'Original', createdAt:plan.updatedAt,
  revision:'b'.repeat(64), sourceRevision:'b'.repeat(64), rev:3, author:'studio', items:1, zones:0, lines:0,
};
const original = JSON.stringify(plan);
test('a later assistant layout can never evict a saved original or take over its identity', () => {
  const first = addVersion([], entry, original);
  const next = {...entry, id:'c'.repeat(64), author:'assistant' as const, name:'More shade'};
  const second = addVersion(first.index.entries,next,original);
  assert.deepEqual(readVersionIndex(second.index,siteId,'one'), [next,entry]);
  assert.deepEqual(first.index.entries,[entry]);
  assert.equal(readVersion(first.version,entry),original);
  assert.throws(() => addVersion(second.index.entries,entry,original));
  assert.throws(() => addVersion([],entry,JSON.stringify({...plan, notes:'x'.repeat(910000)})));
  assert.notEqual(versionIndexKey(siteId), versionKey(entry.id));
  assert.throws(() => versionKey('../design_canvas'));
});
test('refuse to restore when another place reuses coordinates or the snapshot metadata disagrees', () => {
  const {index,version} = addVersion([],entry,original);
  assert.throws(() => readVersionIndex(index,siteId,'recreated'));
  assert.throws(() => readVersionIndex(index,'other','one'));
  assert.throws(() => readVersion(version,{...entry,name:'Something else'}));
  for (const patch of [{siteId:'other'}, {rev:4}, {items:[]}])
    assert.throws(() => readVersion({...version,canvasJson:JSON.stringify({...plan,...patch})},entry));
  assert.throws(() => readVersion({...version,canvasJson:'{"items":[],"items":[]}'},entry));
});
test('restoring keeps the current sync clock and navigation and leaves the original immutable', () => {
  const current = {...plan, step:'review' as const, rev:13, items:[]};
  const next = versionForEditing(current,plan);
  assert.equal(next.rev,13);
  assert.equal(next.step,'review');
  assert.deepEqual(next.items,plan.items);
  assert.equal(JSON.stringify(plan),original);
  assert.deepEqual(current.items,[]);
});
test('switches reject other sites, calibration changes and projections clipping real features', () => {
  assert.throws(() => versionForEditing(plan,{...plan,siteId:'elsewhere'}));
  assert.throws(() => versionForEditing(plan,{...plan,scaleFactor:1.2}));
  assert.throws(() => versionForEditing(plan,{...plan,baseMode:'blank'}));
  assert.throws(() => versionForEditing(plan,{...plan,frame:{...plan.frame,centerLat:0}}),/outside/);
  const wider = {...plan, frame:{...plan.frame,imgW:1920}};
  const fitted = versionForEditing(wider,plan);
  assert.ok(Math.abs(fitted.items[0].x - .35) < 1e-8);
  assert.equal(fitted.frame.imgW,1920);
});
