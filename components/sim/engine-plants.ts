// Procedural plants: branched trees with clustered leaves, bananas, pawpaws, shrubs, grass and crops.
import { BufferGeometry, Color, DoubleSide, MeshStandardMaterial, Vector3, type Texture } from 'three';
import type { SimTree } from '../../lib/sim/types';
import { clamp, hashStr, lerp, mat, rng, Tri, type Inst } from './engine-util';

/* ---------- shared leaf shapes (one instance = a sprig of leaves) ---------- */
const WHITE = new Color(1, 1, 1);
function leaf(t: Tri, o: Vector3, dir: Vector3, up: Vector3, len: number, wid: number, col: Color, nrm: Vector3) {
  const side = dir.clone().cross(up).normalize().multiplyScalar(wid / 2);
  const mid = o.clone().addScaledVector(dir, len * 0.46).addScaledVector(up, len * 0.07), tip = o.clone().addScaledVector(dir, len);
  const n = nrm.toArray();
  const a = mid.clone().add(side), b = mid.clone().sub(side);
  t.tri(o.toArray(), a.toArray(), tip.toArray(), col, n, n, n);
  t.tri(o.toArray(), tip.toArray(), b.toArray(), col, n, n, n);
}
/** A round sprig of radius about 1: many small pointed leaves facing outward and up. */
export function sprigGeo(seed: number, count: number, len: number, wid: number): BufferGeometry {
  const r = rng(seed), t = new Tri();
  for (let i = 0; i < count; i++) {
    const out = new Vector3(r() * 2 - 1, r() * 1.6 - 0.7, r() * 2 - 1).normalize();
    const o = out.clone().multiplyScalar(0.25 + r() * 0.62);
    const dir = new Vector3(out.x + (r() - 0.5) * 1.6, out.y * 0.4 - 0.25 + (r() - 0.5), out.z + (r() - 0.5) * 1.6).normalize();
    const up = new Vector3((r() - 0.5) * 0.7, 1, (r() - 0.5) * 0.7).normalize();
    const nrm = out.clone().multiplyScalar(0.55).add(new Vector3((r() - 0.5) * 0.6, 0.75, (r() - 0.5) * 0.6)).normalize();
    const k = 0.78 + r() * 0.45;
    leaf(t, o, dir, up, len * (0.75 + r() * 0.5), wid * (0.8 + r() * 0.4), new Color(k, k, k * (0.85 + r() * 0.3)), nrm);
  }
  return t.geo();
}
/** A tuft of thin blades, 1 high. */
export function tuftGeo(seed: number): BufferGeometry {
  const r = rng(seed), t = new Tri();
  for (let i = 0; i < 9; i++) {
    const a = r() * Math.PI * 2, lean = r() * 0.55, w = 0.05 + r() * 0.04, h = 0.5 + r() * 0.5;
    const bx = Math.cos(a) * 0.14 * r(), bz = Math.sin(a) * 0.14 * r();
    const mx = bx + Math.cos(a) * lean * 0.45, mz = bz + Math.sin(a) * lean * 0.45;
    const sx = -Math.sin(a) * w, sz = Math.cos(a) * w, n = [Math.cos(a) * 0.3, 0.92, Math.sin(a) * 0.3];
    const k = 0.8 + r() * 0.4, c = new Color(k, k, k);
    t.tri([bx - sx, 0, bz - sz], [bx + sx, 0, bz + sz], [mx, h * 0.7, mz], c.clone().multiplyScalar(0.75), n, n, n);
    t.tri([mx - sx * 0.6, h * 0.55, mz - sz * 0.6], [mx + sx * 0.6, h * 0.55, mz + sz * 0.6], [bx + Math.cos(a) * lean, h, bz + Math.sin(a) * lean], c, n, n, n);
  }
  return t.geo();
}
/** Broad-leaved crop rosette, 1 high and about 1 across. */
export function rosetteGeo(seed: number): BufferGeometry {
  const r = rng(seed), t = new Tri();
  for (let i = 0; i < 11; i++) {
    const a = i * 2.39996 + r(), f = i / 11;
    const dir = new Vector3(Math.cos(a) * (1 - f * 0.65), 0.35 + f * 1.1, Math.sin(a) * (1 - f * 0.65)).normalize();
    const k = 0.75 + f * 0.45;
    leaf(t, new Vector3(0, f * 0.28, 0), dir, new Vector3(0, 1, 0), 0.62 + r() * 0.25, 0.3 + r() * 0.1, new Color(k, k, k), new Vector3(Math.cos(a) * 0.4, 0.85, Math.sin(a) * 0.4).normalize());
  }
  return t.geo();
}
/** One long arching blade with a torn edge (banana, pawpaw, palm). Lies along +x, length 1. */
export function bladeGeo(): BufferGeometry {
  const t = new Tri(), N = 12, pts: Array<[number, number, number]> = [];
  for (let i = 0; i <= N; i++) { const s = i / N; pts.push([s * 0.92, Math.sin(s * 2.3) * 0.34 - s * s * s * 0.28, s < 0.14 ? 0.012 : Math.sin(Math.PI * clamp((s - 0.1) / 0.9) ** 0.75) * 0.17 + 0.006]); }
  for (let i = 0; i < N; i++) {
    const a = pts[i], b = pts[i + 1], notch = i % 3 === 2 ? 0.72 : 1;
    for (const side of [-1, 1]) {
      const n = [-0.15, 0.95, side * 0.28];
      const k = 0.85 + ((i * 7 + side + 8) % 5) * 0.06, c = new Color(k, k, k);
      const m0 = [a[0], a[1], 0], m1 = [b[0], b[1], 0], e0 = [a[0] + 0.01, a[1] - a[2] * 0.3, side * a[2]], e1 = [b[0] + 0.01, b[1] - b[2] * 0.3, side * b[2] * notch];
      t.tri(m0, e0, e1, c, n, n, n); t.tri(m0, e1, m1, c, n, n, n);
    }
    t.tri([a[0], a[1] + 0.008, -0.009], [b[0], b[1] + 0.006, 0], [a[0], a[1] + 0.008, 0.009], new Color(1.35, 1.35, 0.9), [0, 1, 0], [0, 1, 0], [0, 1, 0]);
  }
  return t.geo();
}
export const leafMaterial = (map?: Texture) => new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.82, metalness: 0, ...(map ? { map } : {}) });

/* ---------- tree templates: unit height 1, unit crown width 1 ---------- */
export type TreeForm = SimTree['form'];
export interface TreeTemplate { wood: BufferGeometry; tips: Array<{ p: Vector3; ao: number; rank: number }> }
const BARK = new Color('#5b4636');

export function makeTree(form: TreeForm, seed: number): TreeTemplate {
  const r = rng(seed), t = new Tri(), tips: TreeTemplate['tips'] = [];
  const shape = form === 'upright' ? { low: 0.14, top: 0.98, lobes: 16, fork: 0.22 }
    : form === 'flat' ? { low: 0.56, top: 0.98, lobes: 13, fork: 0.36 }
    : { low: 0.2, top: 0.97, lobes: 15, fork: 0.24 };
  const cy = (shape.low + shape.top) / 2, ry = (shape.top - shape.low) / 2;
  const bend = () => (r() - 0.5) * 0.05;
  const fork = new Vector3(bend(), shape.fork, bend());
  t.limb([0, -0.02, 0], [fork.x * 0.5, shape.fork * 0.5, fork.z * 0.5], 0.042, 0.032, BARK, 9);
  t.limb([fork.x * 0.5, shape.fork * 0.5, fork.z * 0.5], fork.toArray(), 0.032, 0.027, BARK, 9);
  if (form === 'upright') t.limb(fork.toArray(), [bend(), 0.82, bend()], 0.027, 0.006, BARK);
  // Lobes of foliage spread over the crown, with gaps between them; a limb reaches each one.
  for (let i = 0; i < shape.lobes; i++) {
    const a = i * 2.39996 + r() * 0.7, f = (i + 0.5) / shape.lobes;
    const yy = 1 - 2 * f, rad = Math.sqrt(Math.max(0, 1 - yy * yy));
    const out = i < 2 ? 0.25 : 0.66 + r() * 0.16;
    const c = new Vector3(Math.cos(a) * rad * 0.5 * out, cy + yy * ry * (form === 'flat' ? 0.55 : 0.82), Math.sin(a) * rad * 0.5 * out);
    if (form === 'flat') { const q = Math.sqrt(f) * 0.42; c.set(Math.cos(a) * q, 0.86 - q * q * 0.5 + (r() - 0.5) * 0.07, Math.sin(a) * q); }
    const start = form === 'upright' ? new Vector3(0, clamp(c.y - 0.16, shape.fork, 0.75), 0) : fork;
    const mid = start.clone().lerp(c, 0.5).add(new Vector3(bend(), 0.03 + bend(), bend()));
    t.limb(start.toArray(), mid.toArray(), 0.018, 0.012, BARK, 5);
    t.limb(mid.toArray(), c.toArray(), 0.012, 0.004, BARK, 4);
    const lr = (form === 'upright' ? 0.2 : form === 'flat' ? 0.17 : 0.2) * (0.8 + r() * 0.45);
    for (let j = 0; j < 30; j++) {
      const d = new Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize().multiplyScalar(0.45 + 0.55 * Math.sqrt(r()));
      const p = new Vector3(c.x + d.x * lr, c.y + d.y * lr * (form === 'flat' ? 0.34 : 0.62), c.z + d.z * lr);
      p.y = Math.max(shape.low * 0.9, p.y);
      const radial = Math.hypot(p.x, p.z) / 0.5, high = (p.y - shape.low) / (shape.top - shape.low);
      tips.push({ p, ao: clamp(0.5 + 0.34 * Math.max(radial, high) + 0.2 * d.y, 0.45, 1.08), rank: r() });
      if (j < 3) t.limb(c.toArray(), p.toArray(), 0.0045, 0.0018, BARK, 3);
    }
  }
  tips.sort((a, b) => a.rank - b.rank);
  return { wood: t.geo(), tips };
}

/* ---------- species look ---------- */
export interface Species { leaf: 'sprigBig' | 'sprigMid' | 'sprigFine' | 'sprigNeedle'; col: string; dense: number; size: number }
export function speciesLook(name: string, form: TreeForm, deciduous: boolean): Species {
  const n = name.toLowerCase();
  const s = (leafKind: Species['leaf'], col: string, dense = 1, size = 1): Species => ({ leaf: leafKind, col, dense, size });
  if (/mango/.test(n)) return s('sprigBig', '#2f5a1c', 1.15, 1);
  if (/avo/.test(n)) return s('sprigBig', '#426b22', 1.05, 1.05);
  if (/litchi|lychee/.test(n)) return s('sprigMid', '#2c5520', 1.2);
  if (/orange|lemon|citrus|grapefruit|naartjie/.test(n)) return s('sprigMid', '#2b4d17', 1.25, 0.85);
  if (/moringa/.test(n)) return s('sprigFine', '#7f9c4c', 0.6, 1.1);
  if (/macadamia/.test(n)) return s('sprigMid', '#35561f', 1.1);
  if (/marula|fig|plum|peach|apple|pear|pomegranate/.test(n)) return s('sprigMid', deciduous ? '#5d7d28' : '#32581f', 1);
  if (/olive/.test(n)) return s('sprigFine', '#73835a', 0.9);
  if (/acacia|thorn|flat/.test(n) || form === 'flat') return s('sprigFine', '#557232', 0.9, 0.9);
  if (/pine|cypress|casuarina/.test(n)) return s('sprigNeedle', '#2e4a2a', 1.1);
  const tones = ['#3b6122', '#49702a', '#2f5626', '#56732b'];
  return s('sprigMid', tones[hashStr(n) % tones.length], 1);
}

/** Leaf instances for a tree standing at (x,y,z) with the given height and crown width. */
export function treeLeaves(out: Inst[], tpl: TreeTemplate, look: Species, x: number, y: number, z: number, h: number, w: number, turn: number, bare: number) {
  const size = clamp(0.1 + 0.07 * w, 0.1, 0.46) * look.size;
  const area = Math.PI * w * h * 0.6;
  const n = Math.round(clamp(area / (size * size) * 0.62 * look.dense, 14, tpl.tips.length) * (1 - bare * 0.93));
  const base = new Color(look.col), c = Math.cos(turn), s = Math.sin(turn);
  for (let i = 0; i < n; i++) {
    const q = tpl.tips[i], px = (q.p.x * c + q.p.z * s) * w, pz = (-q.p.x * s + q.p.z * c) * w;
    const k = q.ao * (0.86 + ((i * 37) % 29) / 100);
    const col = base.clone().multiplyScalar(k);
    if (i % 17 === 0) col.lerp(new Color('#9aab3c'), 0.35);
    if (bare > 0.2) col.lerp(new Color('#a2782c'), 0.6);
    const sz = size * (0.82 + ((i * 13) % 11) / 30);
    out.push({ pool: look.leaf, m: mat(x + px, y + q.p.y * h, z + pz, sz, sz * 0.85, sz, i * 2.1), c: col });
  }
}
export function treeFruit(out: Inst[], tpl: TreeTemplate, color: string, name: string, x: number, y: number, z: number, h: number, w: number, turn: number) {
  const n = Math.min(140, Math.round(w * h * 5)), c = Math.cos(turn), s = Math.sin(turn);
  const r = clamp(/mango|avo|pawpaw/i.test(name) ? 0.075 : 0.05, 0.03, 0.09), col = new Color(color);
  for (let i = 0; i < n; i++) {
    const q = tpl.tips[(i * 7 + 3) % tpl.tips.length];
    if (q.p.y < 0.2) continue;
    const px = (q.p.x * c + q.p.z * s) * w * 1.08, pz = (-q.p.x * s + q.p.z * c) * w * 1.08;
    out.push({ pool: 'fruit', m: mat(x + px, y + q.p.y * h - 0.1, z + pz, r, r * (/mango|avo|pear/i.test(name) ? 1.35 : 1), r), c: col.clone().multiplyScalar(0.85 + (i % 5) * 0.08) });
  }
}

/** Banana clump or pawpaw: soft stems with long blades. `h` = height now. */
export function broadleaf(out: Inst[], seed: number, x: number, y: number, z: number, h: number, w: number, pawpaw: boolean, fruit: boolean, fruitColor = '#86a42e') {
  const r = rng(seed);
  const stems = pawpaw ? 1 : h < 1 ? 2 : 5;
  for (let s = 0; s < stems; s++) {
    const f = s ? 0.5 + r() * 0.4 : 1, a = r() * Math.PI * 2, d = s ? w * 0.16 * (0.5 + r()) : 0;
    const sx = x + Math.cos(a) * d, sz = z + Math.sin(a) * d, hh = h * f, st = hh * (pawpaw ? 0.84 : 0.56);
    const rad = clamp(hh * (pawpaw ? 0.028 : 0.042), 0.02, 0.13);
    out.push({ pool: 'post', m: mat(sx, y, sz, rad, st, rad), c: new Color(pawpaw ? '#8b8a68' : '#6d7a35') });
    const leaves = pawpaw ? 14 : 9;
    for (let k = 0; k < leaves; k++) {
      const t = k / (leaves - 1), yaw = k * 2.39996 + r();
      const len = (pawpaw ? Math.max(0.35, w * 0.5) : hh * 0.66) * (0.75 + r() * 0.35);
      const dead = !pawpaw && k === 0 && hh > 1.4;
      const tilt = dead ? -1.1 : lerp(-0.15, 1.15, t);
      const col = new Color(dead ? '#8a6a32' : pawpaw ? '#4d7426' : '#4f7d27').multiplyScalar(0.8 + 0.4 * t * r() + 0.15);
      out.push({ pool: 'blade', m: mat(sx, y + st * (0.86 + 0.16 * t), sz, len, len, len * (pawpaw ? 1.5 : 1.2), yaw, 0, tilt), c: col });
    }
    if (fruit && s === 0) {
      for (let k = 0; k < (pawpaw ? 9 : 16); k++) {
        const a2 = k * 2.4, rr = rad + (pawpaw ? 0.07 : 0.1);
        out.push({ pool: 'fruit', m: mat(sx + Math.cos(a2) * rr * (pawpaw ? 1 : 0.6) + (pawpaw ? 0 : 0.25), y + st - 0.1 - k * (pawpaw ? 0.035 : 0.022), sz + Math.sin(a2) * rr * 0.6, pawpaw ? 0.06 : 0.035, pawpaw ? 0.095 : 0.08, pawpaw ? 0.06 : 0.035, 0, 0, 0.3), c: new Color(k % 4 ? fruitColor : '#c9a02e') });
      }
    }
  }
}

/* ---------- crops ---------- */
export type Crop = 'maize' | 'beans' | 'sweetpotato' | 'cabbage' | 'spinach' | 'pumpkin' | 'cassava' | 'herbs' | 'flowers';
export function cropOf(text: string): Crop | null {
  const t = text.toLowerCase();
  if (/maize|mealie|sorghum|millet|corn/.test(t)) return 'maize';
  if (/bean|cowpea|pea|groundnut|jugo|lablab/.test(t)) return 'beans';
  if (/sweet ?potato|potato|amadumbe|taro/.test(t)) return 'sweetpotato';
  if (/pumpkin|squash|melon|butternut|cucurbit/.test(t)) return 'pumpkin';
  if (/cassava/.test(t)) return 'cassava';
  return null;
}
/** Bed vegetables by season: day of year in the southern hemisphere. */
export function seasonCrops(day: number): Crop[] {
  const warm = day < 110 || day > 270;
  return warm ? ['spinach', 'beans', 'herbs', 'sweetpotato'] : ['cabbage', 'spinach', 'herbs', 'cabbage'];
}
/** How far the current crop has grown (0.2..1) and whether it has ripened. */
export function cropStage(day: number, offset: number): { g: number; ripe: boolean } {
  const t = (((day + offset) % 120) + 120) % 120 / 120;
  return { g: clamp(0.22 + t * 1.15, 0.2, 1), ripe: t > 0.72 };
}
export function cropPlant(out: Inst[], crop: Crop, x: number, y: number, z: number, g: number, ripe: boolean, i: number) {
  const j = 0.82 + ((i * 29) % 37) / 100, turn = i * 2.4;
  const put = (pool: string, col: string, h: number, w: number, dy = 0, dx = 0, dz = 0) => out.push({ pool, m: mat(x + dx, y + dy, z + dz, w * j, h * j, w * j, turn), c: new Color(col).multiplyScalar(0.85 + (i % 7) * 0.05) });
  switch (crop) {
    case 'maize':
      put('tuft', ripe ? '#a99245' : '#5b8a2a', 1.9 * g, 0.55 * g);
      for (let k = 1; k <= 3; k++) put('rosette', ripe ? '#b09a50' : '#4f8226', 0.34 * g, 0.55 * g, k * 0.36 * g);
      if (ripe) put('fruit', '#d7a524', 0.12, 0.045, 0.95 * g, 0.07);
      break;
    case 'beans': put('rosette', ripe ? '#8a8f35' : '#4c8429', 0.38 * g, 0.42 * g); break;
    case 'sweetpotato': put('rosette', '#2f6b2a', 0.16 * g, 0.75 * g); break;
    case 'pumpkin':
      put('rosette', '#3d7328', 0.3 * g, 0.95 * g);
      if (ripe && i % 2 === 0) put('fruit', '#c8741d', 0.11, 0.17, 0.09, 0.22, 0.1);
      break;
    case 'cassava': put('post', '#7a5c3d', 1.3 * g, 0.025); put('rosette', '#44782b', 0.55 * g, 0.85 * g, 1.1 * g); break;
    case 'cabbage': put('rosette', '#6f9a70', 0.26 * g, 0.44 * g); if (g > 0.6) put('fruit', '#9fbf82', 0.09 * g, 0.11 * g, 0.09); break;
    case 'spinach': put('rosette', '#39742a', 0.34 * g, 0.38 * g); break;
    case 'herbs': put('tuft', '#6d8f48', 0.3 * g, 0.5 * g); break;
    case 'flowers': put('tuft', '#5d8438', 0.45 * g, 0.55 * g); if (g > 0.5) for (let k = 0; k < 4; k++) put('fruit', k % 2 ? '#c65ea0' : '#e0b32a', 0.03, 0.03, 0.34 * g + k * 0.02, Math.cos(k * 1.7) * 0.14, Math.sin(k * 1.7) * 0.14); break;
  }
}
export { WHITE };
