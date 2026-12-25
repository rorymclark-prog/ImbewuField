// The nine generated maps as overlays on the 3D scene. Everything is draped on the ground as it is now,
// and rebuilt only when the maps, the ground or what has been built changes.
import {
  BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial,
  Points, ShaderMaterial, Sprite, Vector3,
} from 'three';
import { ZONE_DEFS } from '../../lib/design-elements';
import { INK, STAGE_COLORS, STAGE_NAMES, sortOf, windColor, zoneColor, type MapSort } from '../../lib/sim/map-colors';
import { boundaryRing, contentRing, fallDirection, sectionLine } from '../../lib/sim/section';
import type { SimMapId, SimObject, SimScene, SimView, StageId } from '../../lib/sim/types';
import type { Built } from './engine-build';
import { swaleHalf, type Ground } from './engine-ground';
import { label, sunPosition, wedgeMesh } from './engine-sectors';
import { bearing, clamp, inRing, lerp, lineLength, rectRing, ringCentre, segDist, walk, type Pt } from './engine-util';

/** One design object, how much of it is built at the month shown, and what the engine built for it. */
export interface MapItem { o: SimObject; p: number; built?: Built }

export interface Maps {
  group: Group;
  setView(v: SimView): void;
  /** stages = the order the work is done in, for the numbers on the phasing map. */
  setSite(items: MapItem[], signature: string, stages: StageId[]): void;
  step(dt: number): boolean;
  /** Ground points the camera has to take in besides the plot (the sector wedges sit outside it). */
  fit(maps: SimMapId[]): Vector3[];
  dispose(): void;
}

// earlier in this list = draws an outline or a name first; later maps do not draw it again
const ORDER: SimMapId[] = ['sector', 'zones', 'water', 'phasing', 'earthworks', 'planting', 'structures', 'base', 'whole'];
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const TOTAL_LABELS = 22;

export const groupName = (name: string) => {
  const s = name.replace(/[\s_-]*(#|no\.?\s*)?\d+$/i, '').trim() || name;
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const inkOn = (hex: string) => { const c = parseInt(hex.slice(1), 16); return ((c >> 16) * 0.299 + ((c >> 8) & 255) * 0.587 + (c & 255) * 0.114) > 140 ? '#14200f' : '#ffffff'; };

interface Name { text: string; x: number; z: number; up: number; bg: string; fg: string; priority: number; order: number }
interface Shape { ring?: Pt[]; line?: Pt[]; c: Pt; area: number; top: number }

export function makeMaps(scene: SimScene, ground: Ground, reduced: boolean): Maps {
  const group = new Group();
  const E = ground.extent;
  const W = clamp(E / 120, 0.14, 0.45); // the width of a plain line, in metres
  const dh = fallDirection(scene);
  const H = (x: number, z: number) => ground.height(x, z);
  const bring = boundaryRing(scene) ?? contentRing(scene);
  const bx = bring.map((p) => p[0]), bz = bring.map((p) => p[1]);
  const cx = (Math.min(...bx) + Math.max(...bx)) / 2, cz = (Math.min(...bz) + Math.max(...bz)) / 2;
  const hx = Math.max(3, (Math.max(...bx) - Math.min(...bx)) / 2), hz = Math.max(3, (Math.max(...bz) - Math.min(...bz)) / 2);
  const houses = scene.objects.flatMap((o) => (o.type === 'area' && o.kind === 'house' ? [o.ring] : []));

  /* ---------- materials, kept for the life of the view ---------- */
  const mats = new Map<string, MeshBasicMaterial>();
  const paint = (color: string, opacity: number, order: number, ghost = false) => {
    const k = `${color}|${opacity}|${order}|${ghost}`;
    let m = mats.get(k);
    if (!m) {
      m = new MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, depthTest: !ghost, side: DoubleSide, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 - order * 0.2, polygonOffsetUnits: -2 - order });
      mats.set(k, m);
    }
    return m;
  };
  const dpr = { value: Math.min(typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1, 2) };
  const dotMat = new ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { dpr },
    vertexShader: 'uniform float dpr;void main(){gl_PointSize=6.*dpr;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;gl_FragColor=vec4(mix(vec3(.92,.98,1.),vec3(.04,.3,.7),smoothstep(.45,.75,d)),1.);}' });
  const grow = { value: 0 };
  const wetMat = new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: { grow },
    vertexShader: 'attribute float u;varying float v;void main(){v=u;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform float grow;varying float v;void main(){float a=1.-smoothstep(grow-.2,grow,v);if(a<=0.)discard;gl_FragColor=vec4(.02,.16,.42,a*(.62-.3*v));\n#include <colorspace_fragment>\n}' });

  /* ---------- state ---------- */
  let items: MapItem[] = [], stages: StageId[] = [], sig = '', key = '', view: SimView | null = null;
  let names: Name[] = [];
  const outlined = new Set<string>(), named = new Set<string>();
  let hidden: Sprite[] = [];
  interface Flow { pts: Pt[]; len: number; y: number; dripOnly: boolean }
  let flows: Flow[] = [], dots: Points | null = null, dotCount: number[] = [], clock = 0, wetting = false;

  function empty() {
    group.traverse((c) => {
      if (c instanceof Sprite) { c.material.map?.dispose(); c.material.dispose(); return; }
      (c as Mesh).geometry?.dispose();
    });
    group.clear();
    for (const s of hidden) s.userData.off = false;
    hidden = []; flows = []; dots = null; names = []; outlined.clear(); named.clear(); wetting = false;
  }

  /* ---------- drawing on the ground ---------- */
  function addMesh(p: number[], idx: number[], color: string, opacity: number, order: number, ghost = 0) {
    if (!idx.length) return;
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(p, 3));
    g.setIndex(idx);
    const m = new Mesh(g, paint(color, opacity, order));
    m.renderOrder = order; m.frustumCulled = false; group.add(m);
    // a faint second pass through whatever stands in front, so a line is never lost behind a crown or a roof
    if (ghost) { const f = new Mesh(g, paint(color, ghost, order, true)); f.renderOrder = order + 0.05; f.frustumCulled = false; group.add(f); }
  }
  function dense(pts: Pt[], step = 0.3): Pt[] {
    const out: Pt[] = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
      for (let k = i > 1 ? 1 : 0; k <= n; k++) out.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]);
    }
    return out;
  }
  const normalAt = (pts: Pt[], i: number): Pt => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  };
  function ribbon(line: Pt[], width: number, color: string, order: number, o: { opacity?: number; dash?: number; lift?: number; ghost?: number } = {}) {
    if (line.length < 2) return;
    const pts = dense(line, o.dash ? Math.min(0.3, o.dash / 3) : 0.3), lift = o.lift ?? 0.09;
    const p: number[] = [], idx: number[] = [];
    let s = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i], [nx, nz] = normalAt(pts, i);
      for (const side of [-1, 1]) { const u = x + nx * side * width / 2, v = z + nz * side * width / 2; p.push(u, H(u, v) + lift, v); }
      if (i) {
        s += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
        if (!o.dash || Math.floor(s / o.dash) % 2 === 0) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
      }
    }
    addMesh(p, idx, color, o.opacity ?? 1, order, o.ghost ?? 0);
  }
  const closedRing = (r: Pt[]) => [...r, r[0]];
  /** Small squares over an area, each coloured (or left out) by what `pick` says of its middle. */
  function cells(rings: Pt[][], pick: (x: number, z: number) => string | null, opacity: number, order: number, lift = 0.05) {
    const xs = rings.flatMap((r) => r.map((p) => p[0])), zs = rings.flatMap((r) => r.map((p) => p[1]));
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const c = clamp(Math.max(x1 - x0, z1 - z0) / 150, 0.1, 0.6);
    const nx = Math.max(1, Math.ceil((x1 - x0) / c)), nz = Math.max(1, Math.ceil((z1 - z0) / c)), sx = (x1 - x0) / nx, sz = (z1 - z0) / nz;
    const by = new Map<string, { p: number[]; idx: number[] }>();
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const u = x0 + i * sx, v = z0 + j * sz, col = pick(u + sx / 2, v + sz / 2);
      if (!col) continue;
      let b = by.get(col); if (!b) by.set(col, b = { p: [], idx: [] });
      const k = b.p.length / 3;
      for (const [a, d] of [[u, v], [u + sx, v], [u + sx, v + sz], [u, v + sz]]) b.p.push(a, H(a, d) + lift, d);
      b.idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
    }
    for (const [col, b] of by) addMesh(b.p, b.idx, col, opacity, order);
  }
  const fill = (ring: Pt[], color: string, opacity: number, order: number, lift = 0.05) => cells([ring], (x, z) => (inRing(ring, x, z) ? color : null), opacity, order, lift);
  function disc(x: number, z: number, r: number, color: string, opacity: number, order: number, ghost = 0) {
    const N = 32, R = 4, p: number[] = [x, H(x, z) + 0.07, z], idx: number[] = [];
    for (let j = 1; j <= R; j++) for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, u = x + Math.cos(a) * r * j / R, v = z + Math.sin(a) * r * j / R; p.push(u, H(u, v) + 0.07, v); }
    for (let i = 0; i < N; i++) {
      const n = (i + 1) % N; idx.push(0, 1 + n, 1 + i);
      for (let j = 1; j < R; j++) { const a = 1 + (j - 1) * N, b = 1 + j * N; idx.push(a + i, a + n, b + i, a + n, b + n, b + i); }
    }
    addMesh(p, idx, color, opacity, order, ghost);
  }
  /** A draped arrow from a to b. */
  function arrow(a: Pt, b: Pt, width: number, color: string, order: number, opacity = 1, ghost = 0.25) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.3) return;
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, head = Math.min(L * 0.55, width * 3.2);
    const neck: Pt = [b[0] - ux * head, b[1] - uz * head];
    ribbon([a, neck], width, color, order, { opacity, ghost });
    const p = [[neck[0] - uz * head * 0.65, neck[1] + ux * head * 0.65], [neck[0] + uz * head * 0.65, neck[1] - ux * head * 0.65], b].flatMap(([x, z]) => [x, H(x, z) + 0.1, z]);
    addMesh(p, [0, 1, 2], color, opacity, order, ghost);
  }
  /** Draw a ring once, however many maps ask for it. */
  function edge(id: string, ring: Pt[], width: number, color: string, order: number, o: Parameters<typeof ribbon>[4] = {}) {
    if (outlined.has(id)) return;
    outlined.add(id); ribbon(closedRing(ring), width, color, order, o);
  }
  function path(id: string, pts: Pt[], width: number, color: string, order: number, o: Parameters<typeof ribbon>[4] = {}) {
    if (outlined.has(id)) return;
    outlined.add(id); ribbon(pts, width, color, order, o);
  }

  /* ---------- what an object covers ---------- */
  const circle = (x: number, z: number, r: number, n = 36): Pt[] => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * Math.PI * 2) * r, z + Math.sin(i / n * Math.PI * 2) * r] as Pt);
  const canopy = (o: SimObject) => (o.type === 'point' ? (o.tree?.matureWidthM ?? Math.max(o.wM, o.dM)) / 2 : 1);
  /** The middle of an area, or its widest open ground when the middle lies outside it or under a house. */
  function nameSpot(o: SimObject & { type: 'area' }): Pt {
    const mid = ringCentre(o.ring);
    const roofs = o.kind === 'house' || o.kind === 'boundary' ? [] : houses;
    const open = (x: number, z: number) => inRing(o.ring, x, z) && !roofs.some((r) => inRing(r, x, z));
    if (open(mid[0], mid[1])) return mid;
    const xs = o.ring.map((p) => p[0]), zs = o.ring.map((p) => p[1]);
    let best = mid, room = 0;
    for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) {
      const x = lerp(Math.min(...xs), Math.max(...xs), i / 24), z = lerp(Math.min(...zs), Math.max(...zs), j / 24);
      if (!open(x, z)) continue;
      const d = Math.min(...[o.ring, ...roofs].flatMap((r) => r.map((p, k) => segDist(x, z, p, r[(k + 1) % r.length]))));
      if (d > room) { room = d; best = [x, z]; }
    }
    return best;
  }
  function shapeOf(it: MapItem): Shape {
    const o = it.o, top = clamp(it.built?.height ?? 0.4, 0.3, 3);
    if (o.type === 'area') return { ring: o.ring, c: nameSpot(o), area: o.areaM2, top };
    if (o.type === 'line') { const m = walk(o.pts, lineLength(o.pts) / 2)[1]; return { line: o.pts, c: m ? [m.x, m.z] : o.pts[0], area: lineLength(o.pts) * o.widthM, top }; }
    const s = sortOf(o);
    const round = s === 'fruit' || s === 'indigenous' || s === 'otherTree' || s === 'banana' || s === 'storage' || s === 'basin' || s === 'pond' || s === 'tap';
    const r = s === 'storage' || s === 'basin' || s === 'pond' ? Math.max(o.wM, o.dM) / 2 * 1.12 : s === 'tap' ? 0.45 : canopy(o);
    return { ring: round ? circle(o.x, o.z, Math.max(0.4, r)) : rectRing(o.x, o.z, Math.max(0.4, o.wM), Math.max(0.4, o.dM), o.rotDeg), c: [o.x, o.z], area: o.wM * o.dM, top: round && s !== 'storage' ? 0.4 : top };
  }
  const shown = (it: MapItem) => it.o.existing || it.p > 0;
  /** A fence that runs round the plot edge would only draw the boundary a second time. */
  const onBoundary = (o: SimObject) => {
    if (o.type !== 'line') return false;
    const x = o.pts.map((p) => p[0]), z = o.pts.map((p) => p[1]);
    return [Math.min(...x) - Math.min(...bx), Math.max(...x) - Math.max(...bx), Math.min(...z) - Math.min(...bz), Math.max(...z) - Math.max(...bz)].every((v) => Math.abs(v) < 2.5);
  };

  /** One name for each set of things with the same name, placed on the member nearest their middle. */
  function nameGroups(list: MapItem[], bg: (it: MapItem) => string, priority: number, cap: number, score: (it: MapItem, s: Shape) => number = (_i, s) => s.area) {
    const groups = new Map<string, Array<{ it: MapItem; s: Shape }>>();
    for (const it of list) {
      if (named.has(it.o.id)) continue;
      const g = groupName(it.o.name), k = g.toLowerCase();
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push({ it, s: shapeOf(it) });
    }
    const ranked = [...groups.values()].map((m) => ({ m, w: m.reduce((s, q) => s + score(q.it, q.s), 0) })).sort((a, b) => b.w - a.w).slice(0, cap);
    ranked.forEach(({ m }, order) => {
      const mx = m.reduce((s, q) => s + q.s.c[0], 0) / m.length, mz = m.reduce((s, q) => s + q.s.c[1], 0) / m.length;
      const at = m.reduce((a, q) => (Math.hypot(q.s.c[0] - mx, q.s.c[1] - mz) < Math.hypot(a.s.c[0] - mx, a.s.c[1] - mz) ? q : a));
      const color = bg(at.it);
      names.push({ text: m.length > 1 ? `${groupName(at.it.o.name)} x ${m.length}` : groupName(at.it.o.name), x: at.s.c[0], z: at.s.c[1] - (sortOf(at.it.o) === 'tap' ? 1.8 : 0), up: at.s.top + 0.3, bg: color, fg: inkOn(color), priority, order });
      for (const q of m) { named.add(q.it.o.id); hideBoxName(q.it); }
    });
  }
  /** The engine's own name over a plain box would repeat ours. */
  function hideBoxName(it: MapItem) {
    for (const x of it.built?.objects ?? []) if (x instanceof Sprite) { x.userData.off = true; hidden.push(x); }
  }
  const say = (text: string, x: number, z: number, priority: number, bg = '#fbf7ec', up = 0.5, order = 0) => names.push({ text, x, z, up, bg, fg: inkOn(bg), priority, order });
  const on = (map: SimMapId) => items.filter((it) => it.o.maps.includes(map) && shown(it));

  /* ---------- base ---------- */
  function clipped(pts: Pt[], ring: Pt[]): Pt[][] {
    const runs: Pt[][] = [];
    let cur: Pt[] = [];
    for (const [x, z] of dense(pts, 0.25)) {
      if (inRing(ring, x, z)) cur.push([x, z]); else if (cur.length) { runs.push(cur); cur = []; }
    }
    if (cur.length) runs.push(cur);
    return runs.filter((r) => r.length > 1);
  }
  function contours() {
    const lab = (text: string, p: Pt, order: number) => say(text, p[0], p[1], 46, '#fff6d8', 0.15, order);
    const west = (runs: Pt[][]) => runs.flat().reduce((a, p) => (p[0] - p[1] * 0.01 < a[0] - a[1] * 0.01 ? p : a));
    if (scene.contours) {
      const iv = scene.contours.intervalM || 1;
      const fifth = (e: number) => Math.round(e / iv) % 5 === 0;
      const some = scene.contours.lines.some((l) => fifth(l.elevM));
      const limit: Pt[] = [[-E, -E], [E, -E], [E, E], [-E, E]];
      let n = 0;
      for (const l of scene.contours.lines) {
        const runs = clipped(l.pts, limit);
        for (const r of runs) ribbon(r, fifth(l.elevM) ? W * 1.1 : W * 0.55, INK.contour, 7, { opacity: 0.95, lift: 0.08 });
        if (runs.length && (some ? fifth(l.elevM) : n < 6)) lab(`${+l.elevM.toFixed(2)} m`, west(runs), n++);
      }
      return;
    }
    const slope = scene.slopePct / 100;
    if (slope <= 0) return;
    const along = bring.map(([x, z]) => x * dh[0] + z * dh[1]), top = Math.min(...along), low = Math.max(...along);
    const total = (low - top) * slope;
    const iv = [0.25, 0.5, 1, 2].find((v) => total / v <= 9) ?? 2;
    const ax: Pt = [-dh[1], dh[0]], reach = E * 3;
    for (let k = 1; k * iv <= total + 1e-6; k++) {
      const d = top + k * iv / slope, m: Pt = [dh[0] * d, dh[1] * d];
      const runs = clipped([[m[0] - ax[0] * reach, m[1] - ax[1] * reach], [m[0] + ax[0] * reach, m[1] + ax[1] * reach]], bring);
      if (!runs.length) continue;
      for (const r of runs) ribbon(r, k % 5 === 0 ? W * 1.1 : W * 0.55, INK.contour, 7, { opacity: 0.95, lift: 0.08 });
      const drop = +(k * iv).toFixed(2);
      if (iv >= 0.5 || k % 2 === 0) lab(`-${drop} m`, west(runs), k);
    }
  }
  function base() {
    contours();
    const ring = boundaryRing(scene);
    if (ring) for (const it of items) if (it.o.kind === 'boundary') { edge(it.o.id, ring, W * 1.5, INK.boundary, 7.4, { ghost: 0.35 }); }
    const there = items.filter((it) => it.o.existing && it.o.kind !== 'boundary' && (it.o.maps.includes('base') || it.o.maps.includes('whole')));
    for (const it of there) {
      if (onBoundary(it.o)) { named.add(it.o.id); continue; }
      const s = shapeOf(it);
      if (s.ring) edge(it.o.id, s.ring, W * 0.9, INK.existing, 7.2, { ghost: 0.25 }); else path(it.o.id, s.line!, W * 0.9, INK.existing, 7.2, { ghost: 0.25 });
    }
    nameGroups(there.filter((it) => !onBoundary(it.o)), () => '#ffffff', 52, 10);
    if (ring) nameGroups(items.filter((it) => it.o.kind === 'boundary'), () => INK.boundary, 49, 1);
    const { a, b } = sectionLine(scene);
    ribbon([a, b], W * 1.2, INK.section, 7.6, { dash: Math.max(0.7, E / 40), ghost: 0.5 });
    say('A', a[0], a[1], 58, INK.section, 0.3); say('B', b[0], b[1], 58, INK.section, 0.3);
    if (scene.slopePct > 0) {
      const ax: Pt = [-dh[1], dh[0]], side = Math.min(hx, hz) * 0.5, len = Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.3;
      let m: Pt = [(a[0] + b[0]) / 2 + ax[0] * side, (a[1] + b[1]) / 2 + ax[1] * side];
      if (!inRing(bring, m[0], m[1])) m = [(a[0] + b[0]) / 2 - ax[0] * side, (a[1] + b[1]) / 2 - ax[1] * side];
      arrow([m[0] - dh[0] * len / 2, m[1] - dh[1] * len / 2], [m[0] + dh[0] * len / 2, m[1] + dh[1] * len / 2], W * 2.4, INK.fall, 7.8, 0.85);
      const way = COMPASS[Math.round((((scene.aspectDeg % 360) + 360) % 360) / 45) % 8];
      say(`Falls ${+scene.slopePct.toFixed(1)} % ${way}${scene.slopeBasis === 'example-assumption' ? ' (example figure)' : ''}`, m[0], m[1], 60, '#fbf7ec', 0.4);
    }
  }

  /* ---------- sector ---------- */
  /** Distance from the middle to just outside the plot in a compass direction: a rounded rectangle. */
  const rim = (deg: number) => { const d = bearing(deg); return 1 / Math.pow(Math.pow(Math.abs(d[0]) / hx, 4) + Math.pow(Math.abs(d[1]) / hz, 4), 0.25); };
  const out = (deg: number, r: number): Pt => { const d = bearing(deg); return [cx + d[0] * r, cz + d[1] * r]; };
  const depth = clamp(Math.min(hx, hz) * 0.32, 3.5, 9);
  function sectorPlan() {
    const wedges = [...scene.winds.map((w) => ({ from: w.fromDeg, text: w.name, color: windColor(w) })),
      ...(scene.fire ? [{ from: scene.fire.fromDeg, text: 'Fire', color: INK.fire }] : [])];
    const placed: Array<{ from: number; ring: number }> = [];
    const list = wedges.map((w) => {
      const near = placed.filter((q) => Math.abs(((q.from - w.from) % 360 + 540) % 360 - 180) < 30);
      let ring = 0; while (near.some((q) => q.ring === ring)) ring++;
      placed.push({ from: w.from, ring });
      const r0 = rim(w.from) + 4.2 + ring * (depth + 1.2);
      return { ...w, r0, r1: r0 + depth };
    });
    const arcs = ([[172, 1.3, 'Winter sun', INK.winterSun], [355, 2.8, 'Summer sun', INK.summerSun]] as Array<[number, number, string, string]>).map(([day, gap, text, color]) => {
      const pts: Pt[] = [];
      for (let h = 3; h <= 21.01; h += 0.25) { const s = sunPosition(scene.latDeg, day, h); if (s.el > 0) { const deg = (s.az * 180 / Math.PI + 360) % 360; pts.push(out(deg, rim(deg) + gap)); } }
      return { day, pts, text, color };
    });
    return { list, arcs };
  }
  function sector() {
    const { list, arcs } = sectorPlan();
    for (const a of arcs) {
      if (a.pts.length < 3) continue;
      const winter = a.day === 172;
      ribbon(a.pts, W * 2.6, '#5a3a06', 2.4, { opacity: 0.55, ghost: 0.2, lift: 0.1, ...(winter ? { dash: 1.6 } : {}) });
      ribbon(a.pts, W * 1.6, a.color, 2.6, { ghost: 0.5, lift: 0.12, ...(winter ? { dash: 1.6 } : {}) });
      const end = a.pts[winter ? a.pts.length - 1 : 0];
      for (const i of [0, a.pts.length - 1]) disc(a.pts[i][0], a.pts[i][1], W * 1.9, a.color, 1, 2.7);
      say(a.text, end[0], end[1], 92, a.color, 0.4);
    }
    for (const w of list) {
      group.add(wedgeMesh(ground, cx, cz, w.from, w.color, w.r0, w.r1, 15, 0.8));
      const rim0: Pt[] = [], rim1: Pt[] = [];
      for (let i = 0; i <= 8; i++) { const deg = w.from + (i / 8 - 0.5) * 30; rim0.push(out(deg, w.r0)); rim1.push(out(deg, w.r1)); }
      ribbon([...rim0, ...rim1.reverse(), rim0[0]], W * 0.9, w.color, 2.8, { ghost: 0.3, lift: 0.14 });
      arrow(out(w.from, w.r1 - 0.4), out(w.from, w.r0 - 1.2), W * 2, w.color, 2.9);
      const at = out(w.from, w.r1 + 0.3);
      say(w.text, at[0], at[1], 96, w.color, 0.8);
    }
    const n = out(0, rim(0) + 4.4);
    say('N', n[0], n[1], 94, '#1f2a1c', 0.6);
  }

  /* ---------- zones ---------- */
  function zones() {
    const list = [...scene.effortZones].sort((a, b) => b.areaM2 - a.areaM2);
    if (!list.length) return;
    const inner = [...list].reverse();
    const at = (x: number, z: number) => inner.find((q) => inRing(q.ring, x, z));
    cells(list.map((z) => z.ring), (x, z) => { const q = at(x, z); return q ? zoneColor(q.zone) : null; }, 0.46, 1.2);
    list.forEach((z, i) => {
      ribbon(closedRing(z.ring), W * 1.9, '#ffffff', 1.4 + i * 0.01, { opacity: 0.85, lift: 0.07 });
      ribbon(closedRing(z.ring), W * 1.1, zoneColor(z.zone), 1.5 + i * 0.01, { ghost: 0.35, lift: 0.08 });
    });
    for (const z of list) {
      // the name goes where the zone is widest and not covered by an inner one
      const xs = z.ring.map((p) => p[0]), zs = z.ring.map((p) => p[1]);
      let best: Pt = ringCentre(z.ring), room = -1;
      for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) {
        const x = lerp(Math.min(...xs), Math.max(...xs), i / 24), y = lerp(Math.min(...zs), Math.max(...zs), j / 24);
        if (at(x, y) !== z) continue;
        let d = 1e9; for (const q of list) for (let k = 0; k < q.ring.length; k++) d = Math.min(d, segDist(x, y, q.ring[k], q.ring[(k + 1) % q.ring.length]));
        // among equal places, the one furthest toward the bottom of the plan
        const score = d + (y - Math.min(...zs)) * 0.002 - Math.abs(x - (Math.min(...xs) + Math.max(...xs)) / 2) * 0.004;
        if (score > room) { room = score; best = [x, y]; }
      }
      const name = z.name || ZONE_DEFS[z.zone as 0 | 1 | 2 | 3 | 4 | 5].label;
      say(/^zone\s*\d/i.test(name) ? name : `${z.zone}. ${name}`, best[0], best[1], 90, zoneColor(z.zone), 0.2, z.zone);
    }
  }

  /* ---------- water ---------- */
  const inHouse = (p: Pt) => houses.some((r) => inRing(r, p[0], p[1]));
  function water() {
    const list = on('water');
    const stores = list.filter((it) => { const s = sortOf(it.o); return s === 'storage' || s === 'pond'; });
    const storePts = scene.objects.flatMap((o) => (o.type === 'point' && (sortOf(o) === 'storage') ? [[o.x, o.z] as Pt] : []));
    const nearest = (p: Pt, to: Pt[]) => to.reduce((m, q) => Math.min(m, Math.hypot(p[0] - q[0], p[1] - q[1])), 1e9);
    const overflow = (from: Pt, len: number) => {
      const to: Pt = [from[0] + dh[0] * len, from[1] + dh[1] * len];
      if (!inHouse(to) && !inHouse(from)) arrow(from, to, W * 1.5, INK.overflow, 9.6);
    };
    const pipeVerts = list.flatMap((it) => (it.o.type === 'line' && sortOf(it.o) === 'pipe' ? it.o.pts : []));
    for (const it of list) {
      const o = it.o, sort = sortOf(o), s = shapeOf(it);
      if (sort === 'swale' && o.type === 'line') {
        const hw = swaleHalf(o.widthM);
        ribbon(o.pts, hw * 1.9, INK.swale, 4, { opacity: 0.62, ghost: 0.18, lift: 0.07 });
        outlined.add(o.id);
        const a = o.pts[0], b = o.pts[o.pts.length - 1], low = ground.base(a[0], a[1]) < ground.base(b[0], b[1]) ? a : b;
        if (scene.slopePct > 0) overflow([low[0] + dh[0] * (hw + 0.2), low[1] + dh[1] * (hw + 0.2)], 2.4);
      } else if (o.type === 'line') {
        const drip = sort === 'drip', grey = sort === 'greywater';
        path(o.id, o.pts, drip ? W * 0.85 : W * 1.25, drip ? INK.drip : grey ? INK.greywater : INK.pipe, 9, { ghost: 0.7, lift: 0.14, ...(grey ? { dash: 0.9 } : drip ? { dash: 0.45 } : {}) });
        if (o.pts.length > 1 && it.p >= 1 || o.existing) {
          const ends: Pt[] = [o.pts[0], o.pts[o.pts.length - 1]];
          const targets = grey ? [...houses.flat()] : drip ? [...storePts, ...pipeVerts] : storePts;
          const d0 = nearest(ends[0], targets), d1 = nearest(ends[1], targets);
          // which way the water goes is only known when one end is at the tank (or the house, for greywater)
          if (drip || Math.min(d0, d1) < (grey ? 6 : 3)) flows.push({ pts: d1 < d0 ? [...o.pts].reverse() : o.pts, len: lineLength(o.pts), y: 0.2, dripOnly: drip });
        }
      } else if (sort === 'tap') {
        disc(s.c[0], s.c[1], 0.55, '#ffffff', 1, 9.2, 0.6); disc(s.c[0], s.c[1], 0.36, INK.tap, 1, 9.3, 0.9);
      } else if (sort === 'pond') {
        fill(s.ring!, INK.swale, 0.55, 4.1, 0.08);
        edge(o.id, s.ring!, W * 1.2, INK.storage, 9.1, { ghost: 0.35, lift: 0.12 });
      } else {
        edge(o.id, s.ring!, W * 1.4, sort === 'storage' ? INK.storage : INK.swale, 9.1, { ghost: 0.6, lift: 0.12 });
        if (sort === 'storage') disc(s.c[0], s.c[1], Math.max(0.4, s.ring ? Math.hypot(s.ring[0][0] - s.c[0], s.ring[0][1] - s.c[1]) : 1), INK.swale, 0.4, 4.2);
      }
    }
    if (scene.slopePct > 0) for (const it of stores) {
      const s = shapeOf(it), r = Math.max(...s.ring!.map((q) => (q[0] - s.c[0]) * dh[0] + (q[1] - s.c[1]) * dh[1]));
      overflow([s.c[0] + dh[0] * (r + 0.3), s.c[1] + dh[1] * (r + 0.3)], 1.9);
    }
    nameGroups(stores, () => '#e6f4ff', 80, 8);
    nameGroups(list.filter((it) => !stores.includes(it)), () => '#e6f4ff', 74, 8);
  }

  /* ---------- earthworks ---------- */
  function offset(pts: Pt[], d: number): Pt[] {
    const run = dense(pts, 0.4);
    return run.map((p, i) => { let [nx, nz] = normalAt(run, i); if (nx * dh[0] + nz * dh[1] < 0) { nx = -nx; nz = -nz; } return [p[0] + nx * d, p[1] + nz * d] as Pt; });
  }
  const EARTH: MapSort[] = ['swale', 'berm', 'basin', 'pond', 'terrace'];
  function earthworks() {
    const list = on('earthworks');
    for (const it of list) {
      const o = it.o, sort = sortOf(o);
      if (sort === 'swale' && o.type === 'line') {
        const hw = swaleHalf(o.widthM), bw = Math.max(0.4, hw * 1.3);
        // with the water map on, the channel is its blue band; here only the bank is added
        if (!view!.maps.includes('water')) ribbon(o.pts, hw * 1.9, INK.dug, 3, { opacity: 0.85, ghost: 0.2 });
        ribbon(offset(o.pts, hw + bw * 0.55), bw, INK.raised, 3.1, { opacity: 0.9, ghost: 0.2, lift: 0.1 });
        outlined.add(o.id);
        if (scene.slopePct > 0) {
          const run = walk(o.pts, 1), n = Math.max(1, Math.round(lineLength(o.pts) / 6));
          for (let k = 0; k < n; k++) {
            const q = run[Math.min(run.length - 1, Math.round((k + 0.5) / n * (run.length - 1)))];
            let nx = -q.dz, nz = q.dx; if (nx * dh[0] + nz * dh[1] < 0) { nx = -nx; nz = -nz; }
            const a: Pt = [q.x - nx * (hw + 2.6), q.z - nz * (hw + 2.6)];
            if (!inHouse(a)) arrow(a, [q.x - nx * (hw + 0.15), q.z - nz * (hw + 0.15)], W * 1.1, INK.runoff, 3.4, 0.9, 0.2);
          }
        }
      } else if (o.type === 'line') {
        ribbon(o.pts, clamp(o.widthM, 0.5, 1.4), INK.raised, 3.1, { opacity: 0.9, ghost: 0.2 });
        outlined.add(o.id);
      } else if (sort === 'basin') {
        const s = shapeOf(it), r = o.type === 'point' ? clamp(Math.max(o.wM, o.dM) / 2, 0.45, 3) : Math.sqrt(o.areaM2 / Math.PI);
        disc(s.c[0], s.c[1], r, INK.dug, 0.85, 3, 0.2);
        const a0 = Math.atan2(dh[1], dh[0]);
        const bank = Array.from({ length: 19 }, (_, i) => { const a = a0 + (i / 18 - 0.5) * 3.6; return [s.c[0] + Math.cos(a) * r * 1.18, s.c[1] + Math.sin(a) * r * 1.18] as Pt; });
        ribbon(bank, Math.max(W * 1.2, r * 0.38), INK.raised, 3.2, { ghost: 0.25, lift: 0.12 });
        outlined.add(o.id);
      } else {
        const s = shapeOf(it), raised = sort === 'berm' || sort === 'terrace';
        fill(s.ring!, raised ? INK.raised : INK.dug, raised ? 0.75 : sort === 'pond' ? 0.7 : 0.45, 3);
        edge(o.id, s.ring!, W * 0.8, raised ? '#7a5200' : INK.raised, 3.2, { ghost: 0.25, lift: 0.1 });
      }
    }
    nameGroups(list, (it) => { const s = sortOf(it.o); return s === 'berm' || s === 'terrace' ? '#ffe7ae' : '#f3ddcb'; }, 70, 10, (it, s) => (EARTH.includes(sortOf(it.o)) ? 100 : 0) + s.area);
  }

  /* ---------- planting ---------- */
  const PLANT_INK: Partial<Record<MapSort, string>> = { fruit: INK.fruit, indigenous: INK.indigenous, otherTree: INK.otherTree, banana: INK.banana, windbreak: INK.windbreak, bed: INK.bed, field: INK.field, orchard: INK.fruit };
  function planting() {
    const list = on('planting');
    for (const it of list) {
      const o = it.o, sort = sortOf(o), color = PLANT_INK[sort] ?? INK.layerPlanting, s = shapeOf(it);
      if (o.type === 'line') {
        ribbon(o.pts, Math.max(W * 2, o.widthM), color, 5, { opacity: 0.55, ghost: 0.15 });
        outlined.add(o.id);
      } else if (sort === 'fruit' || sort === 'indigenous' || sort === 'otherTree' || sort === 'banana') {
        const r = Math.max(0.4, canopy(o));
        disc(s.c[0], s.c[1], r, color, 0.3, 5);
        edge(o.id, s.ring!, W, color, 5.3, { ghost: 0.45, lift: 0.1 });
        disc(s.c[0], s.c[1], W * 0.9, color, 1, 5.4, 0.7);
      } else {
        if (sort !== 'orchard') fill(s.ring!, color, sort === 'bed' ? 0.4 : 0.3, 5.1);
        edge(o.id, s.ring!, W, color, 5.2, { ghost: 0.3, lift: 0.1, ...(sort === 'orchard' ? { dash: 0.9 } : {}) });
      }
    }
    nameGroups(list, (it) => PLANT_INK[sortOf(it.o)] ?? '#e6f1d8', 62, 14, (it, s) => (it.o.type === 'point' && it.o.tree ? 30 : 0) + s.area);
  }

  /* ---------- structures ---------- */
  const structInk = (s: MapSort) => (s === 'access' ? INK.access : s === 'animals' ? INK.animals : INK.building);
  function structures() {
    const list = on('structures');
    for (const it of list) {
      const o = it.o, sort = sortOf(o), color = structInk(sort), s = shapeOf(it);
      if (onBoundary(o)) continue;
      if (s.line) path(o.id, s.line, W * 1.1, color, 6, { ghost: 0.35 });
      else {
        if (sort !== 'access') fill(s.ring!, color, 0.45, 6);
        edge(o.id, s.ring!, W * 1.2, color, 6.2, { ghost: 0.5, lift: 0.11, ...(sort === 'access' ? { dash: 0.8 } : {}) });
      }
    }
    nameGroups(list.filter((it) => !onBoundary(it.o)), (it) => { const s = sortOf(it.o); return s === 'access' ? '#f4f0e4' : structInk(s); }, 64, 14, (it, s) => (sortOf(it.o) === 'access' ? 0 : 60) + s.area);
  }

  /* ---------- whole design ---------- */
  function whole() {
    const list = on('whole');
    const layer = (s: MapSort) => (['storage', 'pipe', 'greywater', 'drip', 'tap'].includes(s) ? INK.layerWater : ['swale', 'berm', 'basin', 'pond', 'terrace'].includes(s) ? INK.layerEarth
      : ['fruit', 'indigenous', 'otherTree', 'banana', 'windbreak', 'bed', 'field', 'orchard'].includes(s) ? INK.layerPlanting : s === 'boundary' ? INK.boundary : INK.layerStructures);
    for (const it of list) {
      const sort = sortOf(it.o), s = shapeOf(it);
      if (onBoundary(it.o)) continue;
      const color = layer(sort);
      if (s.line) path(it.o.id, s.line, sort === 'swale' ? W * 2 : W * 0.8, color, 8, { opacity: 0.95, ghost: 0.2 });
      else edge(it.o.id, s.ring!, sort === 'boundary' ? W * 1.3 : W * 0.75, color, 8, { opacity: 0.95, ghost: 0.2 });
    }
    const worth = (it: MapItem, s: Shape) => {
      const sort = sortOf(it.o);
      return (it.o.kind === 'house' ? 5000 : sort === 'storage' || sort === 'pond' ? 900 : sort === 'swale' ? 800 : sort === 'field' || sort === 'orchard' ? 600 : sort === 'bed' ? 300 : sort === 'animals' ? 200 : sort === 'access' ? -100 : 0) + Math.min(s.area, 150);
    };
    nameGroups(list.filter((it) => !onBoundary(it.o) && it.o.kind !== 'boundary'), () => '#fbf7ec', 40, Math.max(0, 12 - names.length), worth);
  }

  /* ---------- implementation and phasing ---------- */
  function phasing() {
    const list = items.filter((it) => !it.o.existing);
    const order = stages.filter((s) => list.some((it) => it.o.stage === s)) as Array<Exclude<StageId, 'today'>>;
    order.forEach((stage, n) => {
      const color = STAGE_COLORS[stage], mine = list.filter((it) => it.o.stage === stage);
      for (const it of mine) {
        const s = shapeOf(it), state = it.p >= 1 ? 2 : it.p > 0 ? 1 : 0;
        const opacity = [0.22, 0.85, 0.55][state];
        if (s.line) {
          const width = sortOf(it.o) === 'swale' ? 1.3 : W * 1.8;
          if (state === 1) ribbon(s.line, width + W * 1.6, '#ffffff', 2.1, { ghost: 0.4 });
          if (!outlined.has(it.o.id)) path(it.o.id, s.line, width, color, 2.3, state ? { opacity: state === 1 ? 1 : 0.9, ghost: 0.3, lift: 0.11 } : { opacity: 0.55, dash: 0.7, lift: 0.11 });
        } else {
          fill(s.ring!, color, opacity, 2);
          if (state === 1) ribbon(closedRing(s.ring!), W * 2.6, '#ffffff', 2.15, { ghost: 0.5 });
          edge(it.o.id, s.ring!, state === 1 ? W * 1.3 : W * 0.85, color, 2.3, state ? { ghost: state === 1 ? 0.6 : 0.25, lift: 0.11 } : { opacity: 0.6, dash: 0.6, lift: 0.11 });
        }
      }
      // one full name for the stage, then its number wherever else it works
      const at = mine.map((it) => shapeOf(it));
      const mx = at.reduce((s, q) => s + q.c[0], 0) / at.length, mz = at.reduce((s, q) => s + q.c[1], 0) / at.length;
      const main = at.reduce((a, q) => (Math.hypot(q.c[0] - mx, q.c[1] - mz) < Math.hypot(a.c[0] - mx, a.c[1] - mz) ? q : a));
      say(`${n + 1}. ${STAGE_NAMES[stage]}`, main.c[0], main.c[1], 100, color, 0.6, n);
      const used: Pt[] = [main.c];
      for (const q of at) if (used.length < 7 && used.every((u) => Math.hypot(u[0] - q.c[0], u[1] - q.c[1]) > E * 0.3)) { used.push(q.c); say(`${n + 1}`, q.c[0], q.c[1], 44, color, 0.3, used.length); }
      for (const it of mine) { named.add(it.o.id); hideBoxName(it); }
    });
  }

  /* ---------- water running ---------- */
  function irrigation() {
    const irrigate = !!view!.irrigate;
    // irrigation can be running with the water map off: the lines still have to be known
    if (irrigate && !view!.maps.includes('water')) {
      for (const it of items) {
        const sort = sortOf(it.o);
        if (it.o.type !== 'line' || (sort !== 'drip' && sort !== 'pipe') || !(it.o.existing || it.p >= 1)) continue;
        path(it.o.id, it.o.pts, W * 0.9, sort === 'drip' ? INK.drip : INK.pipe, 9, { ghost: 0.6, lift: 0.14 });
        const tanks = scene.objects.flatMap((o) => (o.type === 'point' && sortOf(o) === 'storage' ? [[o.x, o.z] as Pt] : []));
        const d = (p: Pt) => tanks.reduce((m, q) => Math.min(m, Math.hypot(p[0] - q[0], p[1] - q[1])), 1e9);
        const a = d(it.o.pts[0]), b = d(it.o.pts[it.o.pts.length - 1]);
        if (sort === 'drip' || Math.min(a, b) < 3) flows.push({ pts: b < a ? [...it.o.pts].reverse() : it.o.pts, len: lineLength(it.o.pts), y: 0.2, dripOnly: sort === 'drip' });
      }
    }
    if (irrigate) {
      const p: number[] = [], u: number[] = [], idx: number[] = [];
      for (const it of items) {
        if (it.o.type !== 'line' || sortOf(it.o) !== 'drip' || !(it.o.existing || it.p >= 1)) continue;
        for (const q of walk(it.o.pts, 0.75)) {
          const k = p.length / 3, N = 14, r = 0.6;
          p.push(q.x, H(q.x, q.z) + 0.08, q.z); u.push(0);
          for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, x = q.x + Math.cos(a) * r, z = q.z + Math.sin(a) * r; p.push(x, H(x, z) + 0.08, z); u.push(1); }
          for (let i = 0; i < N; i++) idx.push(k, k + 1 + (i + 1) % N, k + 1 + i);
        }
      }
      if (idx.length) {
        const g = new BufferGeometry();
        g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setAttribute('u', new Float32BufferAttribute(u, 1)); g.setIndex(idx);
        const m = new Mesh(g, wetMat); m.renderOrder = 4.5; m.frustumCulled = false; group.add(m);
        wetting = true;
      }
    } else grow.value = 0;
    if (reduced) grow.value = irrigate ? 1.2 : 0;
    const running = flows.filter((f) => !f.dripOnly || irrigate);
    if (reduced) {
      // no moving dots: arrows along the lines instead
      for (const f of running) for (let s = 1.6; s < f.len; s += 3.5) {
        const q = walk(f.pts, f.len / Math.max(1, Math.round(f.len / 0.2))).find((w) => w.s >= s);
        if (q) arrow([q.x - q.dx * 0.5, q.z - q.dz * 0.5], [q.x + q.dx * 0.5, q.z + q.dz * 0.5], W * 1.3, '#ffffff', 10, 1, 0.8);
      }
      return;
    }
    flows = running;
    dotCount = flows.map((f) => Math.max(1, Math.round(f.len / 1.6)));
    const n = dotCount.reduce((a, b) => a + b, 0);
    if (!n) return;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage));
    dots = new Points(g, dotMat); dots.renderOrder = 11; dots.frustumCulled = false; group.add(dots);
    moveDots();
  }
  function moveDots() {
    if (!dots) return;
    const pos = dots.geometry.getAttribute('position') as BufferAttribute;
    let k = 0;
    flows.forEach((f, i) => {
      for (let j = 0; j < dotCount[i]; j++) {
        let s = ((j / dotCount[i]) * f.len + clock * (f.dripOnly ? 0.6 : 1.3)) % f.len, seg = 1;
        while (seg < f.pts.length - 1) { const l = Math.hypot(f.pts[seg][0] - f.pts[seg - 1][0], f.pts[seg][1] - f.pts[seg - 1][1]); if (s <= l) break; s -= l; seg++; }
        const a = f.pts[seg - 1], b = f.pts[seg], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = clamp(s / l);
        const x = lerp(a[0], b[0], t), z = lerp(a[1], b[1], t);
        pos.setXYZ(k++, x, H(x, z) + f.y, z);
      }
    });
    pos.needsUpdate = true;
  }

  /* ---------- names ---------- */
  function letter() {
    names.sort((a, b) => b.priority - a.priority || a.order - b.order);
    names.slice(0, TOTAL_LABELS).forEach((n) => {
      const l = label(n.text, n.bg, n.fg);
      l.position.set(n.x, H(n.x, n.z) + n.up, n.z);
      // one that finds no free place is left off rather than laid over another
      l.userData.priority = n.priority - n.order * 0.01; l.userData.mayDrop = true;
      group.add(l);
    });
  }

  const draw: Record<SimMapId, () => void> = { base, sector, zones, water, earthworks, planting, structures, whole, phasing };
  function rebuild() {
    if (!view) return;
    const k = `${view.maps.join(',')}|${view.irrigate}|${sig}|${stages.join(',')}`;
    if (k === key) return;
    key = k;
    empty();
    const chosen = ORDER.filter((m) => view!.maps.includes(m));
    // with a map on, the maps do the naming
    if (chosen.length) for (const it of items) hideBoxName(it);
    for (const m of chosen) draw[m]();
    irrigation();
    letter();
  }

  return {
    group,
    setSite(list, signature, order) { items = list; sig = signature; stages = order; },
    setView(v) { view = v; rebuild(); },
    step(dt) {
      if (reduced) return false;
      let moving = false;
      if (dots) { clock += dt; moveDots(); moving = true; }
      if (wetting && grow.value < 1.2) { grow.value = Math.min(1.2, grow.value + dt / 4); moving = true; }
      return moving;
    },
    fit(maps) {
      if (!maps.includes('sector')) return [];
      const { list, arcs } = sectorPlan();
      // the whole wedge and a little over, so that neither it nor its name is cut by the edge
      const pts = [...arcs.flatMap((a) => a.pts), ...list.flatMap((w) => [-17, 0, 17].map((d) => out(w.from + d, w.r1 + 1.5)))];
      return pts.map(([x, z]) => new Vector3(x, H(x, z), z));
    },
    dispose() {
      empty();
      for (const m of mats.values()) m.dispose();
      mats.clear(); dotMat.dispose(); wetMat.dispose(); key = '';
    },
  };
}
