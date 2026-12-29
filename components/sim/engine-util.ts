// Small shared helpers for the 3D site simulation. No React.
import {
  BufferGeometry, Color, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Material, Matrix4,
  Object3D, Quaternion, Euler, Vector3, Mesh, Texture,
} from 'three';

export type Pt = [number, number];
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hashStr(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }

const h2 = (x: number, y: number) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise2(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return lerp(lerp(h2(i, j), h2(i + 1, j), a), lerp(h2(i, j + 1), h2(i + 1, j + 1), a), b);
}

/** Unit vector (x,z) pointing toward a compass bearing: 0 = north = -z, 90 = east = +x. */
export const bearing = (deg: number): Pt => [Math.sin(deg * Math.PI / 180), -Math.cos(deg * Math.PI / 180)];

export function lineLength(p: Pt[]): number { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return l; }
/** Points every `step` metres along a polyline, with the unit direction and distance travelled. */
export function walk(p: Pt[], step: number, upTo = 1): Array<{ x: number; z: number; dx: number; dz: number; s: number }> {
  const out: Array<{ x: number; z: number; dx: number; dz: number; s: number }> = [];
  if (p.length < 2) return out;
  const total = lineLength(p) * upTo, n = Math.max(1, Math.round(total / step));
  let seg = 0, done = 0, len = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]);
  for (let k = 0; k <= n; k++) {
    const s = total * k / n;
    while (s > done + len && seg < p.length - 2) { done += len; seg++; len = Math.hypot(p[seg + 1][0] - p[seg][0], p[seg + 1][1] - p[seg][1]); }
    const t = len ? clamp((s - done) / len) : 0, a = p[seg], b = p[seg + 1];
    out.push({ x: lerp(a[0], b[0], t), z: lerp(a[1], b[1], t), dx: len ? (b[0] - a[0]) / len : 1, dz: len ? (b[1] - a[1]) / len : 0, s });
  }
  return out;
}
export function inRing(r: Pt[], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
}
export function segDist(x: number, z: number, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l) : 0;
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
export function ringCentre(r: Pt[]): Pt { let x = 0, z = 0; for (const p of r) { x += p[0]; z += p[1]; } return [x / r.length, z / r.length]; }
export function rectRing(x: number, z: number, w: number, d: number, rotDeg: number): Pt[] {
  const a = rotDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return ([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] as Pt[]).map(([u, v]) => [x + u * c - v * s, z + u * s + v * c]);
}

/** Plain triangle builder: positions, normals, colours. */
export class Tri {
  p: number[] = []; n: number[] = []; c: number[] = [];
  tri(a: number[], b: number[], d: number[], col: Color, na?: number[], nb?: number[], nd?: number[]) {
    let n = na;
    if (!n) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
      n = [x / l, y / l, z / l];
    }
    this.p.push(...a, ...b, ...d); this.n.push(...n, ...(nb ?? n), ...(nd ?? n));
    for (let i = 0; i < 3; i++) this.c.push(col.r, col.g, col.b);
  }
  quad(a: number[], b: number[], c: number[], d: number[], col: Color) { this.tri(a, b, c, col); this.tri(a, c, d, col); }
  /** A tapered round limb between two points. */
  limb(a: number[], b: number[], ra: number, rb: number, col: Color, sides = 7) {
    const d = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const u = new Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(), v = d.clone().cross(u);
    const ring = (o: number[], r: number, k: number) => { const t = k / sides * Math.PI * 2, n = [u.x * Math.cos(t) + v.x * Math.sin(t), u.y * Math.cos(t) + v.y * Math.sin(t), u.z * Math.cos(t) + v.z * Math.sin(t)]; return { p: [o[0] + n[0] * r, o[1] + n[1] * r, o[2] + n[2] * r], n }; };
    for (let k = 0; k < sides; k++) {
      const a0 = ring(a, ra, k), a1 = ring(a, ra, k + 1), b0 = ring(b, rb, k), b1 = ring(b, rb, k + 1);
      this.tri(a0.p, a1.p, b1.p, col, a0.n, a1.n, b1.n); this.tri(a0.p, b1.p, b0.p, col, a0.n, b1.n, b0.n);
    }
  }
  geo(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.c, 3));
    return g;
  }
}

export interface Inst { pool: string; m: Matrix4; c: Color }
const _q = new Quaternion(), _e = new Euler(), _p = new Vector3(), _s = new Vector3();
export function mat(x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, ry = 0, rx = 0, rz = 0): Matrix4 {
  return new Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
}

/** One instanced mesh that is refilled whenever the scene changes; grows as needed. */
export class Pool {
  mesh: InstancedMesh | null = null;
  private cap = 0;
  // Explicit fields keep the actual renderer importable in Node's strip-only tests.
  private readonly parent: Object3D;
  private readonly geo: BufferGeometry;
  private readonly material: Material;
  private readonly shadow: boolean;
  constructor(parent: Object3D, geo: BufferGeometry, material: Material, shadow: boolean) {
    this.parent = parent; this.geo = geo; this.material = material; this.shadow = shadow;
  }
  fill(list: Inst[]) {
    if (list.length > this.cap) {
      this.drop();
      this.cap = Math.ceil(list.length * 1.3) + 16;
      this.mesh = new InstancedMesh(this.geo, this.material, this.cap);
      this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(this.cap * 3), 3);
      this.mesh.frustumCulled = false;
      this.mesh.castShadow = this.shadow; this.mesh.receiveShadow = true;
      this.parent.add(this.mesh);
    }
    if (!this.mesh) return;
    for (let i = 0; i < list.length; i++) { this.mesh.setMatrixAt(i, list[i].m); this.mesh.setColorAt(i, list[i].c); }
    this.mesh.count = list.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  drop() { if (this.mesh) { this.parent.remove(this.mesh); this.mesh.dispose(); this.mesh = null; } }
}

/** Free geometries under a group (shared materials are disposed once by the engine). */
export function freeGeometry(o: Object3D, shared: Set<BufferGeometry>) {
  o.traverse((c) => { const g = (c as Mesh).geometry; if (g && !shared.has(g)) g.dispose(); });
}
export function freeMaterial(m: Material) { const t = (m as Material & { map?: Texture | null }).map; t?.dispose(); m.dispose(); }
