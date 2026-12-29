import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { DesignCanvasState, CanvasFrame } from '../lib/design-canvas.ts';
import type { MapRefLayers } from '../lib/base-layers.ts';
import { compareLayouts, readComparison, reviewContent } from '../lib/garden-options.ts';
import { openReview, placementProblem } from '../lib/garden-review.ts';

const frame: CanvasFrame = { centerLat: -30, centerLng: 30, zoom: 18, imgW: 500, imgH: 250, mPerPx: 0.1, satDataUrl: null };
const refs: MapRefLayers = { boundary: [[.1,.1],[.9,.1],[.9,.9],[.1,.9]], house: [[.6,.5],[.8,.5],[.8,.8],[.6,.8]], driveway: [] };
const plan: DesignCanvasState = {
  siteId: 'site:-30.00000,30.00000', step: 'review', rev: 3, frame,
  updatedAt: '2026-01-01T00:00:00.000Z', zones: [], lines: [],
  items: [
    { id: 'ref', defId: 'jojo_1000', x: .25, y: .25, status: 'existing' },
    { id: 'bed', defId: 'raised_bed', x: .75, y: .25, wM: 2, hM: 3, status: 'proposed', rot: 90, note: 'Retain this note' },
    { id: 'row', defId: 'veg_bed', x: .5, y: .25, fieldBlockId: 'field', status: 'proposed' },
    { id: 'old', defId: 'bench', x: .5, y: .75 },
  ],
};
const move = (itemId = 'bed', x = .25, y = .75) => ({ itemId, x, y });
const one = (...moves: ReturnType<typeof move>[]) => ({options:[{moves}]});
const request = { anchorId: 'ref', options: [{moves:[move()]}, {moves:[move('bed', .5, .5)]}] };
const token = (owner: string) => Buffer.from(JSON.stringify({version: 1, request, stamp:
  createHash('sha256').update(reviewContent(owner, plan, request)).digest('hex')})).toString('base64url');

test('each alternative starts from the same plan and preserves measurements, other items and private notes', () => {
  const snapshot = structuredClone(plan);
  const [a,b] = compareLayouts(plan, request);
  assert.deepEqual(plan, snapshot);
  assert.equal(a.differences[0].changeToReferencePercent, -50); // Non-square frame
  assert.deepEqual(a.preview.items[1], {...snapshot.items[1], x:.25,y:.75});
  assert.equal(a.preview.items[0], plan.items[0]);
  assert.equal(b.preview.items[1].x, .5);
  assert.equal(a.preview.zones, plan.zones);
  assert.equal(a.preview.lines, plan.lines);
  assert.equal(a.preview.frame, plan.frame);
});

test('rejects existing, ambiguous, missing and managed items, duplicate moves, no-ops and changes to a reference', () => {
  for (const id of ['old','ref','row','absent']) assert.throws(() => compareLayouts(plan, one(move(id))));
  assert.throws(() => compareLayouts(plan, one(move(), move())));
  assert.throws(() => compareLayouts(plan, one(move('bed',.75,.25))));
  assert.throws(() => compareLayouts(plan, {...request, anchorId:'bed'}));
  assert.throws(() => compareLayouts(plan, {...request, anchorId:'missing'}));
  assert.throws(() => compareLayouts({...plan, items:[...plan.items,plan.items[1]]},request));
});

test('a pasted link cannot inject extra fields, invalid positions or duplicate suggestions', () => {
  for (const n of [-1,1.01,NaN,Infinity]) assert.throws(() => readComparison(one(move('bed',n))));
  assert.throws(() => readComparison({options:[{moves:[{...move(),status:'existing'}]}]}));
  assert.throws(() => readComparison({options:Array(4).fill(request.options[0])}));
  assert.throws(() => readComparison({options:[{moves:[move(), move('second')]},{moves:[move('second'),move()]}]}));
  assert.throws(() => readComparison({options:[]}));
});

test('review links stop working after a different sign-in, a revision, a changed site or tampering', async () => {
  const link = token('user');
  assert.deepEqual(await openReview(link,'user',plan), request);
  await assert.rejects(openReview(link,'other',plan));
  await assert.rejects(openReview(link,'user',{...plan,rev:4}));
  await assert.rejects(openReview(link,'user',{...plan,siteId:'different'}));
  const edited = Buffer.from(link,'base64url').toString().replace('0.75','0.78');
  await assert.rejects(openReview(Buffer.from(edited).toString('base64url'),'user',plan));
  await assert.rejects(openReview('x'.repeat(6001),'user',plan));
});

test('checks the full rotated bed footprint against the boundary, house and other items, even if its centre fits', () => {
  const check = (x:number,y:number) => placementProblem(compareLayouts(plan,one(move('bed',x,y)))[0].preview, new Set(['bed']), frame, refs);
  assert.equal(check(.25,.75), null);
  assert.match(check(.12,.75)!, /outside/);
  assert.match(check(.59,.65)!, /building/);
  assert.match(check(.25,.25)!, /overlap/);
  assert.match(placementProblem(plan,new Set(['bed']),frame,{...refs,boundary:[]})!,/boundary/);
});

test('the same revision can open at a different Studio step, but a retired symbol cannot crash the preview', async () => {
  assert.deepEqual(await openReview(token('user'),'user',{...plan,step:'planting'}),request);
  const old = {...plan,items:[{...plan.items[0],defId:'unavailable'}, ...plan.items.slice(1)]};
  const stamp = createHash('sha256').update(reviewContent('user',old,request)).digest('hex');
  const link = Buffer.from(JSON.stringify({version:1,stamp,request})).toString('base64url');
  await assert.rejects(openReview(link,'user',old),/item sizes/);
});

test('a rotated bank in the co-design preview grows down its measured long axis instead of becoming a solid block', async () => {
  const { buildObject } = await import('../components/sim/engine-build.ts');
  const { buildSimScene } = await import('../lib/sim/scene.ts');
  const drawing: DesignCanvasState = { ...plan, items: [
    { ...plan.items[1], defId: 'mulch_bank', wM: 0.5, hM: 8, rot: 270 },
  ] };
  const ctx = { ground:{height:()=>0}, materials:{} } as unknown as Parameters<typeof buildObject>[0];
  const shapes = buildSimScene(drawing,{name:'test',lat:frame.centerLat});
  const bank = shapes.objects.find(o => o.id === 'bed')!;
  const before = structuredClone(bank);
  const model = buildObject(ctx,bank,1,360);
  assert.deepEqual(bank,before);
  assert.ok(model.closed && model.outline.length===4);
  assert.ok(model.inst.length>1 && model.inst.every(i=>i.pool==='tuft'));
  const span = (axis: number) => {
    const coords = model.inst.map(i => i.m.elements[axis]);
    return Math.max(...coords)-Math.min(...coords);
  };
  assert.ok(Math.abs(span(12)-8)<0.2 && span(14)<0.5, 'the long axis should now run across the map');
});
