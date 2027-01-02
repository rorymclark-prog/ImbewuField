// Render-only geometry for cutting a measured break in the drawn boundary/fence line where a
// placed Gate item crosses it (docs/RENDER-GEOMETRY-CLEANUP-TODO.md: "Let a placed driveway gate
// create a measured break in the rendered fence/boundary line. The gate must be close to that line
// and the break must use the gate's actual width and orientation."). This module only decides WHAT
// to draw — it never touches saved boundary or gate geometry. Mirrors the "pure geometry, canvas
// draws it" split already used by lib/sector.ts and lib/water-cartography.ts.

export type NormPoint = [number, number];

export interface GateLike {
  x: number;
  y: number;
  /** Real-world width in metres, if the farmer sized it. Falls back to a plausible walk-through gate. */
  wM?: number;
  /** Clockwise direction of the closed gate leaf. Absent legacy gates follow the fence. */
  rot?: number;
}

export interface FrameLike {
  imgW: number;
  imgH: number;
  mPerPx: number;
}

export interface BoundaryBreak {
  /** Cumulative arc-length along the boundary (metres), measured from boundary[0], where the break
   *  starts/ends. May run past the boundary's total length — callers normalize the wrap. */
  startArc: number;
  endArc: number;
}

function toMetersPoints(boundary: NormPoint[], frame: FrameLike): Array<[number, number]> {
  return boundary.map(([x, y]) => [x * frame.imgW * frame.mPerPx, y * frame.imgH * frame.mPerPx]);
}

function segmentLengths(pointsM: Array<[number, number]>, closed = true): number[] {
  return pointsM.slice(0, closed ? undefined : -1).map((a, i) => {
    const b = pointsM[(i + 1) % pointsM.length];
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
  });
}

/** Projects a point onto a closed polyline (metres) and returns the nearest arc-length position and
 *  perpendicular distance. Arc length runs from boundaryM[0] around the ring, including the closing
 *  edge back to boundaryM[0]. */
function nearestArcPosition(
  boundaryM: Array<[number, number]>,
  pointM: [number, number],
  closed = true,
): { arc: number; distanceM: number; totalLength: number; angle: number } {
  const segLens = segmentLengths(boundaryM, closed);
  const totalLength = segLens.reduce((s, l) => s + l, 0);
  let bestArc = 0;
  let bestDist = Infinity;
  let cursor = 0;
  let angle = 0;
  for (let i = 0; i < segLens.length; i++) {
    const a = boundaryM[i];
    const b = boundaryM[(i + 1) % boundaryM.length];
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const segLenSq = abx * abx + aby * aby;
    const t = segLenSq > 1e-9
      ? Math.max(0, Math.min(1, ((pointM[0] - a[0]) * abx + (pointM[1] - a[1]) * aby) / segLenSq))
      : 0;
    const px = a[0] + abx * t;
    const py = a[1] + aby * t;
    const dist = Math.hypot(pointM[0] - px, pointM[1] - py);
    if (dist < bestDist) {
      bestDist = dist;
      bestArc = cursor + segLens[i] * t;
      angle = Math.atan2(aby, abx);
    }
    cursor += segLens[i];
  }
  return { arc: bestArc, distanceM: bestDist, totalLength, angle };
}

/**
 * The break interval a single gate cuts into the boundary line, or null when the gate is too far
 * from the boundary to plausibly BE that fence's gate — an internal gate placed well inside the
 * property must never punch a hole in the outer boundary line.
 */
export function gateBoundaryBreak(
  boundary: NormPoint[],
  gate: GateLike,
  frame: FrameLike,
  maxDistanceM = 3,
  closed = true,
): BoundaryBreak | null {
  if (boundary.length < (closed ? 3 : 2)) return null;
  const boundaryM = toMetersPoints(boundary, frame);
  const gateM: [number, number] = [gate.x * frame.imgW * frame.mPerPx, gate.y * frame.imgH * frame.mPerPx];
  const { arc, distanceM, totalLength, angle } = nearestArcPosition(boundaryM, gateM, closed);
  if (!(totalLength > 0) || distanceM > maxDistanceM) return null;
  // Preserve the saved length, including narrow gates. Cap oversized gates only on closed
  // property boundaries; an open fence can legitimately end at a full-width opening.
  const widthM = Number.isFinite(gate.wM) && gate.wM! > 0 ? gate.wM! : 3;
  const projection = Number.isFinite(gate.rot) ? Math.abs(Math.cos(gate.rot! * Math.PI / 180 - angle)) : 1;
  if (widthM * projection < 0.05) return null;
  let halfWidth = Math.min(widthM * projection / 2, totalLength * (closed ? 0.2 : 0.5));
  if (!closed && (arc < 1e-6 || arc > totalLength - 1e-6)) {
    // The gate stands past the last post. Cut only what it covers, or the run loses a second
    // half-gate and the opening is drawn wider than the gate.
    const [end, before] = arc < 1e-6 ? [boundaryM[0], boundaryM[1]] : [boundaryM.at(-1)!, boundaryM.at(-2)!];
    const length = Math.hypot(end[0] - before[0], end[1] - before[1]);
    const past = length ? ((gateM[0] - end[0]) * (end[0] - before[0]) + (gateM[1] - end[1]) * (end[1] - before[1])) / length : 0;
    halfWidth -= Math.max(0, past);
    if (halfWidth < 0.025) return null;
  }
  return { startArc: arc - halfWidth, endArc: arc + halfWidth };
}

/** Every gate's break, nearest-boundary gates only, in encounter order (not merged — overlapping
 *  gates are a rare, deliberately unhandled edge case; see boundarySegmentsWithBreaks). */
export function gateBoundaryBreaks(
  boundary: NormPoint[],
  gates: GateLike[],
  frame: FrameLike,
  maxDistanceM = 3,
): BoundaryBreak[] {
  return gates
    .map((g) => gateBoundaryBreak(boundary, g, frame, maxDistanceM))
    .filter((b): b is BoundaryBreak => b !== null);
}

/** Normalizes a possibly wrap-around [start, end) break into 1-2 non-wrapping intervals within
 *  [0, totalLength). A break spanning the whole ring collapses to the whole ring (degenerate —
 *  caller ends up with nothing to draw, which is correct for an absurdly oversized gate). */
function normalizeBreak(b: BoundaryBreak, totalLength: number): Array<[number, number]> {
  const span = b.endArc - b.startArc;
  if (span >= totalLength) return [[0, totalLength]];
  const start = ((b.startArc % totalLength) + totalLength) % totalLength;
  const end = start + span;
  if (end <= totalLength) return [[start, end]];
  return [[start, totalLength], [0, end - totalLength]];
}

/** Standard interval subtraction: what's left of [0, totalLength) after removing every cut. */
function subtractIntervals(totalLength: number, cuts: Array<[number, number]>): Array<[number, number]> {
  const sorted = cuts.slice().sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const [s, e] of sorted) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  const keep: Array<[number, number]> = [];
  let cursor = 0;
  for (const [s, e] of merged) {
    if (s > cursor) keep.push([cursor, s]);
    cursor = Math.max(cursor, e);
  }
  if (cursor < totalLength) keep.push([cursor, totalLength]);
  return keep;
}

/**
 * Splits a closed boundary polygon into open sub-polylines with the given breaks removed, ready to
 * be stroked as separate paths instead of one closed loop. Original vertices strictly inside a kept
 * interval are preserved (so corners stay sharp); the cut ends are interpolated exactly at the
 * gate's real width, not snapped to the nearest existing vertex.
 *
 * Known, accepted limitation: a kept run that happens to straddle the arbitrary boundary[0] arc-zero
 * point (i.e. no break actually falls there) is emitted as two adjacent sub-polylines rather than
 * one continuous one — cosmetically a hard stop-and-restart at the same point, not a visible gap,
 * so left unmerged rather than adding wrap-stitching complexity for a purely cosmetic difference.
 */
export function boundarySegmentsWithBreaks(
  boundary: NormPoint[],
  frame: FrameLike,
  breaks: BoundaryBreak[],
  closed = true,
): NormPoint[][] {
  if (boundary.length < (closed ? 3 : 2)) return [];
  if (breaks.length === 0) return [closed ? [...boundary, boundary[0]] : [...boundary]];

  const boundaryM = toMetersPoints(boundary, frame);
  const segLens = segmentLengths(boundaryM, closed);
  const totalLength = segLens.reduce((s, l) => s + l, 0);
  if (!(totalLength > 0)) return [[...boundary, boundary[0]]];

  const pointAtArc = (arcRaw: number): NormPoint => {
    let arc = closed ? ((arcRaw % totalLength) + totalLength) % totalLength : Math.max(0, Math.min(totalLength, arcRaw));
    let i = 0;
    while (i < segLens.length - 1 && arc > segLens[i]) {
      arc -= segLens[i];
      i++;
    }
    const t = segLens[i] > 0 ? arc / segLens[i] : 0;
    const a = boundary[i];
    const b = boundary[(i + 1) % boundary.length];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };

  const cuts = breaks.flatMap((b): Array<[number, number]> => closed
    ? normalizeBreak(b, totalLength)
    : [[Math.max(0, b.startArc), Math.min(totalLength, b.endArc)]]);
  const keepIntervals = subtractIntervals(totalLength, cuts);

  return keepIntervals
    .filter(([s, e]) => e - s > 0.02) // sub-2cm slivers aren't worth a separate stroke
    .map(([s, e]) => {
      const pts: NormPoint[] = [pointAtArc(s)];
      let acc = 0;
      for (let i = 0; i < boundary.length; i++) {
        if (acc > s && acc < e) pts.push(boundary[i]);
        acc += segLens[i];
      }
      pts.push(pointAtArc(e));
      return pts;
    });
}

/** An open fence has no closing edge and its gate openings must never wrap to the other end. */
export function fenceSegmentsWithGates(points: NormPoint[], gates: GateLike[], frame: FrameLike): NormPoint[][] {
  const breaks = gates.map((gate) => gateBoundaryBreak(points, gate, frame, 3, false))
    .filter((cut): cut is BoundaryBreak => cut !== null);
  return boundarySegmentsWithBreaks(points, frame, breaks, false);
}

export interface FenceLike { points: NormPoint[]; status?: string }
export interface FenceGate { x: number; y: number; widthM: number; rot: number; status?: string; inferred: boolean }
export interface FenceRun { points: NormPoint[]; status?: string }

/** Past this much missing fence, the drawing shows separate fences, not one with gaps in it. */
const MAX_GAP_SHARE = 0.25;
/** Long thin results are the two sides of a lane. Real enclosures are rounder than this. */
const MIN_ROUNDNESS = 0.25;
const TEE_M = 1.5;
const WIDEST_GATE_M = 6;
const NARROWEST_GATE_M = 0.8;

/**
 * A fence traced in two or three pieces is still one fence on the ground. Returns only the missing
 * pieces that close the ring, and never changes a saved line. Inner fences that meet another fence
 * part-way along are branches: they get a short join there and never take part in closing a ring.
 */
export function fenceJoins(lines: FenceLike[], frame: FrameLike): Array<FenceRun & { gapM: number }> {
  if (!(frame.mPerPx > 0) || !(frame.imgW > 0) || !(frame.imgH > 0)) return [];
  const fences = lines.filter((l) => l.points.length >= 2 && l.points.every((p) => p.every(Number.isFinite)))
    .map((line) => {
      const m = toMetersPoints(line.points, frame);
      const length = segmentLengths(m, false).reduce((a, b) => a + b, 0);
      return { line, m, length, closed: Math.hypot(m[0][0] - m.at(-1)![0], m[0][1] - m.at(-1)![1]) < 0.05 };
    }).filter((f) => f.length > 0);
  const joined = (a: string | undefined, b: string | undefined) => a === 'proposed' || b === 'proposed' ? 'proposed' : a ?? b;
  const out: Array<FenceRun & { gapM: number }> = [];
  const branches = new Set<number>();
  fences.forEach((f, i) => {
    if (f.closed) return;
    for (const end of [0, f.m.length - 1]) {
      let best: { at: NormPoint; d: number; j: number } | undefined;
      fences.forEach((g, j) => {
        if (i === j) return;
        const near = nearestArcPosition(g.m, f.m[end], false);
        const atAnEnd = !g.closed && (near.arc < TEE_M || near.arc > g.length - TEE_M);
        if (atAnEnd || near.distanceM > TEE_M || (best && best.d <= near.distanceM)) return;
        let left = near.arc, k = 0;
        const parts = segmentLengths(g.m, false);
        while (k < parts.length - 1 && left > parts[k]) left -= parts[k++];
        const t = parts[k] ? left / parts[k] : 0, a = g.line.points[k], b = g.line.points[k + 1];
        best = { at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d: near.distanceM, j };
      });
      if (!best) continue;
      branches.add(i);
      if (best.d > 0.05) out.push({ points: [f.line.points[end], best.at], gapM: best.d, status: joined(f.line.status, fences[best.j].line.status) });
    }
  });
  type End = { f: number; last: boolean };
  const ends: End[] = fences.flatMap((f, i) => f.closed || branches.has(i) ? [] : [{ f: i, last: false }, { f: i, last: true }]);
  const spot = (e: End) => e.last ? fences[e.f].m.at(-1)! : fences[e.f].m[0];
  const saved = (e: End) => e.last ? fences[e.f].line.points.at(-1)! : fences[e.f].line.points[0];
  const pairs = ends.flatMap((a, i) => ends.slice(i + 1).map((b) => ({ a, b, d: Math.hypot(spot(a)[0] - spot(b)[0], spot(a)[1] - spot(b)[1]) })))
    .sort((p, q) => p.d - q.d);
  const mate = new Map<End, { to: End; d: number }>();
  for (const { a, b, d } of pairs) if (!mate.has(a) && !mate.has(b)) { mate.set(a, { to: b, d }); mate.set(b, { to: a, d }); }
  const other = (e: End) => ends.find((x) => x.f === e.f && x.last !== e.last)!;
  const seen = new Set<number>();
  for (const start of ends) {
    if (start.last || seen.has(start.f)) continue;
    const ring: NormPoint[] = [], joins: Array<FenceRun & { gapM: number }> = [];
    let drawn = 0, gaps = 0, at = start;
    do {
      const f = fences[at.f], far = other(at), next = mate.get(far)!;
      seen.add(at.f);
      ring.push(...(at.last ? f.m.slice().reverse() : f.m));
      drawn += f.length; gaps += next.d;
      if (next.d > 0.05) joins.push({ points: [saved(far), saved(next.to)], gapM: next.d, status: joined(f.line.status, fences[next.to.f].line.status) });
      at = next.to;
    } while (at !== start);
    const area = Math.abs(ring.reduce((n, p, i) => { const q = ring[(i + 1) % ring.length]; return n + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    if (gaps <= drawn * MAX_GAP_SHARE && 4 * Math.PI * area >= MIN_ROUNDNESS * (drawn + gaps) ** 2) out.push(...joins);
  }
  return out;
}

/** Every stroke and gate needed to draw a set of fences as they stand: closed, cut at each gate. */
export function fenceDrawing(lines: FenceLike[], gates: Array<GateLike & { status?: string }>, frame: FrameLike): { runs: FenceRun[]; gates: FenceGate[] } {
  const runs: FenceRun[] = [], found: FenceGate[] = [], placed = new Set<GateLike>();
  const width = (g: GateLike) => Number.isFinite(g.wM) && g.wM! > 0 ? g.wM! : 3;
  const trace = (points: NormPoint[], status: string | undefined) => {
    for (const run of fenceSegmentsWithGates(points, gates, frame)) runs.push({ points: run, status });
    if (!(frame.mPerPx > 0)) return;
    const m = toMetersPoints(points, frame);
    for (const gate of gates) {
      if (placed.has(gate)) continue;
      const near = nearestArcPosition(m, [gate.x * frame.imgW * frame.mPerPx, gate.y * frame.imgH * frame.mPerPx], false);
      if (near.distanceM > 3) continue;
      placed.add(gate);
      found.push({ x: gate.x, y: gate.y, widthM: width(gate), rot: Number.isFinite(gate.rot) ? gate.rot! : near.angle * 180 / Math.PI,
        status: gate.status ?? status, inferred: false });
    }
  };
  for (const line of lines) if (line.points.length >= 2) trace(line.points, line.status);
  for (const join of fenceJoins(lines, frame)) {
    const [a, b] = toMetersPoints(join.points, frame);
    const has = gates.some((g) => nearestArcPosition([a, b], [g.x * frame.imgW * frame.mPerPx, g.y * frame.imgH * frame.mPerPx], false).distanceM <= 3);
    if (has || join.gapM < NARROWEST_GATE_M || join.gapM > WIDEST_GATE_M) { trace(join.points, join.status); continue; }
    found.push({ x: (join.points[0][0] + join.points[1][0]) / 2, y: (join.points[0][1] + join.points[1][1]) / 2, widthM: join.gapM,
      rot: Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI, status: join.status, inferred: true });
  }
  return { runs, gates: found };
}

/** Plan symbol for a gate standing half open, in metres about its centre and along its closed line.
 *  `minLeafM` keeps the leaf of a small gate readable; its posts always stand at the true width. */
export function halfOpenGate(widthM: number, minLeafM = 0): { posts: NormPoint[]; leaves: Array<[NormPoint, NormPoint]>; swings: NormPoint[][] } {
  const half = widthM / 2, pair = widthM >= 3, leaf = Math.max(pair ? half : widthM, minLeafM), open = Math.PI / 4;
  const side = (hinge: number, way: 1 | -1) => {
    const at = (a: number): NormPoint => [hinge + way * leaf * Math.cos(a), -leaf * Math.sin(a)];
    return { leaf: [[hinge, 0], at(open)] as [NormPoint, NormPoint], swing: Array.from({ length: 7 }, (_, i) => at(open * i / 6)) };
  };
  const sides = pair ? [side(-half, 1), side(half, -1)] : [side(-half, 1)];
  return { posts: [[-half, 0], [half, 0]], leaves: sides.map((s) => s.leaf), swings: sides.map((s) => s.swing) };
}

/**
 * Area centroid of a closed ring (shoelace), in the ring's own coordinate space.
 *
 * NOT the average of the vertices, which is what several render paths reached for and is only the
 * same thing when the corners happen to be evenly spaced. A farmer's traced boundary never is:
 * they walk the road edge tapping every few metres and then cut straight across the back in four
 * points, so the vertex mean sits bodily over the road. Anything centred on "the middle of the
 * site" — the sector sheet's sun-path ring, a sheet-wide label anchor — must use this instead.
 *
 * Falls back to the vertex mean for a degenerate ring (fewer than 3 points, or zero signed area,
 * e.g. every point collinear or duplicated), because that is the only defined answer left and it
 * is better than NaN reaching a canvas.
 */
export function polygonAreaCentroid(points: NormPoint[]): NormPoint {
  if (!points.length) return [0.5, 0.5];
  const mean = (): NormPoint => [
    points.reduce((sum, p) => sum + p[0], 0) / points.length,
    points.reduce((sum, p) => sum + p[1], 0) / points.length,
  ];
  if (points.length < 3) return mean();
  let twiceArea = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const cross = points[j][0] * points[i][1] - points[i][0] * points[j][1];
    twiceArea += cross;
    cx += (points[j][0] + points[i][0]) * cross;
    cy += (points[j][1] + points[i][1]) * cross;
  }
  if (!Number.isFinite(twiceArea) || Math.abs(twiceArea) < 1e-12) return mean();
  return [cx / (3 * twiceArea), cy / (3 * twiceArea)];
}
