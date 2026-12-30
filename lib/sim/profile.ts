// A cut through the site along a straight line, for the side view. Pure: metres in, metres out.
// Heights are relative to the lowest point on the cut.

import type { SimObject, SimScene } from './types';

type Pt = [number, number];
export type ProfileKind = 'swale' | 'pond' | 'basin' | 'building' | 'tree';
/** Something the cut passes through, from d0 to d1 metres along it. */
export interface ProfileFeature { id: string; name: string; kind: ProfileKind; d0: number; d1: number }
export interface Profile {
  lengthM: number;
  /** Height of A minus height of B. */
  fallM: number;
  slopePct: number;
  slopeDeg: number;
  /** Ground line from A to B. */
  ground: Array<{ d: number; h: number }>;
  contours: Array<{ d: number; h: number; elevM: number }>;
  contourIntervalM: number;
  fromContours: boolean;
  features: ProfileFeature[];
}

const KINDS: Record<string, ProfileKind> = {
  swale: 'swale', pond: 'pond', dam: 'pond', basin: 'basin', half_moon: 'basin',
  house: 'building', shed: 'building', tunnel: 'building', shade_house: 'building', nursery: 'building', coop: 'building',
  tree: 'tree', banana: 'tree',
};

/** Where segment p-q crosses a-b, as a fraction of a-b; null when they miss. */
function crossing(a: Pt, b: Pt, p: Pt, q: Pt): number | null {
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = q[0] - p[0], sz = q[1] - p[1];
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((p[0] - a[0]) * sz - (p[1] - a[1]) * sx) / den;
  const u = ((p[0] - a[0]) * rz - (p[1] - a[1]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u < 1 ? t : null;
}

function inside(p: Pt, ring: Pt[]): boolean {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > p[1]) !== (zj > p[1]) && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) odd = !odd;
  }
  return odd;
}

function spans(o: SimObject, a: Pt, b: Pt, len: number): Array<[number, number]> {
  const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
  const clip = (d0: number, d1: number): Array<[number, number]> => (d1 < 0 || d0 > len ? [] : [[Math.max(0, d0), Math.min(len, d1)]]);
  if (o.type === 'line') {
    return o.pts.slice(1).flatMap((q, i) => {
      const t = crossing(a, b, o.pts[i], q);
      if (t === null) return [];
      // A line crossed at an angle is wider along the cut than across.
      const sx = q[0] - o.pts[i][0], sz = q[1] - o.pts[i][1];
      const sin = Math.abs(ux * sz - uz * sx) / (Math.hypot(sx, sz) || 1);
      const half = o.widthM / 2 / Math.max(sin, 0.3);
      return clip(t * len - half, t * len + half);
    });
  }
  if (o.type === 'area') {
    const cuts = o.ring.flatMap((p, i) => {
      const t = crossing(a, b, p, o.ring[(i + 1) % o.ring.length]);
      return t === null ? [] : [t * len];
    });
    if (inside(a, o.ring)) cuts.push(0);
    if (inside(b, o.ring)) cuts.push(len);
    cuts.sort((x, y) => x - y);
    const out: Array<[number, number]> = [];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const mid = (cuts[i] + cuts[i + 1]) / 2;
      if (cuts[i + 1] - cuts[i] > 0.01 && inside([a[0] + ux * mid, a[1] + uz * mid], o.ring)) out.push([cuts[i], cuts[i + 1]]);
    }
    return out;
  }
  // A point item: its footprint is turned into the cut's direction and tested as an ellipse.
  const rot = (o.rotDeg * Math.PI) / 180, cos = Math.cos(rot), sin = Math.sin(rot);
  const local = (x: number, z: number): Pt => [(x * cos + z * sin) / (o.wM / 2 || 0.1), (-x * sin + z * cos) / (o.dM / 2 || 0.1)];
  const p = local(a[0] - o.x, a[1] - o.z), v = local(ux, uz);
  const A = v[0] ** 2 + v[1] ** 2, B = 2 * (p[0] * v[0] + p[1] * v[1]), C = p[0] ** 2 + p[1] ** 2 - 1;
  const disc = B * B - 4 * A * C;
  if (disc <= 0) return [];
  return clip((-B - Math.sqrt(disc)) / (2 * A), (-B + Math.sqrt(disc)) / (2 * A));
}

/** A round step giving at most eight contour ticks. */
function niceInterval(range: number): number {
  for (const step of [0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 50]) if (range / step <= 8) return step;
  return 100;
}

export function buildProfile(scene: SimScene, line: { a: Pt; b: Pt }): Profile {
  const { a, b } = line;
  const lengthM = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const len = lengthM || 1;
  const at = (d: number): Pt => [a[0] + ((b[0] - a[0]) * d) / len, a[1] + ((b[1] - a[1]) * d) / len];

  // The same plane the 3D ground is built from: it falls toward the aspect bearing.
  const rad = (scene.aspectDeg * Math.PI) / 180;
  const downhill: Pt = [Math.sin(rad), -Math.cos(rad)];
  const plane = (p: Pt) => (-scene.slopePct / 100) * (p[0] * downhill[0] + p[1] * downhill[1]);

  const cuts: Array<{ d: number; elevM: number }> = [];
  for (const c of scene.contours?.lines ?? []) {
    for (let i = 1; i < c.pts.length; i++) {
      const t = crossing(a, b, c.pts[i - 1], c.pts[i]);
      if (t !== null) cuts.push({ d: t * lengthM, elevM: c.elevM });
    }
  }
  cuts.sort((x, y) => x.d - y.d);
  // Two crossings or more give a measured ground line; otherwise the recorded slope is drawn.
  const fromContours = cuts.length >= 2 && cuts[cuts.length - 1].d - cuts[0].d > 0.01;

  let ground: Array<{ d: number; h: number }>;
  if (fromContours) {
    const grade = (cuts[cuts.length - 1].elevM - cuts[0].elevM) / (cuts[cuts.length - 1].d - cuts[0].d);
    ground = [
      { d: 0, h: cuts[0].elevM - grade * cuts[0].d },
      ...cuts.map(c => ({ d: c.d, h: c.elevM })),
      { d: lengthM, h: cuts[cuts.length - 1].elevM + grade * (lengthM - cuts[cuts.length - 1].d) },
    ];
  } else {
    ground = [{ d: 0, h: plane(a) }, { d: lengthM, h: plane(b) }];
  }
  const low = Math.min(...ground.map(g => g.h));
  const high = Math.max(...ground.map(g => g.h));
  const fallM = ground[0].h - ground[ground.length - 1].h;
  ground = ground.map(g => ({ d: g.d, h: g.h - low }));
  const slopePct = lengthM ? (fallM / lengthM) * 100 : 0;

  const contourIntervalM = fromContours ? scene.contours!.intervalM : niceInterval(high - low);
  let contours: Profile['contours'] = [];
  if (fromContours) contours = cuts.map(c => ({ d: c.d, h: c.elevM - low, elevM: c.elevM }));
  else if (Math.abs(fallM) > 0.05) {
    // On the even slope each level is met once, part way along.
    for (let k = 1; k * contourIntervalM < high - low - 1e-6; k++) {
      const h = k * contourIntervalM;
      contours.push({ d: ((ground[0].h - h) / fallM) * lengthM, h, elevM: h });
    }
  }

  const features: ProfileFeature[] = !lengthM ? [] : scene.objects.flatMap(o => {
    const kind = KINDS[o.kind];
    return kind ? spans(o, a, b, lengthM).map(([d0, d1]) => ({ id: o.id, name: o.name, kind, d0, d1 })) : [];
  }).sort((x, y) => x.d0 - y.d0);

  return { lengthM, fallM, slopePct, slopeDeg: (Math.atan(slopePct / 100) * 180) / Math.PI, ground, contours, contourIntervalM, fromContours, features };
}

/** Ground height at distance d along the cut. */
export function heightAt(p: Profile, d: number): number {
  const g = p.ground;
  let i = 1;
  while (i < g.length - 1 && g[i].d < d) i++;
  const span = g[i].d - g[i - 1].d;
  return span ? g[i - 1].h + ((g[i].h - g[i - 1].h) * (d - g[i - 1].d)) / span : g[i].h;
}
