// Turns each SimObject into geometry, plants, ground paint, moved earth and water places.
import {
  BufferGeometry, Color, Mesh, MeshBasicMaterial, BoxGeometry, type Material, type Object3D,
} from 'three';
import type { SimArea, SimObject, SimPoint, SimScene } from '../../lib/sim/types';
import type { Carve, Ground } from './engine-ground';
import { swaleHalf } from './engine-ground';
import { broadleaf, cropOf, cropPlant, cropStage, makeTree, seasonCrops, speciesLook, treeFruit, treeLeaves, type TreeTemplate } from './engine-plants';
import { bearing, clamp, hashStr, inRing, lerp, lineLength, mat, rectRing, ringCentre, rng, segDist, smooth, Tri, walk, type Inst, type Pt } from './engine-util';

export type Water =
  | { kind: 'swale'; pts: Pt[]; widthM: number }
  | { kind: 'basin'; x: number; z: number; r: number }
  | { kind: 'pond'; ring: Pt[]; level: number }
  | { kind: 'tank'; x: number; z: number; r: number; y: number; h: number };

export interface Built {
  objects: Object3D[];
  inst: Inst[];
  carve?: Carve;
  paint?: (ctx: CanvasRenderingContext2D, px: (x: number, z: number) => Pt, ppm: number) => void;
  water?: Water;
  /** footprint that run-off has to go round */
  block?: Pt[];
  outline: Pt[]; closed: boolean;
  centre: Pt; radius: number; height: number;
  /** Footprints the fire cannot cross, and wind shelter. */
  noFuel?: { ring?: Pt[]; line?: Pt[]; half?: number; x?: number; z?: number; r?: number };
  shelter?: { x: number; z: number; r: number; h: number; porous: number };
  roof?: { x: number; z: number; y: number };
}

export interface BuildCtx {
  scene: SimScene; ground: Ground; day: number;
  trees: Map<string, TreeTemplate>;
  materials: { solid: Material; metal: Material; plastic: Material; shade: Material; wood: Material; glass: Material };
  /** ids of basin objects, so that a tree standing in one does not get a second. */
  basins: Array<[number, number]>;
}

export function classify(o: SimObject): string {
  const def = o.type === 'point' ? o.defId : '';
  for (const s of [o.kind.toLowerCase(), def.toLowerCase()]) {
    if (!s) continue;
    if (/banana/.test(s)) return 'banana';
    if (/pawpaw|papaya/.test(s)) return 'pawpaw';
    if (/basin|half_?moon/.test(s)) return 'basin';
    if (/tank|jojo|barrel/.test(s)) return 'tank';
    if (/trough/.test(s)) return 'trough';
    if (/pond|^dam|_dam/.test(s)) return 'pond';
    if (/tunnel|greenhouse/.test(s)) return 'tunnel';
    if (/shade_?(house|sail|cloth)/.test(s)) return 'shade_house';
    if (/nursery/.test(s)) return 'nursery';
    if (/coop|chicken|rabbit|hutch/.test(s)) return 'coop';
    if (/kraal|goat|pig|pen$|cattle/.test(s)) return 'kraal';
    if (/compost|worm|biodigest/.test(s)) return 'compost';
    if (/shed|store|stall|toilet/.test(s)) return 'shed';
    if (/staple/.test(s)) return 'staple';
    if (/veg_?garden|garden_plot/.test(s)) return 'vegplot';
    if (/bed_?path/.test(s)) return 'path';
    if (/raised|bed|keyhole|herb_?spiral/.test(s)) return 'bed';
    if (/swale/.test(s)) return 'swale';
    if (/berm|mulch_bank|terrace/.test(s)) return 'berm';
    if (/windbreak/.test(s)) return 'windbreak';
    if (/vetiver/.test(s)) return 'vetiver';
    if (/pollinator|planting/.test(s)) return 'flowers';
    if (/borehole|^tap|pump|diverter|outlet|first_flush/.test(s)) return 'fitting';
    if (/solar/.test(s)) return 'solar';
    if (/bench/.test(s)) return 'bench';
    if (/^sign/.test(s)) return 'sign';
    if (/washline/.test(s)) return 'washline';
    if (/beehive/.test(s)) return 'beehive';
    if (/hedge/.test(s)) return 'hedge';
    if (/fence|^gate/.test(s)) return /gate/.test(s) ? 'gate' : 'fence';
    if (/drip/.test(s)) return 'drip';
    if (/greywater/.test(s)) return 'greywater';
    if (/pipe/.test(s)) return 'pipe';
    if (/path|walkway/.test(s)) return 'path';
    if (/house|building|classroom|creche|hall|dwelling/.test(s)) return 'house';
    if (/driveway|road|parking/.test(s)) return 'driveway';
    if (/lawn/.test(s)) return 'lawn';
    if (/patio|slab|paving|playground/.test(s)) return /playground/.test(s) ? 'playground' : 'patio';
    if (/orchard/.test(s)) return 'orchard';
    if (/cleared/.test(s)) return 'cleared';
    if (/boundary/.test(s)) return 'boundary';
    if (/tree/.test(s)) return 'tree';
  }
  if (o.type === 'point' && o.tree) return 'tree';
  return 'box';
}

const C = (h: string) => new Color(h);

function level(ctx: BuildCtx, ring: Pt[]) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    for (const t of [0, 0.5]) { const h = ctx.ground.base(lerp(a[0], b[0], t), lerp(a[1], b[1], t)); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  }
  return { floor: hi + 0.05, bottom: lo - 0.3 };
}
/** Vertical prism walls of a ring, from y0 to y1, with a lid. */
function prism(t: Tri, ring: Pt[], y0: number, y1: number, col: Color, lid: Color | null = col) {
  const c = ringCentre(ring);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    t.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], col);
    if (lid) t.tri([a[0], y1, a[1]], [b[0], y1, b[1]], [c[0], y1, c[1]], lid, [0, 1, 0], [0, 1, 0], [0, 1, 0]);
  }
}
const box = (t: Tri, x: number, z: number, w: number, d: number, rot: number, y0: number, y1: number, col: Color) => prism(t, rectRing(x, z, w, d, rot), y0, y1, col);
const post = (t: Tri, x: number, y0: number, z: number, y1: number, r: number, col: Color) => t.limb([x, y0, z], [x, y1, z], r, r * 0.9, col, 6);

function mesh(t: Tri, material: Material, cast = true): Object3D[] {
  if (!t.p.length) return [];
  const m = new Mesh(t.geo(), material);
  m.castShadow = cast; m.receiveShadow = true;
  return [m];
}

function paintRing(ring: Pt[], fill: string, rough = 0): NonNullable<Built['paint']> {
  return (ctx, px, ppm) => {
    ctx.beginPath(); ring.forEach((p, i) => { const q = px(p[0], p[1]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    if (rough) { ctx.lineJoin = 'round'; ctx.strokeStyle = fill; ctx.globalAlpha = 0.45; ctx.lineWidth = rough * ppm; ctx.stroke(); ctx.globalAlpha = 1; }
  };
}
function paintLine(pts: Pt[], widthM: number, fill: string, upTo = 1): NonNullable<Built['paint']> {
  return (ctx, px, ppm) => {
    const w = walk(pts, 0.25, upTo);
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const [k, a] of [[1.35, 0.4], [1, 1]]) {
      ctx.beginPath(); w.forEach((p, i) => { const q = px(p.x, p.z); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
      ctx.strokeStyle = fill; ctx.globalAlpha = a; ctx.lineWidth = widthM * k * ppm; ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };
}
function paintDisc(x: number, z: number, r: number, fill: string): NonNullable<Built['paint']> {
  return (ctx, px, ppm) => {
    const q = px(x, z), g = ctx.createRadialGradient(q[0], q[1], r * ppm * 0.4, q[0], q[1], r * ppm);
    g.addColorStop(0, fill); g.addColorStop(1, fill + '00');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q[0], q[1], r * ppm, 0, 7); ctx.fill();
  };
}

/** Stakes, string and a pile of soil or stone while something is being built. */
function worksite(t: Tri, ctx: BuildCtx, ring: Pt[], seed: number) {
  const r = rng(seed), H = (x: number, z: number) => ctx.ground.height(x, z), c = ringCentre(ring);
  const out = ring.map(([x, z]) => { const d = Math.hypot(x - c[0], z - c[1]) || 1; return [x + (x - c[0]) / d * 0.35, z + (z - c[1]) / d * 0.35] as Pt; });
  out.forEach(([x, z], i) => {
    post(t, x, H(x, z) - 0.05, z, H(x, z) + 0.55, 0.025, C('#c9a26a'));
    const [bx, bz] = out[(i + 1) % out.length];
    t.limb([x, H(x, z) + 0.45, z], [bx, H(bx, bz) + 0.45, bz], 0.008, 0.008, C('#e8d44c'), 3);
  });
  const p = out[out.length > 2 ? 2 : 0], px = p[0] + 0.6, pz = p[1] + 0.4, y = H(px, pz);
  const n = 9, top = [px, y + 0.5, pz];
  for (let i = 0; i < n; i++) {
    const a = i / n * 6.283, b = (i + 1) / n * 6.283, q = 0.62 + r() * 0.2;
    t.tri([px + Math.cos(b) * q, y - 0.02, pz + Math.sin(b) * q], [px + Math.cos(a) * q, y - 0.02, pz + Math.sin(a) * q], top, C('#8a5232').multiplyScalar(0.85 + r() * 0.3));
  }
  // wheelbarrow
  const wx = px - 1.2, wz = pz + 0.2, wy = H(wx, wz);
  box(t, wx, wz, 0.75, 0.5, 20, wy + 0.28, wy + 0.55, C('#3f7a48'));
  t.limb([wx + 0.45, wy + 0.17, wz - 0.06], [wx + 0.45, wy + 0.17, wz + 0.06], 0.17, 0.17, C('#2a2a2a'), 10);
  for (const s of [-0.2, 0.2]) { t.limb([wx - 0.35, wy + 0.3, wz + s], [wx - 0.85, wy + 0.52, wz + s], 0.022, 0.022, C('#555555'), 4); post(t, wx - 0.3, wy, wz + s, wy + 0.3, 0.018, C('#555555')); }
}

/** Cover a right-angled (L, T, U) footprint with its largest rectangles, so each can carry its own roof. */
export function roofRects(ring: Pt[]): { rects: Array<{ x: number; z: number; w: number; d: number }>; angle: number } | null {
  let best = 0, angle = 0;
  for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > best) { best = l; angle = Math.atan2(b[1] - a[1], b[0] - a[0]); } }
  const c = Math.cos(-angle), s = Math.sin(-angle);
  const loc = ring.map(([x, z]) => [x * c - z * s, x * s + z * c] as Pt);
  for (let i = 0; i < loc.length; i++) { const a = loc[i], b = loc[(i + 1) % loc.length]; const e = Math.atan2(Math.abs(b[1] - a[1]), Math.abs(b[0] - a[0])) * 180 / Math.PI; if (e > 14 && e < 76 && Math.hypot(b[0] - a[0], b[1] - a[1]) > 1) return null; }
  const uniq = (v: number[]) => v.sort((a, b) => a - b).filter((x, i, l) => !i || x - l[i - 1] > 0.45);
  const xs = uniq(loc.map((p) => p[0])), zs = uniq(loc.map((p) => p[1]));
  const full = xs.slice(1).map((x1, i) => zs.slice(1).map((z1, j) => inRing(loc, (xs[i] + x1) / 2, (zs[j] + z1) / 2)));
  const all: Array<[number, number, number, number]> = [];
  for (let a = 0; a < xs.length - 1; a++) for (let b = a; b < xs.length - 1; b++) for (let d = 0; d < zs.length - 1; d++) for (let e = d; e < zs.length - 1; e++) {
    let ok = true; for (let i = a; i <= b && ok; i++) for (let j = d; j <= e; j++) if (!full[i][j]) { ok = false; break; }
    if (ok) all.push([a, b, d, e]);
  }
  const maximal = all.filter((p) => !all.some((q) => q !== p && q[0] <= p[0] && q[1] >= p[1] && q[2] <= p[2] && q[3] >= p[3]));
  return { angle, rects: maximal.map(([a, b, d, e]) => ({ x: (xs[a] + xs[b + 1]) / 2, z: (zs[d] + zs[e + 1]) / 2, w: xs[b + 1] - xs[a], d: zs[e + 1] - zs[d] })) };
}

function gableRoof(t: Tri, x: number, z: number, w: number, d: number, angle: number, y: number, col: Color, trim: Color, lift: number) {
  const alongX = w >= d, L = (alongX ? w : d) / 2 + 0.3, S = (alongX ? d : w) / 2 + 0.45, rise = S * 0.42;
  const c = Math.cos(angle), s = Math.sin(angle);
  const P = (u: number, v: number, h: number) => { const lx = x + (alongX ? u : v), lz = z + (alongX ? v : u); return [lx * c - lz * s, y + h + lift, lx * s + lz * c]; };
  const flip = !alongX;
  const q = (a: number[], b: number[], cc: number[], dd: number[], k: Color) => (flip ? t.quad(dd, cc, b, a, k) : t.quad(a, b, cc, dd, k));
  for (const side of [-1, 1]) {
    const e0 = P(-L, side * S, -0.06), e1 = P(L, side * S, -0.06), r1 = P(L, 0, rise), r0 = P(-L, 0, rise);
    if (side > 0) q(e0, e1, r1, r0, col); else q(e1, e0, r0, r1, col);
    // corrugation ribs
    const n = Math.round(L * 2 / 0.35);
    for (let i = 0; i <= n; i++) { const u = -L + i / n * L * 2; const a = P(u, side * S, -0.035), b = P(u, 0, rise + 0.025); t.limb(a, b, 0.018, 0.018, trim, 3); }
    t.limb(e0, e1, 0.05, 0.05, trim, 5);
  }
  t.limb(P(-L, 0, rise + 0.03), P(L, 0, rise + 0.03), 0.07, 0.07, trim, 6);
  for (const end of [-1, 1]) {
    const u = end * (L - 0.3), a = P(u, -S + 0.45, 0), b = P(u, S - 0.45, 0), top = P(u, 0, rise - 0.12);
    if ((end > 0) !== flip) t.tri(b, a, top, C('#cdbb98')); else t.tri(a, b, top, C('#cdbb98'));
  }
}

function house(ctx: BuildCtx, o: SimArea, p: number): Built {
  let ring = o.ring;
  const lv = level(ctx, ring), t = new Tri(), m = new Tri(), H = 2.6;
  // ring wound so that walls face outward
  let area = 0; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; area += a[0] * b[1] - b[0] * a[1]; }
  if (area > 0) ring = [...ring].reverse();
  const wallH = H * clamp(p / 0.75);
  prism(t, ring, lv.bottom, lv.floor, C('#77706a'), C('#8d877f'));
  prism(t, ring, lv.floor, lv.floor + wallH, C('#e7d8b8'), p < 0.8 ? null : C('#e7d8b8'));
  const c = ringCentre(ring);
  if (p >= 0.5) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1.6) continue;
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    let nx = uz, nz = -ux; if (inRing(ring, (a[0] + b[0]) / 2 + nx * 0.2, (a[1] + b[1]) / 2 + nz * 0.2)) { nx = -nx; nz = -nz; }
    const n = Math.max(1, Math.floor(L / 2.4));
    for (let k = 0; k < n; k++) {
      const s = (k + 0.5) / n * L, door = k === 0 && i === 0;
      const w = door ? 0.95 : 1.1, y0 = lv.floor + (door ? 0.02 : 0.95), y1 = lv.floor + 2.05;
      if (wallH < 2.05) continue;
      const at = (u: number, out: number, y: number) => [a[0] + ux * (s + u) + nx * out, y, a[1] + uz * (s + u) + nz * out];
      const pane = (u0: number, u1: number, v0: number, v1: number, out: number, col: Color) => {
        const P = [at(u0, out, v0), at(u1, out, v0), at(u1, out, v1), at(u0, out, v1)];
        const ex = P[1][0] - P[0][0], ez = P[1][2] - P[0][2];
        if (-ez * nx + ex * nz >= 0) t.quad(P[0], P[1], P[2], P[3], col); else t.quad(P[1], P[0], P[3], P[2], col);
      };
      pane(-w / 2 - 0.07, w / 2 + 0.07, y0 - (door ? 0 : 0.07), y1 + 0.07, 0.015, C('#f4efe4'));
      pane(-w / 2, w / 2, y0, y1, 0.028, door ? C('#7a4a2c') : C('#34495a'));
      if (!door) { pane(-0.025, 0.025, y0, y1, 0.04, C('#f4efe4')); pane(-w / 2, w / 2, (y0 + y1) / 2 - 0.02, (y0 + y1) / 2 + 0.02, 0.04, C('#f4efe4')); }
    }
  }
  if (p >= 0.8) {
    const rr = roofRects(ring), col = C('#9c4a34'), trim = C('#7e3a29');
    if (rr) rr.rects.forEach((q, i) => gableRoof(m, q.x, q.z, q.w, q.d, rr.angle, lv.floor + H, col, trim, i * 0.012));
    else {
      const top = [c[0], lv.floor + H + 1.2, c[1]];
      const eave = ring.map(([x, z]) => { const d = Math.hypot(x - c[0], z - c[1]) || 1; return [x + (x - c[0]) / d * 0.4, lv.floor + H - 0.05, z + (z - c[1]) / d * 0.4]; });
      eave.forEach((a, i) => m.tri(a, eave[(i + 1) % eave.length], top, col));
    }
  }
  const s = new Tri(); if (p < 1) worksite(s, ctx, ring, hashStr(o.id));
  const radius = Math.max(...ring.map((q) => Math.hypot(q[0] - c[0], q[1] - c[1])));
  return { objects: [...mesh(t, ctx.materials.solid), ...mesh(m, ctx.materials.metal), ...mesh(s, ctx.materials.solid)], inst: [], outline: ring, closed: true, centre: c, radius, height: H + 1.2, noFuel: { ring }, shelter: { x: c[0], z: c[1], r: radius * 0.75, h: 3.5, porous: 0 }, roof: { x: c[0], z: c[1], y: lv.floor + H }, paint: paintRing(ring, '#9a8166', 1.2) };
}

/** Basic footprint of a point object, or of an area's bounding box. */
function footprint(o: SimObject): { x: number; z: number; w: number; d: number; rot: number; ring: Pt[] } {
  if (o.type === 'point') { const w = Math.max(0.3, o.wM), d = Math.max(0.3, o.dM); return { x: o.x, z: o.z, w, d, rot: o.rotDeg, ring: rectRing(o.x, o.z, w, d, o.rotDeg) }; }
  const pts = o.type === 'area' ? o.ring : o.pts;
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2, z = (Math.min(...zs) + Math.max(...zs)) / 2;
  return { x, z, w: Math.max(0.4, Math.max(...xs) - Math.min(...xs)), d: Math.max(0.4, Math.max(...zs) - Math.min(...zs)), rot: 0, ring: pts };
}

export function buildObject(ctx: BuildCtx, o: SimObject, p: number, age: number): Built {
  const kind = classify(o), seed = hashStr(o.id), r = rng(seed), { ground, day } = ctx;
  const H = (x: number, z: number) => ground.height(x, z);
  const done = p >= 1;
  if (kind === 'house' && o.type === 'area') return house(ctx, o, p);
  const f = footprint(o);
  const t = new Tri(), m = new Tri();
  const out: Built = { objects: [], inst: [], outline: f.ring, closed: true, centre: [f.x, f.z], radius: Math.hypot(f.w, f.d) / 2, height: 1 };
  const w = new Tri(); if (!done && o.type !== 'line' && kind !== 'tree' && kind !== 'banana' && kind !== 'pawpaw') worksite(w, ctx, f.ring, seed);
  const finish = () => { out.objects.push(...mesh(t, ctx.materials.solid), ...mesh(m, ctx.materials.metal), ...mesh(w, ctx.materials.solid)); return out; };

  if (o.type === 'line') {
    out.outline = o.pts; out.closed = false;
    const c = walk(o.pts, lineLength(o.pts) / 2)[1] ?? { x: f.x, z: f.z };
    out.centre = [c.x, c.z]; out.radius = lineLength(o.pts) / 2;
  }
  // The Studio saves a bank as a rotated rectangle. Draw the grass down
  // its long axis but retain its full footprint for selection and highlighting.
  if (kind === 'vetiver' && o.type !== 'area') {
    const middle = (a: number, b: number): Pt => [(f.ring[a][0] + f.ring[b][0]) / 2, (f.ring[a][1] + f.ring[b][1]) / 2];
    const row = o.type === 'line' ? o.pts : f.w >= f.d
      ? [middle(0,3), middle(1,2)] : [middle(0,1), middle(3,2)];
    const g = done ? smooth(-4, 30, age) : 0.1;
    for (const q of walk(row, 0.22, p)) {
      const y = H(q.x, q.z) - 0.02;
      out.inst.push({ pool: 'tuft', m: mat(q.x + (r() - 0.5) * 0.1, y, q.z + (r() - 0.5) * 0.1, 0.55, 0.2 + 1.0 * g, 0.55, r() * 7), c: C('#7b9440').multiplyScalar(0.85 + r() * 0.3) });
    }
    out.height = 1.2;
    return finish();
  }

  if (o.type === 'line') {
    const run = walk(o.pts, 0.5, p);
    const tube = (rad: number, col: Color, lift: number, offset = 0) => { for (let i = 1; i < run.length; i++) { const a = run[i - 1], b = run[i]; const ax = a.x - a.dz * offset, az = a.z + a.dx * offset, bx = b.x - b.dz * offset, bz = b.z + b.dx * offset; t.limb([ax, H(ax, az) + lift, az], [bx, H(bx, bz) + lift, bz], rad, rad, col, 5); } };
    if (kind === 'swale') {
      out.carve = { kind: 'swale', pts: o.pts, widthM: o.widthM, p };
      if (done) out.water = { kind: 'swale', pts: o.pts, widthM: o.widthM };
      out.noFuel = { line: o.pts, half: swaleHalf(o.widthM) };
      // young cover on the bank once the earth has settled
      if (done && age > 1) {
        const hw = swaleHalf(o.widthM), dh = ground.downhill, grow = smooth(1, 18, age);
        for (const q of walk(o.pts, 0.38)) {
          let nx = -q.dz, nz = q.dx; if (nx * dh[0] + nz * dh[1] < 0) { nx = -nx; nz = -nz; }
          const d = hw * 1.9 + (r() - 0.5) * 0.45, x = q.x + nx * d, z = q.z + nz * d;
          if (r() < 0.35 + 0.6 * grow) out.inst.push({ pool: r() < 0.3 ? 'rosette' : 'tuft', m: mat(x, H(x, z) - 0.02, z, 0.25 + 0.2 * grow, 0.12 + 0.28 * grow * (0.6 + r()), 0.25 + 0.2 * grow, r() * 7), c: C(r() < 0.3 ? '#4f7d2a' : '#6f8c34').multiplyScalar(0.85 + r() * 0.3) });
        }
      }
      out.height = 0.4; return finish();
    }
    if (kind === 'berm') { out.carve = { kind: 'berm', pts: o.pts, widthM: o.widthM, p }; out.height = 0.4; return finish(); }
    if (kind === 'fence' || kind === 'gate') {
      const posts = walk(o.pts, 2, 1), n = Math.ceil(posts.length * p);
      const pts = [...posts.slice(0, n).map((q) => [q.x, q.z] as Pt)];
      for (const v of o.pts.slice(1, -1)) if (done) pts.push(v);
      for (const [x, z] of pts) post(t, x, H(x, z) - 0.1, z, H(x, z) + 1.35, 0.05, C('#8a7256').multiplyScalar(0.85 + r() * 0.3));
      const wires = walk(o.pts, 0.5, clamp(p * 1.25 - 0.25));
      for (let i = 1; i < wires.length; i++) for (const y of [0.35, 0.75, 1.15]) { const a = wires[i - 1], b = wires[i]; t.limb([a.x, H(a.x, a.z) + y, a.z], [b.x, H(b.x, b.z) + y, b.z], 0.011, 0.011, C('#a9aaa3'), 3); }
      for (const q of walk(o.pts, 0.16, clamp(p * 1.25 - 0.25))) t.limb([q.x, H(q.x, q.z) + 0.1, q.z], [q.x, H(q.x, q.z) + 1.18, q.z], 0.006, 0.006, C('#9a9b94'), 3);
      out.height = 1.4; return finish();
    }
    if (kind === 'path') {
      out.paint = paintLine(o.pts, clamp(o.widthM || 0.8, 0.4, 3), '#b59468', p);
      out.noFuel = { line: o.pts.slice(), half: clamp(o.widthM / 2, 0.3, 1.5) };
      if (done) for (const q of walk(o.pts, 0.45)) for (const s of [-1, 1]) if (r() < 0.6) { const d = s * (clamp(o.widthM || 0.8, 0.4, 3) / 2 + 0.05), x = q.x - q.dz * d, z = q.z + q.dx * d; out.inst.push({ pool: 'stone', m: mat(x, H(x, z) + 0.01, z, 0.07 + r() * 0.06, 0.04 + r() * 0.03, 0.07 + r() * 0.07, r() * 7), c: C('#8c8577').multiplyScalar(0.7 + r() * 0.6) }); }
      out.height = 0.1; return finish();
    }
    if (kind === 'pipe') { tube(0.022, C('#44474a'), 0.015); out.paint = paintLine(o.pts, 0.35, '#8a6a48', p); out.height = 0.2; return finish(); }
    if (kind === 'drip') {
      tube(0.018, C('#17181c'), 0.04);
      for (const q of walk(o.pts, 0.55, p)) out.inst.push({ pool: 'stone', m: mat(q.x, H(q.x, q.z) + 0.045, q.z, 0.035), c: C('#2a2c31') });
      out.paint = paintLine(o.pts, 0.3, '#4a3222', p); out.height = 0.1; return finish();
    }
    if (kind === 'greywater') {
      tube(0.045, C('#6d7580'), 0.06);
      const e = walk(o.pts, 1, p).at(-1); if (e) { for (let i = 0; i < 14; i++) { const a = r() * 7, d = Math.sqrt(r()) * 0.4, x = e.x + Math.cos(a) * d, z = e.z + Math.sin(a) * d; out.inst.push({ pool: 'stone', m: mat(x, H(x, z) + 0.02, z, 0.09, 0.055, 0.08, r() * 7), c: C('#9a948a').multiplyScalar(0.7 + r() * 0.5) }); } out.paint = paintDisc(e.x, e.z, 0.9, '#3f2d1f'); }
      out.height = 0.2; return finish();
    }
    if (kind === 'windbreak') {
      out.noFuel = undefined;
      const spots = walk(o.pts, 2.4);
      const g = done ? lerp(0.16, 1, 1 - Math.exp(-(age / 42))) : 0;
      spots.forEach((q, i) => {
        if (i / spots.length > p) return;
        const h = done ? 5.5 * g * (0.85 + r() * 0.3) : 0.35, ww = done ? 2.6 * Math.pow(g, 0.85) : 0.3;
        const tpl = ctx.trees.get('upright' + (i % 2))!, y = H(q.x, q.z);
        const wood = new Mesh(tpl.wood, ctx.materials.wood); wood.position.set(q.x, y, q.z); wood.scale.set(ww, h, ww); wood.rotation.y = i * 2.1; wood.castShadow = true; wood.userData.shared = true;
        out.objects.push(wood);
        treeLeaves(out.inst, tpl, { leaf: 'sprigNeedle', col: i % 3 ? '#3a5b30' : '#46682f', dense: 1.1, size: 1 }, q.x, y, q.z, h, ww, i * 2.1, 0);
        if (done && age > 4) out.inst.push({ pool: 'tuft', m: mat(q.x + 1.1 * q.dx, H(q.x, q.z) - 0.02, q.z + 1.1 * q.dz, 0.8, 0.7 * g + 0.2, 0.8, i), c: C('#62803a') });
      });
      out.height = 5.5 * g + 0.5;
      if (done) out.shelter = { x: f.x, z: f.z, r: 1.2, h: 5.5 * g, porous: 0.45 };
      return finish();
    }
    if (kind === 'hedge' || kind === 'flowers') {
      const g = done ? smooth(-4, 30, age) : 0.1;
      for (const q of walk(o.pts, 0.5, p)) {
        const y = H(q.x, q.z) - 0.02;
        if (kind === 'flowers') cropPlant(out.inst, 'flowers', q.x + (r() - 0.5) * 0.5, y, q.z + (r() - 0.5) * 0.5, 0.3 + 0.7 * g, false, Math.floor(r() * 999));
        else for (let k = 0; k < 4; k++) { const s = (0.16 + 0.3 * g) * (0.8 + r() * 0.4); out.inst.push({ pool: 'sprigMid', m: mat(q.x + (r() - 0.5) * 0.4 * g, y + s * 0.5 + k * s * 0.55, q.z + (r() - 0.5) * 0.4 * g, s, s, s, r() * 7), c: C('#44702a').multiplyScalar(0.7 + k * 0.12 + r() * 0.15) }); }
      }
      out.height = 1.2; return finish();
    }
    // unknown line: a pale marked line
    tube(0.035, C('#d8cfb4'), 0.08); out.height = 0.2; return finish();
  }

  /* ---- points and areas ---- */
  const lv = level(ctx, f.ring);
  if (kind === 'tree' || kind === 'banana' || kind === 'pawpaw') {
    const pt = o.type === 'point' ? o : null;
    const spec = pt?.tree ?? { matureHeightM: kind === 'tree' ? 5 : 3, matureWidthM: Math.max(2, f.w), yearsToMature: kind === 'tree' ? 8 : 2, deciduous: false, form: 'round' as const, fruitMonths: kind === 'banana' ? [1, 2, 3] : [], firstCropYear: 2 };
    const t01 = clamp((age + 3) / (spec.yearsToMature * 12 + 3));
    const g = done ? 0.13 + 0.87 * (1 - Math.exp(-3.2 * Math.pow(t01, 1.25))) / (1 - Math.exp(-3.2)) : 0.13;
    const month = Math.floor((day - 1) / 30.44) + 1;
    const fruiting = done && spec.firstCropYear !== null && age >= spec.firstCropYear * 12 && spec.fruitMonths.includes(month);
    const h = Math.max(0.45, spec.matureHeightM * g), ww = Math.max(0.3, spec.matureWidthM * Math.pow(g, 1.1));
    out.radius = Math.max(0.5, ww / 2); out.height = h;
    out.outline = rectRing(f.x, f.z, 1, 1, 0);
    const br = clamp(spec.matureWidthM * 0.2, 0.55, 1.15);
    const planted = !o.existing && !ctx.basins.some(([x, z]) => Math.hypot(x - f.x, z - f.z) < 1.6);
    if (planted) {
      // a planting basin: water lies round a small dry mound, clear of the trunk
      out.carve = { kind: 'basin', x: f.x, z: f.z, r: br, mound: br * 0.36, p: clamp(p * 1.6) };
      if (done) out.water = { kind: 'basin', x: f.x, z: f.z, r: br };
    }
    out.paint = paintDisc(f.x, f.z, planted ? br * 1.1 : Math.max(0.6, ww * 0.42), planted ? '#6b4a2c' : '#4d3c22');
    if (p < 0.35) { if (p > 0) worksite(w, ctx, rectRing(f.x, f.z, br * 1.6, br * 1.6, 0), seed); return finish(); }
    const y = H(f.x, f.z) - 0.02;
    out.shelter = { x: f.x, z: f.z, r: ww * 0.45, h, porous: 0.35 };
    if (kind !== 'tree' || spec.form === 'palm') {
      broadleaf(out.inst, seed, f.x, y, f.z, h, ww, kind !== 'banana', fruiting, spec.fruitColor);
      return finish();
    }
    const tpl = ctx.trees.get(spec.form + (seed % 3))!;
    const turn = (seed % 628) / 100;
    const wood = new Mesh(tpl.wood, ctx.materials.wood); wood.position.set(f.x, y, f.z); wood.scale.set(ww, h, ww); wood.rotation.y = turn; wood.castShadow = wood.receiveShadow = true; wood.userData.shared = true;
    out.objects.push(wood);
    const bare = spec.deciduous ? smooth(135, 165, day) * (1 - smooth(235, 270, day)) : 0;
    const look = speciesLook(o.name, spec.form, spec.deciduous);
    treeLeaves(out.inst, tpl, look, f.x, y, f.z, h, ww, turn, bare);
    if (fruiting) treeFruit(out.inst, tpl, spec.fruitColor ?? '#d98a2a', o.name, f.x, y, f.z, h, ww, turn);
    if (done && age < 18) post(t, f.x + 0.22, y - 0.05, f.z, y + 0.9, 0.025, C('#b08a58'));
    return finish();
  }

  if (kind === 'tank') {
    const rad = clamp(Math.min(f.w, f.d) / 2, 0.3, 2.2), ht = clamp(rad * 2.1, 0.8, 3.2) * clamp(p * 1.3);
    box(t, f.x, f.z, rad * 2.3, rad * 2.3, f.rot, lv.bottom, lv.floor + 0.1, C('#a39d92'));
    const y0 = lv.floor + 0.1, n = 22, body = C('#2f6247');
    const bands: Array<[number, number, number]> = [[0, 0.86, 1], [0.86, 0.94, 0.9], [0.94, 1.02, 0.55], [1.02, 1.05, 0.2]];
    let prev: [number, number] = [0, rad];
    if (p > 0.25) for (const [, v1, k] of bands) {
      const a = prev, b: [number, number] = [ht * v1, rad * k]; prev = b;
      for (let i = 0; i < n; i++) {
        const u = i / n * 6.283, v = (i + 1) / n * 6.283, P = (q: number, h: number, rr: number) => [f.x + Math.cos(q) * rr, y0 + h, f.z + Math.sin(q) * rr];
        m.tri(P(u, a[0], a[1]), P(u, b[0], b[1]), P(v, b[0], b[1]), body, [Math.cos(u), 0, Math.sin(u)], [Math.cos(u), 0.2, Math.sin(u)], [Math.cos(v), 0.2, Math.sin(v)]);
        m.tri(P(u, a[0], a[1]), P(v, b[0], b[1]), P(v, a[0], a[1]), body, [Math.cos(u), 0, Math.sin(u)], [Math.cos(v), 0.2, Math.sin(v)], [Math.cos(v), 0, Math.sin(v)]);
      }
    }
    if (p > 0.25) for (const v of [0.18, 0.4, 0.62]) for (let i = 0; i < n; i++) { const u = i / n * 6.283, q = (i + 1) / n * 6.283; m.limb([f.x + Math.cos(u) * rad, y0 + ht * v, f.z + Math.sin(u) * rad], [f.x + Math.cos(q) * rad, y0 + ht * v, f.z + Math.sin(q) * rad], rad * 0.022, rad * 0.022, body, 4); }
    if (done) { out.water = { kind: 'tank', x: f.x, z: f.z, r: rad, y: y0, h: ht }; box(t, f.x + rad + 0.06, f.z, 0.2, 0.07, 0, y0 + 0.2, y0 + 0.27, C('#b9912f')); }
    out.radius = rad * 1.3; out.height = ht + 0.2; out.outline = rectRing(f.x, f.z, rad * 2.3, rad * 2.3, f.rot);
    out.noFuel = { x: f.x, z: f.z, r: rad + 0.8 }; out.shelter = { x: f.x, z: f.z, r: rad, h: ht, porous: 0 };
    out.paint = paintDisc(f.x, f.z, rad * 2.2, '#8f7658');
    return finish();
  }

  if (kind === 'bed' || kind === 'vegplot' || kind === 'staple') {
    const staple = kind === 'staple', raised = kind === 'bed';
    out.noFuel = { ring: f.ring }; out.block = f.ring;
    const soil = C('#452c1c');
    let top = 0;
    if (raised) {
      const stone = /stone|keyhole|spiral/i.test(o.name + (o.type === 'point' ? o.defId : '')) || seed % 2 === 0;
      top = lv.floor + 0.28;
      const ring = f.ring;
      prism(t, ring, lv.bottom, lv.floor + 0.28 * clamp(p * 1.8) - 0.04, soil, soil);
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
        if (i / ring.length > p * 1.8) break;
        if (stone) for (let s = 0.14; s < L; s += 0.28) { const x = a[0] + (b[0] - a[0]) * s / L, z = a[1] + (b[1] - a[1]) * s / L; box(t, x, z, 0.26, 0.17, ang + (r() - 0.5) * 9, lv.bottom, top + (r() - 0.6) * 0.07, C('#9b9486').multiplyScalar(0.75 + r() * 0.45)); }
        else { box(t, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, L, 0.09, ang, lv.bottom, top + 0.02, C('#9a7248').multiplyScalar(0.85 + r() * 0.2)); post(t, a[0], lv.bottom, a[1], top + 0.08, 0.06, C('#7c5836')); }
      }
      out.paint = paintRing(f.ring, '#7a5a3c', 0.5);
      out.height = 0.8;
    } else {
      out.paint = (c2, px, ppm) => { paintRing(f.ring, staple ? '#7d5232' : '#6e4a30', 0.25)(c2, px, ppm); };
      out.height = staple && cropOf(o.type === 'area' ? o.crop ?? '' : '') === 'maize' ? 1.8 : 0.6;
    }
    // rows run along the contour
    if (p >= 0.75) {
      const dh = ground.downhill;
      let ux = -dh[1], uz = dh[0];
      if (raised && o.type === 'point') { const a = f.rot * Math.PI / 180; const long = f.w >= f.d; ux = long ? Math.cos(a) : -Math.sin(a); uz = long ? Math.sin(a) : Math.cos(a); }
      const vx = -uz, vz = ux, us = f.ring.map(([x, z]) => (x - f.x) * ux + (z - f.z) * uz), vs = f.ring.map(([x, z]) => (x - f.x) * vx + (z - f.z) * vz);
      const fixed = cropOf(o.type === 'area' && o.crop ? o.crop : '');
      const list = fixed ? [fixed] : staple ? (['beans', 'sweetpotato', 'herbs', 'spinach'] as const).slice() : seasonCrops(day);
      const area = o.type === 'area' ? o.areaM2 : f.w * f.d;
      const rowGap = staple ? Math.max(0.8, Math.sqrt(area / 650)) : raised ? 0.34 : Math.max(0.5, Math.sqrt(area / 550)), inGap = staple ? rowGap * 0.55 : rowGap * 0.85;
      const summerStaple = day > 290 || day < 130;
      let i = 0, row = 0;
      for (let v = Math.min(...vs) + rowGap * 0.55; v < Math.max(...vs) - rowGap * 0.3; v += rowGap, row++) {
        const crop = list[row % list.length], stage = cropStage(day, staple ? 60 : (seed % 50) + row * 23);
        for (let u = Math.min(...us) + inGap * 0.5; u < Math.max(...us) - inGap * 0.3; u += inGap, i++) {
          const x = f.x + ux * u + vx * v + (r() - 0.5) * 0.06, z = f.z + uz * u + vz * v + (r() - 0.5) * 0.06;
          if (!inRing(f.ring, x, z)) continue;
          const y = raised ? top - 0.05 : H(x, z) - 0.02;
          if (staple && crop === 'maize' && !summerStaple) { out.inst.push({ pool: 'tuft', m: mat(x, y, z, 0.3, 0.22, 0.3, i), c: C('#b59c62') }); continue; }
          cropPlant(out.inst, crop, x, y, z, age < 1 ? 0.25 : stage.g * (raised ? 0.8 : 1), stage.ripe && age >= 3, i);
        }
        if (!raised) { const a: Pt = [f.x + ux * Math.min(...us) + vx * v, f.z + uz * Math.min(...us) + vz * v]; for (const q of walk([a, [a[0] + ux * (Math.max(...us) - Math.min(...us)), a[1] + uz * (Math.max(...us) - Math.min(...us))]], 0.45)) if (inRing(f.ring, q.x, q.z)) out.inst.push({ pool: 'stone', m: mat(q.x, H(q.x, q.z), q.z, 0.26, 0.07, 0.14, -Math.atan2(uz, ux)), c: C('#6d4329').multiplyScalar(0.85 + r() * 0.3) }); }
      }
    }
    return finish();
  }

  const gy = H(f.x, f.z);
  if (kind === 'basin') {
    const br = clamp(Math.max(f.w, f.d) / 2, 0.45, 3);
    out.carve = { kind: 'basin', x: f.x, z: f.z, r: br, mound: br * 0.3, p };
    out.paint = paintDisc(f.x, f.z, br * 1.25, '#6b4a2c'); out.height = 0.3; out.radius = br * 1.3;
    if (done) out.water = { kind: 'basin', x: f.x, z: f.z, r: br };
    out.noFuel = { x: f.x, z: f.z, r: br * 1.3 };
    if (done && age > 2) for (let i = 0; i < 10; i++) { const a = r() * 7, x = f.x + Math.cos(a) * br * 1.3, z = f.z + Math.sin(a) * br * 1.3; out.inst.push({ pool: 'tuft', m: mat(x, H(x, z) - 0.02, z, 0.28, 0.15 + 0.2 * r(), 0.28, a), c: C('#6f8c34') }); }
    return finish();
  }
  if (kind === 'pond') {
    const ring: Pt[] = o.type === 'area' ? o.ring : Array.from({ length: 20 }, (_, i) => { const a = i / 20 * 6.283, k = 0.92 + r() * 0.16, u = Math.cos(a) * Math.max(f.w, 1) / 2 * k, v = Math.sin(a) * Math.max(f.d, 1) / 2 * k, q = f.rot * Math.PI / 180; return [f.x + u * Math.cos(q) - v * Math.sin(q), f.z + u * Math.sin(q) + v * Math.cos(q)] as Pt; });
    out.outline = ring; out.carve = { kind: 'pond', ring, depth: 0.75, p };
    let lo = Infinity; for (const [x, z] of ring) lo = Math.min(lo, ground.base(x, z));
    if (done) out.water = { kind: 'pond', ring, level: lo - 0.03 };
    out.noFuel = { ring }; out.height = 0.4; out.paint = paintRing(ring, '#6f5136', 0.9);
    ring.forEach(([x, z], i) => { if (p < 0.9) return; for (let k = 0; k < 3; k++) { const a = r() * 7, qx = x + Math.cos(a) * 0.35, qz = z + Math.sin(a) * 0.35; if (k === 0) out.inst.push({ pool: 'stone', m: mat(qx, H(qx, qz) + 0.02, qz, 0.16, 0.09, 0.13, a), c: C('#8f887c').multiplyScalar(0.7 + r() * 0.5) }); else if ((i + k) % 3 === 0) out.inst.push({ pool: 'tuft', m: mat(qx, H(qx, qz) - 0.03, qz, 0.45, 0.35 + r() * 0.4, 0.45, a), c: C('#5f8434') }); } });
    return finish();
  }
  if (kind === 'compost') {
    const bays = Math.max(1, Math.round(f.w / 1.1)), bw = f.w / bays, a = f.rot * Math.PI / 180, wx = (u: number, v: number): Pt => [f.x + u * Math.cos(a) - v * Math.sin(a), f.z + u * Math.sin(a) + v * Math.cos(a)];
    for (let i = 0; i <= bays * p; i++) { const q = wx(-f.w / 2 + Math.min(i, bays) * bw, 0); for (let k = 0; k < 5; k++) box(t, q[0], q[1], 0.06, f.d, f.rot, lv.floor + k * 0.17, lv.floor + k * 0.17 + 0.12, C('#8b6a44').multiplyScalar(0.85 + r() * 0.3)); }
    const back = wx(0, -f.d / 2); for (let k = 0; k < 5; k++) if (p > k / 5) box(t, back[0], back[1], f.w, 0.06, f.rot, lv.floor + k * 0.17, lv.floor + k * 0.17 + 0.12, C('#7d5e3c'));
    for (let i = 0; i < bays && done; i++) { const q = wx(-f.w / 2 + (i + 0.5) * bw, 0); for (let k = 0; k < 40; k++) { const x = q[0] + (r() - 0.5) * bw * 0.75, z = q[1] + (r() - 0.5) * f.d * 0.75, hh = (i + 1) / bays * 0.6; out.inst.push({ pool: 'stone', m: mat(x, lv.floor + r() * hh, z, 0.14, 0.09, 0.12, r() * 7, r()), c: C(['#4a3220', '#6b5730', '#7d7a35', '#38261a'][(k + i) % 4]) }); } }
    out.height = 1; out.noFuel = { ring: f.ring }; out.paint = paintRing(f.ring, '#5d4128', 0.7);
    return finish();
  }
  const along = (u: number, v: number): Pt => { const a = f.rot * Math.PI / 180; return [f.x + u * Math.cos(a) - v * Math.sin(a), f.z + u * Math.sin(a) + v * Math.cos(a)]; };
  if (kind === 'shed' || kind === 'coop') {
    const small = kind === 'coop', legs = small ? 0.45 : 0, hw = small ? 1.1 : 2.1, base = lv.floor + legs;
    box(t, f.x, f.z, f.w + 0.1, f.d + 0.1, f.rot, lv.bottom, lv.floor, C('#8d877f'));
    if (legs) for (const [x, z] of f.ring) post(t, x, lv.floor, z, base, 0.05, C('#6d5134'));
    const wallH = hw * clamp(p / 0.8);
    prism(t, f.ring, base, base + wallH, C(small ? '#a07a4e' : '#b7b1a2'), null);
    for (let i = 0; i < f.ring.length; i++) { const a = f.ring[i], b = f.ring[(i + 1) % 4], n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.3)); for (let k = 0; k <= n; k++) { const x = lerp(a[0], b[0], k / n), z = lerp(a[1], b[1], k / n); post(t, x, base, z, base + wallH, 0.02, C(small ? '#86643f' : '#979184')); } }
    const door = along(0, f.d / 2 + 0.035);
    if (p > 0.6) box(t, door[0], door[1], small ? 0.4 : 0.85, 0.05, f.rot, base, base + Math.min(wallH, small ? 0.55 : 1.8), C('#3b2c20'));
    if (p > 0.8) {
      const P = (u: number, v: number, y: number) => { const q = along(u, v); return [q[0], y, q[1]]; };
      const x0 = -f.w / 2 - 0.2, x1 = f.w / 2 + 0.2, z0 = -f.d / 2 - 0.25, z1 = f.d / 2 + 0.35;
      m.quad(P(x0, z0, base + hw - 0.02), P(x0, z1, base + hw + 0.35), P(x1, z1, base + hw + 0.35), P(x1, z0, base + hw - 0.02), C('#9aa0a3'));
      for (let u = x0; u <= x1; u += 0.28) m.limb(P(u, z0, base + hw), P(u, z1, base + hw + 0.37), 0.022, 0.022, C('#7f868a'), 3);
      for (const u of [x0 + 0.22, x1 - 0.22]) t.tri(P(u, -f.d / 2, base + hw), P(u, f.d / 2, base + hw + 0.28), P(u, f.d / 2, base + hw), C('#8a8478'));
    }
    if (small) {
      const run = [along(f.w / 2, -f.d / 2), along(f.w / 2 + Math.max(1, f.w), -f.d / 2), along(f.w / 2 + Math.max(1, f.w), f.d / 2), along(f.w / 2, f.d / 2)];
      for (let i = 0; i < 3; i++) for (const q of walk([run[i], run[i + 1]], 0.6, done ? 1 : p)) { post(t, q.x, H(q.x, q.z), q.z, H(q.x, q.z) + 0.8, 0.025, C('#8a7256')); }
      for (let i = 0; i < 3 && done; i++) for (const y of [0.4, 0.78]) t.limb([run[i][0], H(...run[i]) + y, run[i][1]], [run[i + 1][0], H(...run[i + 1]) + y, run[i + 1][1]], 0.01, 0.01, C('#b0b0aa'), 3);
      for (let i = 0; i < 4 && done && age > 1; i++) { const q = along(f.w / 2 + 0.3 + r() * (f.w - 0.4), (r() - 0.5) * f.d * 0.7), y = H(q[0], q[1]), col = C(i % 2 ? '#8a4a28' : '#d9d2c2'), a = r() * 7; t.limb([q[0], y + 0.16, q[1]], [q[0] + Math.cos(a) * 0.14, y + 0.2, q[1] + Math.sin(a) * 0.14], 0.085, 0.05, col, 6); t.limb([q[0] + Math.cos(a) * 0.14, y + 0.2, q[1] + Math.sin(a) * 0.14], [q[0] + Math.cos(a) * 0.19, y + 0.31, q[1] + Math.sin(a) * 0.19], 0.04, 0.035, col, 5); }
    }
    out.height = hw + legs + 0.4; out.noFuel = { ring: f.ring }; out.shelter = { x: f.x, z: f.z, r: out.radius * 0.8, h: hw + legs, porous: 0 };
    out.roof = { x: f.x, z: f.z, y: base + hw }; out.paint = paintRing(f.ring, '#8f7658', 1);
    return finish();
  }
  if (kind === 'tunnel' || kind === 'shade_house' || kind === 'nursery') {
    const long = f.w >= f.d, L = Math.max(f.w, f.d), W = Math.min(f.w, f.d);
    const P = (u: number, v: number, y: number) => { const q = long ? along(u, v) : along(-v, u); return [q[0], y, q[1]]; };
    box(t, f.x, f.z, f.w + 0.15, f.d + 0.15, f.rot, lv.bottom, lv.floor, C('#8c735a'));
    const steel = C(kind === 'tunnel' ? '#c4c8c8' : '#77604a');
    const skin = new Tri(), H0 = kind === 'tunnel' ? clamp(W * 0.55, 1.4, 2.6) : kind === 'nursery' ? clamp(W * 0.5, 0.95, 1.7) : 2.3;
    const bays = Math.max(1, Math.round(L / 1.6));
    if (kind === 'tunnel') {
      const S = 10, at = (u: number, k: number) => P(u, -Math.cos(k / S * Math.PI) * W / 2, lv.floor + Math.sin(k / S * Math.PI) * H0);
      for (let i = 0; i <= bays; i++) { if (i / bays > p * 1.6) break; const u = -L / 2 + i / bays * L; for (let k = 0; k < S; k++) t.limb(at(u, k), at(u, k + 1), 0.028, 0.028, steel, 5); }
      for (const k of [2, 5, 8]) t.limb(at(-L / 2, k), at(L / 2, k), 0.018, 0.018, steel, 4);
      for (let k = 0; k < S && p > 0.65; k++) skin.quad(at(-L / 2, k), at(L / 2, k), at(L / 2, k + 1), at(-L / 2, k + 1), C('#eef4f2'));
      for (const e of [-L / 2, L / 2]) for (let k = 0; k < S && p > 0.85; k++) skin.tri(at(e, k), at(e, k + 1), P(e, 0, lv.floor), C('#eef4f2'));
    } else {
      for (let i = 0; i <= bays; i++) for (const s of [-1, 1]) { const u = -L / 2 + i / bays * L, q = P(u, s * W / 2, 0); if (i / bays <= p * 1.5) post(t, q[0], lv.floor, q[2], lv.floor + H0, 0.04, steel); }
      for (const s of [-1, 1]) if (p > 0.4) t.limb(P(-L / 2, s * W / 2, lv.floor + H0), P(L / 2, s * W / 2, lv.floor + H0), 0.03, 0.03, steel, 4);
      for (let i = 0; i <= bays && p > 0.5; i++) { const u = -L / 2 + i / bays * L; t.limb(P(u, -W / 2, lv.floor + H0), P(u, W / 2, lv.floor + H0), 0.025, 0.025, steel, 4); }
      if (p > 0.75) {
        const cl = C('#2a3b2b');
        skin.quad(P(-L / 2 - 0.1, -W / 2 - 0.1, lv.floor + H0 + 0.03), P(L / 2 + 0.1, -W / 2 - 0.1, lv.floor + H0 + 0.03), P(L / 2 + 0.1, W / 2 + 0.1, lv.floor + H0 + 0.03), P(-L / 2 - 0.1, W / 2 + 0.1, lv.floor + H0 + 0.03), cl);
        skin.quad(P(-L / 2, -W / 2, lv.floor + H0 * 0.45), P(L / 2, -W / 2, lv.floor + H0 * 0.45), P(L / 2, -W / 2, lv.floor + H0), P(-L / 2, -W / 2, lv.floor + H0), cl);
      }
    }
    if (skin.p.length) { const s = new Mesh(skin.geo(), kind === 'tunnel' ? ctx.materials.plastic : ctx.materials.shade); s.castShadow = kind !== 'tunnel'; s.receiveShadow = true; s.renderOrder = 2; out.objects.push(s); }
    if (done) {
      const benches = kind === 'nursery', rows = benches ? 2 : 3;
      for (let k = 0; k < rows; k++) {
        const v = (k - (rows - 1) / 2) * W / (rows + 0.35);
        if (benches) {
          const q = P(0, v, 0), ang = f.rot + (long ? 0 : 90);
          box(t, q[0], q[2], L - 0.35, W * 0.34, ang, lv.floor + 0.55, lv.floor + 0.6, C('#97764f'));
          for (const u of [-L / 2 + 0.3, 0, L / 2 - 0.3]) { const a = P(u, v, 0); post(t, a[0], lv.floor, a[2], lv.floor + 0.56, 0.03, C('#6d5134')); }
          for (let u = -L / 2 + 0.38; u < L / 2 - 0.3; u += 0.36) for (const dv of [-0.085, 0.085]) {
            if (W < 0.9 && dv > 0) continue;
            const a = P(u, v + dv * clamp(W, 1, 2), 0);
            box(t, a[0], a[2], long ? 0.3 : 0.14, long ? 0.14 : 0.3, f.rot, lv.floor + 0.6, lv.floor + 0.66, C('#1f2226'));
            for (let s = -1; s <= 1; s++) { const b = P(u + s * 0.09, v + dv * clamp(W, 1, 2), 0); out.inst.push({ pool: 'rosette', m: mat(b[0], lv.floor + 0.655, b[2], 0.11, 0.07 + 0.08 * r(), 0.11, r() * 7), c: C('#5b9a32').multiplyScalar(0.8 + r() * 0.5) }); }
          }
        } else for (let u = -L / 2 + 0.3; u < L / 2 - 0.2; u += 0.42) { const a = P(u, v, 0); cropPlant(out.inst, (['spinach', 'herbs', 'beans'] as const)[k % 3], a[0], lv.floor, a[2], 0.55 + 0.4 * r(), false, Math.floor(r() * 99)); }
      }
    }
    out.height = H0 + 0.2; out.noFuel = { ring: f.ring }; out.shelter = { x: f.x, z: f.z, r: out.radius * 0.7, h: H0, porous: 0.3 }; out.paint = paintRing(f.ring, '#8a6c4c', 0.8);
    return finish();
  }
  if (kind === 'kraal') {
    const ring = f.ring;
    for (let i = 0; i < ring.length; i++) { const seg: Pt[] = [ring[i], ring[(i + 1) % ring.length]]; for (const q of walk(seg, 0.22, p)) post(t, q.x, H(q.x, q.z) - 0.05, q.z, H(q.x, q.z) + 1.1 + r() * 0.35, 0.045 + r() * 0.02, C('#6e5238').multiplyScalar(0.8 + r() * 0.4)); }
    out.height = 1.4; out.noFuel = { ring }; out.paint = paintRing(ring, '#5f4631', 0.8); return finish();
  }
  if (kind === 'driveway') { out.paint = paintRing(f.ring, '#a2917a', 0.5); out.noFuel = { ring: f.ring }; out.height = 0.2; return finish(); }
  if (kind === 'cleared') { out.paint = paintRing(f.ring, '#a5754a', 0.8); out.noFuel = { ring: f.ring }; out.height = 0.2; return finish(); }
  if (kind === 'lawn') {
    const green = ground.uniforms.uGreen.value > 0.45;
    out.paint = paintRing(f.ring, green ? '#4c6b26' : '#8d8743', 0.3); out.height = 0.2;
    const n = Math.min(1400, Math.round((o.type === 'area' ? o.areaM2 : f.w * f.d) * 5));
    for (let i = 0; i < n; i++) { const x = f.x + (r() - 0.5) * f.w, z = f.z + (r() - 0.5) * f.d; if (inRing(f.ring, x, z)) out.inst.push({ pool: 'tuft', m: mat(x, H(x, z) - 0.02, z, 0.3, 0.07, 0.3, r() * 7), c: C(green ? '#5f8a30' : '#a59c55').multiplyScalar(0.8 + r() * 0.4) }); }
    return finish();
  }
  if (kind === 'patio') {
    box(t, f.x, f.z, 0, 0, 0, 0, 0, C('#000000'));
    t.p.length = 0; t.n.length = 0; t.c.length = 0;
    prism(t, f.ring, lv.bottom, lv.floor + 0.02, C('#aaa397'), C('#bdb6a8'));
    out.noFuel = { ring: f.ring }; out.height = 0.3; return finish();
  }
  if (kind === 'orchard') { out.paint = paintRing(f.ring, '#59672e55', 0.4); out.height = 0.2; return finish(); }
  if (kind === 'boundary') {
    for (const q of walk([...f.ring, f.ring[0]], 2.2)) out.inst.push({ pool: 'post', m: mat(q.x, H(q.x, q.z) - 0.05, q.z, 0.055, 0.45, 0.055), c: C('#d9cfae') });
    out.height = 0.2; return finish();
  }
  if (kind === 'trough') { box(t, f.x, f.z, f.w, f.d, f.rot, gy, gy + 0.35, C('#8b9093')); box(t, f.x, f.z, f.w * 0.86, f.d * 0.76, f.rot, gy + 0.3, gy + 0.36, C('#3b7fb5')); out.height = 0.4; return finish(); }
  if (kind === 'gate') { for (const s of [-1, 1]) { const q = along(s * f.w / 2, 0); post(t, q[0], H(q[0], q[1]) - 0.05, q[1], H(q[0], q[1]) + 1.5, 0.06, C('#7a6248')); } for (const y of [0.3, 0.7, 1.1]) if (p >= y) box(t, f.x, f.z, f.w, 0.05, f.rot, gy + y, gy + y + 0.08, C('#9a7a54')); out.height = 1.5; return finish(); }
  if (kind === 'playground') {
    out.paint = paintRing(f.ring, '#c4a06a', 0.6); out.noFuel = { ring: f.ring };
    const red = C('#c04a32'), blue = C('#2f6fa8'), yel = C('#dba927');
    for (const s of [-1, 1]) for (const k of [-1, 1]) { const a = along(s * 1.1, k * 0.55), b = along(s * 1.1, 0); t.limb([a[0], H(a[0], a[1]), a[1]], [b[0], gy + 1.9, b[1]], 0.045, 0.045, blue, 6); }
    const a = along(-1.1, 0), b = along(1.1, 0); t.limb([a[0], gy + 1.9, a[1]], [b[0], gy + 1.9, b[1]], 0.05, 0.05, red, 6);
    for (const u of [-0.45, 0.45]) { const q = along(u, 0); for (const d of [-0.18, 0.18]) { const c = along(u + d, 0); t.limb([c[0], gy + 1.88, c[1]], [c[0], gy + 0.55, c[1]], 0.01, 0.01, C('#444444'), 3); } box(t, q[0], q[1], 0.42, 0.18, f.rot, gy + 0.5, gy + 0.55, yel); }
    out.height = 2; return finish();
  }
  if (kind === 'berm') {
    const a = f.rot * Math.PI / 180, long = f.w >= f.d, h = Math.max(f.w, f.d) / 2, ux = long ? Math.cos(a) : -Math.sin(a), uz = long ? Math.sin(a) : Math.cos(a);
    const pts: Pt[] = o.type === 'area' ? [...o.ring, o.ring[0]] : [[f.x - ux * h, f.z - uz * h], [f.x + ux * h, f.z + uz * h]];
    out.carve = { kind: 'berm', pts, widthM: clamp(Math.min(f.w, f.d), 0.5, 1.4), p }; out.height = 0.4; return finish();
  }
  if (kind === 'flowers') {
    out.paint = paintRing(f.ring, '#6b4a2c', 0.3); out.height = 0.6; out.noFuel = { ring: f.ring };
    const n = Math.min(500, Math.round((o.type === 'area' ? o.areaM2 : f.w * f.d) * 3)), g = done ? smooth(-2, 12, age) : 0.1;
    for (let i = 0; i < n && p >= 0.6; i++) { const x = f.x + (r() - 0.5) * f.w, z = f.z + (r() - 0.5) * f.d; if (inRing(f.ring, x, z)) cropPlant(out.inst, i % 3 ? 'flowers' : 'herbs', x, H(x, z) - 0.02, z, 0.3 + 0.7 * g, false, i); }
    return finish();
  }
  if (kind === 'fitting') { post(t, f.x, gy - 0.1, f.z, gy + 0.75 * clamp(p), 0.06, C('#4a6f8f')); box(t, f.x, f.z, 0.55, 0.55, f.rot, gy - 0.1, gy + 0.08, C('#aaa397')); if (done) { t.limb([f.x, gy + 0.68, f.z], [f.x + 0.2, gy + 0.68, f.z], 0.03, 0.025, C('#b9912f'), 6); } out.height = 0.9; return finish(); }
  if (kind === 'bench') { for (const u of [-0.55, 0.55]) { const q = along(u * f.w / 1.4, 0); box(t, q[0], q[1], 0.1, 0.4, f.rot, gy - 0.05, gy + 0.42 * clamp(p), C('#6d5134')); } if (done) { box(t, f.x, f.z, f.w, 0.42, f.rot, gy + 0.42, gy + 0.48, C('#a5804f')); const b = along(0, -0.2); box(t, b[0], b[1], f.w, 0.06, f.rot, gy + 0.62, gy + 0.85, C('#a5804f')); } out.height = 0.9; return finish(); }
  if (kind === 'sign') { post(t, f.x, gy - 0.1, f.z, gy + 1.1 * clamp(p), 0.05, C('#6d5134')); if (done) box(t, f.x, f.z, 0.8, 0.06, f.rot, gy + 0.8, gy + 1.25, C('#e4d9bd')); out.height = 1.3; return finish(); }
  if (kind === 'washline') { for (const s of [-1, 1]) { const q = along(s * f.w / 2, 0); post(t, q[0], H(q[0], q[1]) - 0.1, q[1], H(q[0], q[1]) + 1.8 * clamp(p), 0.04, C('#8d9193')); } const a = along(-f.w / 2, 0), b = along(f.w / 2, 0); for (const y of [1.65, 1.76]) if (done) t.limb([a[0], H(...a) + y, a[1]], [b[0], H(...b) + y, b[1]], 0.008, 0.008, C('#c9c9c9'), 3); out.height = 1.8; return finish(); }
  if (kind === 'beehive') { for (const [x, z] of rectRing(f.x, f.z, 0.45, 0.4, f.rot)) post(t, x, gy - 0.05, z, gy + 0.35, 0.03, C('#6d5134')); for (let i = 0; i < 3 && p > i / 3; i++) box(t, f.x, f.z, 0.55, 0.48, f.rot, gy + 0.35 + i * 0.22, gy + 0.55 + i * 0.22, C(['#d8c48a', '#c9b06f', '#e2d3a2'][i])); box(m, f.x, f.z, 0.66, 0.58, f.rot, gy + 1.01, gy + 1.07, C('#8b9093')); out.height = 1.1; return finish(); }
  if (kind === 'solar') { const n = along(0, 0); for (const [x, z] of f.ring) post(t, x, H(x, z) - 0.05, z, H(x, z) + (z > n[1] ? 0.95 : 0.35), 0.04, C('#8d9193')); if (done) { const P = f.ring.map(([x, z]) => [x, gy + (z > f.z ? 1.0 : 0.4), z]); m.quad(P[0], P[1], P[2], P[3], C('#1b2f55')); m.quad(P[3], P[2], P[1], P[0], C('#1b2f55')); } out.height = 1.1; return finish(); }
  // Anything unknown: a plain labelled box, so nothing is made up.
  box(t, f.x, f.z, f.w, f.d, f.rot, lv.bottom, lv.floor + clamp(Math.min(f.w, f.d), 0.3, 1.2) * clamp(p), C('#cbbd97'));
  out.height = clamp(Math.min(f.w, f.d), 0.3, 1.2) + 0.2;
  return finish();
}

/** An invisible solid used only to find what was tapped. */
export function pickProxy(b: Built, ground: Ground, id: string): Mesh {
  const xs = b.outline.map((p) => p[0]), zs = b.outline.map((p) => p[1]);
  const x = b.closed ? (Math.min(...xs) + Math.max(...xs)) / 2 : b.centre[0], z = b.closed ? (Math.min(...zs) + Math.max(...zs)) / 2 : b.centre[1];
  const geo: BufferGeometry = new BoxGeometry(Math.max(0.8, Math.min(Math.max(...xs) - Math.min(...xs), 8)), Math.max(0.5, b.height), Math.max(0.8, Math.min(Math.max(...zs) - Math.min(...zs), 8)));
  const m = new Mesh(geo, new MeshBasicMaterial());
  m.position.set(x, ground.height(x, z) + b.height / 2, z); m.userData.id = id; m.updateMatrixWorld();
  return m;
}
export const nearLine = (pts: Pt[], x: number, z: number) => { let d = 1e9; for (let i = 1; i < pts.length; i++) d = Math.min(d, segDist(x, z, pts[i - 1], pts[i])); return d; };
export { bearing, makeTree, lineLength };
