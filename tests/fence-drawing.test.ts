import test from 'node:test';
import assert from 'node:assert/strict';
import { fenceDrawing, fenceJoins, fenceSegmentsWithGates, halfOpenGate, type NormPoint } from '../lib/boundary-geometry';

// The crèche's own saved fence: two outer lines, an inner branch and a pond ring.
const frame = { imgW: 960, imgH: 640, mPerPx: 0.2467116 };
const B: NormPoint[] = [[0.536326,0.4780974],[0.6139686,0.4374284],[0.6336492,0.5033823],[0.652331,0.5693371],[0.5987822,0.614044],[0.5401773,0.6567255],[0.4751025,0.7055027],[0.4408849,0.7293853],[0.4065177,0.6406084],[0.377888,0.5543636],[0.3579727,0.5239333]];
const A: NormPoint[] = [[0.3979864,0.4721341],[0.4139222,0.4599401],[0.4531801,0.4375753],[0.4959708,0.4218045],[0.5341009,0.4060379],[0.5438022,0.4506869]];
const C: NormPoint[] = [[0.5042632,0.5933238],[0.526368,0.6623204]];
const pond: NormPoint[] = [[0.45,0.733],[0.47,0.722],[0.484,0.772],[0.465,0.786],[0.45,0.733]];
const existing = [B, A, C].map(points => ({ points, status: 'existing' }));
const metres = (a: NormPoint, b: NormPoint) => Math.hypot((a[0]-b[0])*960, (a[1]-b[1])*640) * frame.mPerPx;

test('a fence saved in pieces is drawn closed and the saved lines never change', () => {
  const lines = [...existing, { points: pond, status: 'proposed' }], before = JSON.stringify(lines);
  const joins = fenceJoins(lines, frame);
  assert.equal(joins.length, 3, 'two missing pieces of the ring and the inner fence reaching it');
  const gaps = joins.map(j => j.gapM).sort((a, b) => a - b);
  assert.ok(gaps[0] < 1.5 && Math.abs(gaps[1] - 4.66) < 0.1 && Math.abs(gaps[2] - 12.5) < 0.3, String(gaps));
  assert.ok(joins.every(j => j.status === 'existing'));
  assert.equal(JSON.stringify(lines), before);
});

test('a gate-sized gap is drawn as a gate to check and a long gap as fence', () => {
  const { runs, gates } = fenceDrawing(existing, [], frame);
  assert.equal(gates.length, 1);
  assert.equal(gates[0].inferred, true);
  assert.ok(Math.abs(gates[0].widthM - 4.66) < 0.1);
  assert.equal(runs.length, 5, 'three saved lines, one closing run and the branch join');
});

test('a placed gate fills its own gap with fence either side', () => {
  const gate = { x: 0.54573, y: 0.46141, wM: 3.5, rot: 75, status: 'existing' };
  const { runs, gates } = fenceDrawing(existing, [gate], frame);
  assert.deepEqual(gates.map(g => [g.widthM, g.inferred]), [[3.5, false]]);
  for (const run of runs) for (const end of [run.points[0], run.points.at(-1)!])
    assert.ok(metres(end, [gate.x, gate.y]) > 1.3, 'no fence crosses the opening');
});

test('a closed ring, a lane, a three-sided yard and a lone line keep their real openings', () => {
  const m = (x: number, y: number): NormPoint => [x / (960 * frame.mPerPx), y / (640 * frame.mPerPx)];
  assert.deepEqual(fenceJoins([{ points: pond }], frame), []);
  assert.deepEqual(fenceJoins([{ points: [m(10,10), m(60,10)] }, { points: [m(10,13), m(60,13)] }], frame), []);
  assert.deepEqual(fenceJoins([{ points: [m(10,10), m(40,10), m(40,40), m(10,40)] }], frame), []);
  assert.deepEqual(fenceJoins([{ points: [m(10,10), m(60,10)] }], frame), []);
  assert.deepEqual(fenceJoins(existing, { ...frame, mPerPx: 0 }), []);
  // One line traced nearly all the way round closes on itself.
  assert.equal(fenceJoins([{ points: [m(10,12), m(10,40), m(40,40), m(40,10), m(12,10)] }], frame).length, 1);
});

test('a gate standing past the last post does not cut a second opening', () => {
  const unit = { imgW: 100, imgH: 100, mPerPx: 1 };
  const [run] = fenceSegmentsWithGates([[0, 0], [0.5, 0]], [{ x: 0.51, y: 0, wM: 2 }], unit);
  assert.deepEqual(run, [[0, 0], [0.5, 0]]);
  const [cut] = fenceSegmentsWithGates([[0, 0], [0.5, 0]], [{ x: 0.505, y: 0, wM: 2 }], unit);
  assert.ok(Math.abs(cut[1][0] - 0.495) < 1e-9);
});

test('gates stand half open, wide ones with two leaves', () => {
  assert.equal(halfOpenGate(0.9).leaves.length, 1);
  const wide = halfOpenGate(3.5);
  assert.deepEqual(wide.posts, [[-1.75, 0], [1.75, 0]]);
  assert.equal(wide.leaves.length, 2);
  for (const [hinge, tip] of wide.leaves) assert.ok(Math.abs(Math.hypot(tip[0]-hinge[0], tip[1]-hinge[1]) - 1.75) < 1e-9 && tip[1] < 0);
});
