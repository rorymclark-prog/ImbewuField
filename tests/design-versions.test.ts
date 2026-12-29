import test from 'node:test';
import assert from 'node:assert/strict';
import { addVersion, readVersion, readVersionIndex, versionKey, versionIndexKey, type VersionEntry } from '../lib/design-versions.ts';
import { versionForEditing } from '../lib/studio-version-restore.ts';
import { changeMapNote, finishSketch, type MapSketchNote } from '../lib/map-sketch.ts';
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

test('pencil notes follow the same ground as the plan when reopening a wider view', () => {
  const note: MapSketchNote = {id:'n', text:'Swale?', points:[[.2,.3],[.6,.7]]};
  const marked = changeMapNote(plan, plan, 'n', note);
  assert.equal(marked.lines.length, 0);
  assert.equal(marked.items, plan.items);
  assert.equal(plan.mapSketchNotes, undefined);
  const reopened = versionForEditing({...plan,frame:{...plan.frame,imgW:1920}}, marked);
  assert.deepEqual(reopened.mapSketchNotes?.[0].points[0], [reopened.items[0].x,reopened.items[0].y]);
  assert.equal(reopened.mapSketchNotes?.[0].text, note.text);
  assert.deepEqual(changeMapNote(marked, marked, 'n', null).mapSketchNotes, []);
  assert.throws(() => changeMapNote(marked, plan, 'n', note));
  assert.throws(() => changeMapNote({...plan,rev:4}, plan, 'n', note));
  assert.throws(() => changeMapNote({...plan,siteId:'elsewhere'}, plan, 'n', note));
  assert.throws(() => changeMapNote(plan, plan, 'n', {...note, text:'  '}));
});

test('a pen tap is not a line and long strokes retain their ends and turns', () => {
  assert.deepEqual(finishSketch([[.5,.5],[.5,.5]], 960,640), []);
  assert.deepEqual(finishSketch([[.5,.5],[1.5,.5]], 960,640), []);
  const path = Array.from({length:501}, (_,i): [number,number] => [i/500, i%2 ? .4 : .6]);
  const reduced = finishSketch(path,960,640);
  assert.ok(reduced.length <= 80 && reduced.length > 2);
  assert.deepEqual(reduced.at(-1),path.at(-1));
  assert.deepEqual(reduced[0],path[0]);
  assert.deepEqual(finishSketch([[0,0],[.5,0],[1,0],[1,1]],960,640), [[0,0],[1,0],[1,1]]);
});
