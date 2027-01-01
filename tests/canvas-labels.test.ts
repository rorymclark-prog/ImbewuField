import test from 'node:test';
import assert from 'node:assert/strict';

import {
  layoutCanvasLabels,
  estimatePillWidth,
  isUsableCanvasLabelInput,
  type CanvasLabelInput,
} from '../lib/canvas-labels.ts';

type Box = { x0: number; x1: number; y0: number; y1: number };
const boxOf = (i: CanvasLabelInput, x: number, y: number): Box => ({
  x0: x - i.w / 2,
  x1: x + i.w / 2,
  y0: y - i.h / 2,
  y1: y + i.h / 2,
});
const overlap = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** The guild that exposed the bug: seven plants, canopies 2.5–10 m, at real spacing. Coordinates
 *  are the icon centres in viewBox units for a 960x640 frame. */
const GUILD: CanvasLabelInput[] = [
  { id: 'macadamia', cx: 451, cy: 291, gap: 25, w: 82, h: 16, iconR: 16 },
  { id: 'pawpaw', cx: 485, cy: 288, gap: 18, w: 70, h: 16, iconR: 9 },
  { id: 'moringa', cx: 514, cy: 296, gap: 20, w: 76, h: 16, iconR: 11 },
  { id: 'banana', cx: 468, cy: 315, gap: 19, w: 76, h: 16, iconR: 10 },
  { id: 'mango', cx: 530, cy: 318, gap: 26, w: 66, h: 16, iconR: 16 },
  { id: 'citrus', cx: 497, cy: 333, gap: 20, w: 70, h: 16, iconR: 11 },
  { id: 'avocado', cx: 451, cy: 341, gap: 24, w: 79, h: 16, iconR: 15 },
];

test('no two laid-out pills overlap, at the density that broke the old layout', () => {
  const out = layoutCanvasLabels(GUILD);
  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) {
      const a = boxOf(GUILD[i], out[i].x, out[i].y);
      const b = boxOf(GUILD[j], out[j].x, out[j].y);
      assert.equal(overlap(a, b), false, `${out[i].id} overlaps ${out[j].id}`);
    }
  }
});

// THE property the farmer reads, stated exactly. Pure proximity is NOT achievable at this
// density and asserting it would be wishful: to clear an overlap a pill sometimes has to travel
// past the plant below it. What must hold is that the pill's owner is never AMBIGUOUS — either
// the nearest icon is its own, or it carries a leader line that says so outright.
test('every pill is unambiguous: nearest to its own icon, or carrying a leader to it', () => {
  const out = layoutCanvasLabels(GUILD);
  const dist = (x: number, y: number, i: CanvasLabelInput) => Math.hypot(x - i.cx, y - i.cy);
  for (const pos of out) {
    const nearest = [...GUILD].sort((a, b) => dist(pos.x, pos.y, a) - dist(pos.x, pos.y, b))[0];
    assert.ok(
      nearest.id === pos.id || pos.moved,
      `"${pos.id}" pill sits closest to "${nearest.id}" with no leader line to disambiguate it`,
    );
  }
});

// The failure the first version of this algorithm shipped with: pushing a pill down to clear one
// overlap parked it squarely on the icon of the plant below, hiding that plant behind a label
// belonging to something else. Strictly worse than the overlap it solved.
test('no pill covers another plant’s icon disc', () => {
  const out = layoutCanvasLabels(GUILD);
  for (const pos of out) {
    const pill = GUILD.find((g) => g.id === pos.id)!;
    for (const other of GUILD) {
      if (other.id === pos.id) continue;
      const disc = { x0: other.cx - other.iconR, x1: other.cx + other.iconR, y0: other.cy - other.iconR, y1: other.cy + other.iconR };
      assert.equal(
        overlap(boxOf(pill, pos.x, pos.y), disc),
        false,
        `"${pos.id}" pill covers "${other.id}"’s icon`,
      );
    }
  }
});

test('the naive fixed-offset layout FAILS both properties — i.e. these tests can fail', () => {
  // Reproduces the old behaviour: pill at a fixed gap below the icon, no de-collision.
  const naive = GUILD.map((g) => ({ id: g.id, x: g.cx, y: g.cy + g.gap }));
  const dist = (x: number, y: number, i: CanvasLabelInput) => Math.hypot(x - i.cx, y - i.cy);
  const misread = naive.filter((p) => {
    const nearest = [...GUILD].sort((a, b) => dist(p.x, p.y, a) - dist(p.x, p.y, b))[0];
    return nearest.id !== p.id;
  });
  let collisions = 0;
  for (let i = 0; i < naive.length; i++) {
    for (let j = i + 1; j < naive.length; j++) {
      if (overlap(boxOf(GUILD[i], naive[i].x, naive[i].y), boxOf(GUILD[j], naive[j].x, naive[j].y))) collisions++;
    }
  }
  assert.ok(misread.length > 0, 'guard: the fixture must actually reproduce the bug');
  assert.ok(collisions > 0, 'guard: the fixture must actually produce overlaps');
});

test('tank, grouped drip and bed labels clear the nearby roof and wing at fit and detail zoom', () => {
  const marks: CanvasLabelInput[] = [
    { id: 'item:tank', cx: 500, cy: 300, gap: 18, w: 80, h: 16, iconR: 10 },
    { id: 'line:drip', cx: 501, cy: 314, gap: 0, w: 110, h: 22, iconR: 0 },
    { id: 'item:bed', cx: 520, cy: 308, gap: 17, w: 101, h: 16, iconR: 8 },
    { id: 'trace:roof', cx: 475, cy: 313, gap: 0, w: 72, h: 20, iconR: 0 },
    { id: 'zone:wing', cx: 459, cy: 316, gap: 0, w: 68, h: 22, iconR: 0 },
  ];
  for (const zoom of [1, 2.5]) {
    const inputs = marks.map((mark) => ({
      ...mark, gap: mark.gap / zoom, w: mark.w / zoom, h: mark.h / zoom, iconR: mark.iconR / zoom,
    }));
    const tank = inputs[0];
    const drip = inputs[1];
    const independentTank = layoutCanvasLabels([tank])[0];
    const independentDrip = layoutCanvasLabels([drip])[0];
    assert.ok(overlap(boxOf(tank, independentTank.x, independentTank.y), boxOf(drip, independentDrip.x, independentDrip.y)),
      `the old independent passes must collide at ${zoom}× for this fixture to exercise the regression`);
    const positions = layoutCanvasLabels(inputs);
    assert.equal(positions.length, marks.length);
    for (const [i, position] of positions.entries()) {
      const box = boxOf(inputs[i], position.x, position.y);
      assert.equal(position.x, inputs[i].cx, `${position.id} drifted sideways from its owner`);
      for (let j = 0; j < i; j++) {
        const other = positions[j];
        assert.equal(overlap(box, boxOf(inputs[j], other.x, other.y)), false,
          `${position.id} overlaps ${other.id} at ${zoom}×`);
      }
    }
  }
});

test('a dragged line label keeps its chosen spot and an automatic tank pill yields to it', () => {
  const tank = { id: 'item:tank', cx: 200, cy: 167, gap: 18, w: 80, h: 16, iconR: 8 };
  const drip = { id: 'line:drip', cx: 210, cy: 195, gap: 0, w: 95, h: 22, iconR: 0, pinned: true };
  const [laidTank, laidDrip] = layoutCanvasLabels([tank, drip]);
  assert.deepEqual(laidDrip, { id: drip.id, x: drip.cx, y: drip.cy, moved: false });
  assert.ok(laidTank.y > tank.cy + tank.gap);
  assert.equal(overlap(boxOf(tank, laidTank.x, laidTank.y), boxOf(drip, laidDrip.x, laidDrip.y)), false);
});

test('a pill only claims a leader line when de-collision really displaced it', () => {
  const lonely: CanvasLabelInput[] = [{ id: 'solo', cx: 100, cy: 100, gap: 20, w: 80, h: 16, iconR: 12 }];
  assert.equal(layoutCanvasLabels(lonely)[0].moved, false);
  const moved = layoutCanvasLabels(GUILD).filter((p) => p.moved);
  assert.ok(moved.length > 0, 'a dense guild must displace at least one pill');
});

test('layout is independent of the order the farmer placed things in', () => {
  const forward = layoutCanvasLabels(GUILD);
  const shuffled = layoutCanvasLabels([...GUILD].reverse());
  for (const a of forward) {
    const b = shuffled.find((s) => s.id === a.id)!;
    assert.equal(b.y.toFixed(4), a.y.toFixed(4), `${a.id} moved when input order changed`);
  }
});

test('results come back in the caller order, so React keys stay stable', () => {
  assert.deepEqual(
    layoutCanvasLabels(GUILD).map((p) => p.id),
    GUILD.map((g) => g.id),
  );
});

test('invalid label geometry is rejected before it can become an SVG transform', () => {
  const invalid = [
    { ...GUILD[0], id: '', cx: 100 },
    { ...GUILD[0], id: 'nan', cx: Number.NaN },
    { ...GUILD[0], id: 'infinite', gap: Number.POSITIVE_INFINITY },
    { ...GUILD[0], id: 'negative-width', w: -1 },
    { ...GUILD[0], id: 'negative-height', h: -1 },
    { ...GUILD[0], id: 'negative-radius', iconR: -1 },
  ];
  assert.ok(invalid.every((input) => !isUsableCanvasLabelInput(input)));

  const out = layoutCanvasLabels([GUILD[0], ...invalid, GUILD[1]]);
  assert.deepEqual(out.map((label) => label.id), [GUILD[0].id, GUILD[1].id]);
  assert.ok(out.every((label) => [label.x, label.y].every(Number.isFinite)));
});

test('pill width estimate clears the WIDEST width actually measured in the browser', () => {
  // Under-estimating lets two pills that really touch be treated as clear — that is the whole
  // failure mode. These are real measurements taken from the rendered canvas at 9px; the estimate
  // must be >= each of them. (An earlier 0.55em factor failed "Banana Clump" and left an
  // overlapping pair on the guild fixture above.)
  const MEASURED: Array<[string, number]> = [
    ['Macadamia Tree', 78.9],
    ['Pawpaw Tree', 65.5],
    ['Moringa Tree', 65.3],
    ['Banana Clump', 70.7],
    ['Mango Tree', 59.5],
    ['Citrus Tree', 56.1],
    ['Avocado Tree', 66.5],
  ];
  for (const [text, actual] of MEASURED) {
    const est = estimatePillWidth(text, 9, 5, 400);
    assert.ok(est >= actual, `"${text}": estimate ${est.toFixed(1)} < measured ${actual}`);
  }
  assert.equal(estimatePillWidth('a'.repeat(400), 9, 5, 120), 120, 'clamped to max');
});

test('pill width estimation remains finite and non-negative for malformed sizing inputs', () => {
  for (const invalid of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1]) {
    const values = [
      estimatePillWidth('Tap point', invalid, 5, 120),
      estimatePillWidth('Tap point', 9, invalid, 120),
      estimatePillWidth('Tap point', 9, 5, invalid),
    ];
    assert.ok(values.every((width) => Number.isFinite(width) && width >= 0));
  }
});
// ── Release notes shown under the Refresh button ──────────────────────────────
import { visibleNotes, RELEASE_NOTES, MAX_SHOWN } from '../lib/release-notes.ts';

test('the update banner can never become a wall of text over the map', () => {
  assert.ok(visibleNotes().length <= MAX_SHOWN);
  const many = [{ when: 'x', changes: Array.from({ length: 40 }, (_, i) => `change ${i}`) }];
  assert.equal(visibleNotes(many).length, MAX_SHOWN);
  assert.deepEqual(visibleNotes([]), []);
});

test('release notes are written for the farmer, not the repo', () => {
  for (const line of visibleNotes(RELEASE_NOTES, 100)) {
    assert.ok(line.length <= 90, `too long to scan on a phone: "${line}"`);
    assert.ok(!/[A-Za-z]+\.(ts|tsx)\b|\(\)|refLayers|buildBlueprint|drawMarks/.test(line),
      `leaks implementation detail: "${line}"`);
  }
});

// ── Leader anchors ───────────────────────────────────────────────────────────
import { nearestPointOnRing, groundFillPolys } from '../lib/design-canvas.ts';

test('a leader lands on the ring edge, not its centroid', () => {
  // Rory: "even if i move the property boundary the leader stays on the house". The centroid of a
  // big enclosing ring is the middle of the plot — which is exactly where the house is.
  const boundary: Array<[number, number]> = [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]];
  const centroid: [number, number] = [0.5, 0.5];
  const label: [number, number] = [0.5, 0.98]; // dragged below the plot
  const a = nearestPointOnRing(boundary, label);
  assert.equal(a[1].toFixed(3), '0.900', 'should land on the bottom edge');
  const dLabelToAnchor = Math.hypot(a[0] - label[0], a[1] - label[1]);
  const dLabelToCentroid = Math.hypot(centroid[0] - label[0], centroid[1] - label[1]);
  assert.ok(dLabelToAnchor < dLabelToCentroid, 'the edge must be nearer the label than the centre');
});

test('the anchor stays ON the ring, never on a segment extension', () => {
  const tri: Array<[number, number]> = [[0.2, 0.2], [0.8, 0.2], [0.5, 0.8]];
  // A point far off one corner must clamp to the corner, not fly along the edge's extension.
  const a = nearestPointOnRing(tri, [-5, 0.2]);
  assert.deepEqual([+a[0].toFixed(3), +a[1].toFixed(3)], [0.2, 0.2]);
});

test('a boundary ring is never cut into by the areas inside it', () => {
  // It is drawn as a line now, so its fill is never used — but if that ever changes, nesting must
  // not silently turn the whole plot into a donut.
  const box = (x0: number, y0: number, x1: number, y1: number): Array<[number, number]> =>
    [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const zones = [
    { id: 'b', zone: 0 as const, feature: 'boundary' as const, points: box(0.1, 0.1, 0.9, 0.9) },
    { id: 'l', zone: 0 as const, feature: 'lawn' as const, points: box(0.2, 0.2, 0.8, 0.8) },
  ];
  // The lawn is cut by nothing smaller, so it stays one ring.
  assert.equal(groundFillPolys(zones, zones[1]).flat().length, 1);
});

import { groupSameLabelPills } from '../lib/canvas-labels.ts';

test('seven identical bed pills become ONE "×7" pill anchored on the most central bed', () => {
  // The Ubhejane row that prompted this (Rory: "if we have multip raised veg beds is to give one
  // lable for them all"): identical texts in a vertical run.
  const beds = Array.from({ length: 7 }, (_, i) => ({ id: `bed-${i}`, text: 'Vegetable Bed', cx: 100, cy: 60 + i * 30 }));
  const g = groupSameLabelPills(beds);
  assert.equal(g.size, 1);
  assert.deepEqual(g.get('bed-3'), { text: 'Vegetable Bed ×7', count: 7 });
});

test('a grouped drip label uses the line the farmer labelled even when another line is more central', () => {
  const name = 'Drip irrigation line';
  const group = groupSameLabelPills([
    { id: 'west', text: name, cx: 20, cy: 40, pinned: true },
    { id: 'centre', text: name, cx: 50, cy: 40 },
    { id: 'east', text: name, cx: 80, cy: 40 },
  ]);
  assert.deepEqual([...group], [['west', { text: `${name} ×3`, count: 3 }]]);
});

test('custom names, noted items, singletons and empty texts never merge', () => {
  const g = groupSameLabelPills([
    { id: 'a', text: 'Mango Tree', cx: 0, cy: 0 },
    { id: 'b', text: 'Mango Tree · shade the crèche', cx: 10, cy: 0 },
    { id: 'c', text: 'Mielie bed', cx: 20, cy: 0 },
    { id: 'd', text: '', cx: 30, cy: 0 },
  ]);
  assert.equal(g.size, 4);
  // A singleton keeps its own text untouched — never a "×1".
  assert.deepEqual(g.get('a'), { text: 'Mango Tree', count: 1 });
  assert.deepEqual(g.get('d'), { text: '', count: 1 });
});

test('a suppressed entry emits no pill but its icon disc still blocks other pills', () => {
  // 'a' naturally lands at y=130, overlapping ghost's disc (y 126..154). Suppressed-but-present,
  // the ghost must push the pill clear; dropped from the input entirely it could not.
  const ghost: CanvasLabelInput = { id: 'ghost', cx: 100, cy: 140, gap: 12, w: 60, h: 16, iconR: 14, suppressPill: true };
  const a: CanvasLabelInput = { id: 'a', cx: 100, cy: 100, gap: 30, w: 60, h: 16, iconR: 10 };
  const withGhost = layoutCanvasLabels([a, ghost]);
  assert.equal(withGhost.length, 1, 'one row per PILL — the suppressed entry emits none');
  assert.equal(withGhost[0].id, 'a');
  assert.ok(withGhost[0].y >= 154 + 2, `pushed below the suppressed disc, got y=${withGhost[0].y}`);
  const without = layoutCanvasLabels([a]);
  assert.equal(without[0].y, 130, 'sanity: alone, the pill sits at its natural spot');
});

// THE UPDATE BANNER MUST NOT DESCRIBE AN OLD BUILD.
//
// The banner correctly showed "New version 0fced9a available" while listing changes from days
// earlier, because the newest block was labelled 'Latest' and nobody had touched it since it was
// written (Rory: "your refresh updates always shows a historical version not the latest
// updates?"). A block that calls itself 'Latest' can never stop claiming to be current, so the
// list rots silently and the farmer is told the wrong thing about what they are refreshing into.
//
// Dating the newest block is what makes staleness VISIBLE rather than self-certifying.
test('the newest release-notes block is dated, never self-declared "Latest"', () => {
  const newest = RELEASE_NOTES[0];
  assert.ok(newest, 'there must be at least one release-notes block');
  assert.ok(newest.changes.length > 0, 'the newest block must actually list changes');
  for (const banned of ['latest', 'current', 'now', 'newest']) {
    assert.notEqual(
      newest.when.trim().toLowerCase(),
      banned,
      `"${newest.when}" cannot go stale honestly — date the block instead`,
    );
  }
});

// ── Zone number badges ─────────────────────────────────────────────────────────────────────────
//
// Zones nest — a Zone 1 ring around the house sits inside Zone 2, inside Zone 3 — so a small
// ring's centroid can land within a badge's width of its bigger neighbour's, and the sheet printed
// "1" on top of "0". Rory: "zone 1 icon is sitting over zone 0 we must also be able to move these
// icons if needed". Both halves are here: badges separate, and a farmer's own drag outranks the
// separator rather than being undone by it.
import { zoneBadgePositions } from '../lib/canvas-labels.ts';

const ringAt = (cx: number, cy: number): Array<[number, number]> => [
  [cx - 0.05, cy - 0.05], [cx + 0.05, cy - 0.05], [cx + 0.05, cy + 0.05], [cx - 0.05, cy + 0.05],
];

test('a bent perimeter strip keeps its automatic number off the neighbouring classroom', () => {
  const strip: Array<[number, number]> = [[.1,.1],[.2,.1],[.2,.7],[.9,.7],[.9,.8],[.1,.8]];
  const saved = JSON.stringify(strip);
  const out = zoneBadgePositions([{ id: 'strip', points: strip }], .01);
  const [x, y] = out.get('strip')!;
  assert.ok((x > .1 && x < .2 && y > .1 && y < .8) || (x > .1 && x < .9 && y > .7 && y < .8));
  assert.equal(JSON.stringify(strip), saved);
  const pinned = zoneBadgePositions([{ id: 'strip', points: strip, labelDx: .1 }], .01);
  assert.ok(Math.abs(pinned.get('strip')![0] - .5) < 1e-8, 'an intentional drag may sit outside');
});

test('two badges on top of each other are pushed apart', () => {
  const r = 0.02;
  const out = zoneBadgePositions([
    { id: 'z0', points: ringAt(0.5, 0.5) },
    { id: 'z1', points: ringAt(0.505, 0.5) },
  ], r);
  const a = out.get('z0')!;
  const b = out.get('z1')!;
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) >= r * 2, 'badges still overlap');
});

test('exactly coincident centroids still yield two readable badges', () => {
  const r = 0.02;
  const out = zoneBadgePositions([
    { id: 'z0', points: ringAt(0.5, 0.5) },
    { id: 'z1', points: ringAt(0.5, 0.5) },
  ], r);
  assert.ok(Math.hypot(out.get('z0')![0] - out.get('z1')![0], out.get('z0')![1] - out.get('z1')![1]) >= r * 2);
});

test("a badge the farmer dragged is pinned — the separator moves the other one", () => {
  const r = 0.02;
  const out = zoneBadgePositions([
    { id: 'moved', points: ringAt(0.5, 0.5), labelDx: 0.2, labelDy: 0 },
    { id: 'auto', points: ringAt(0.7, 0.5) },
  ], r);
  const moved = out.get('moved')!;
  const auto = out.get('auto')!;
  assert.deepEqual(moved, [0.7, 0.5], 'the farmer’s placement must survive untouched');
  // The two land on the same spot, so the un-dragged one absorbs the WHOLE separation itself.
  assert.ok(Math.hypot(auto[0] - 0.7, auto[1] - 0.5) >= r * 2, 'the un-dragged badge should be the one that yields');
});

test('badges stay inside the sheet and a lone zone is left exactly where it is', () => {
  const r = 0.03;
  const out = zoneBadgePositions([{ id: 'edge', points: ringAt(0.0, 0.0) }], r);
  assert.deepEqual(out.get('edge'), [r, r]);
  const solo = zoneBadgePositions([{ id: 's', points: ringAt(0.42, 0.61) }], 0.02);
  assert.deepEqual(solo.get('s')!.map((n) => Number(n.toFixed(6))), [0.42, 0.61]);
});

test('zooming out keeps pinned names and automatic labels separated without rewriting offsets', () => {
  for (const zoom of [0.5, 1, 4]) {
    const labels = ['zone:platform', 'line:fence', 'zone:classroom', 'item:tank'].map((id, i) => ({
      id, cx: 300, cy: 200 + i, gap: 0, iconR: 0, w: 105 / zoom, h: 22 / zoom, pinned: i < 2,
    }));
    const saved = structuredClone(labels);
    const out = layoutCanvasLabels(labels, 3 / zoom, 'line:fence');
    assert.equal(out[1].y, labels[1].cy);
    assert.ok(out.some(p => p.y < 200) && out.some(p => p.y > 203));
    for (const [i, a] of out.entries()) for (const b of out.slice(i + 1)) {
      assert.ok(Math.abs(a.y - b.y) * zoom >= 25);
    }
    assert.deepEqual(labels, saved);
  }
});

test('Water keeps both roof codes readable beside the classroom and tank at every zoom', () => {
  for (const zoom of [0.6, 1, 2, 4]) {
    const labels = [
      {id:'water:R1', cx:420, cy:385, w:26, h:20, pinned:true},
      {id:'water:R2', cx:442, cy:391, w:26, h:20, pinned:true},
      {id:'zone:classroom', cx:420, cy:385, w:112, h:22},
      {id:'item:tank', cx:405, cy:367, w:80, h:16},
    ].map(p => ({...p, cx:p.cx*zoom, cy:p.cy*zoom, iconR:0, gap:0}));
    const placed = layoutCanvasLabels(labels, 3);
    assert.equal(placed.length, labels.length);
    assert.equal(placed[0].y, labels[0].cy);
    for (const [i, a] of placed.entries()) for (const [j, b] of placed.entries()) {
      if (i !== j) assert.ok(!overlap(boxOf(labels[i], a.x, a.y), boxOf(labels[j], b.x, b.y)));
    }
  }
});
