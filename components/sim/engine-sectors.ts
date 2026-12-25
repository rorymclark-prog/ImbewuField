// The sectors: sun path, wind, rain and water, fire. Plus screen-sized text labels.
import {
  BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, DataTexture, DoubleSide,
  DynamicDrawUsage, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, LineBasicMaterial, LineSegments,
  LinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial, RGBAFormat, ShaderMaterial, Shape, ShapeGeometry, SphereGeometry,
  Sprite, SpriteMaterial, SRGBColorSpace, TubeGeometry, UnsignedByteType, Vector3, type Object3D,
} from 'three';
import type { SimScene, SimView } from '../../lib/sim/types';
import type { Ground } from './engine-ground';
import { SWALE_DEPTH, swaleHalf } from './engine-ground';
import type { Built } from './engine-build';
import { bearing, clamp, freeGeometry, freeMaterial, inRing, lerp, noise2, rng, segDist, smooth, walk, type Pt } from './engine-util';

const RAD = Math.PI / 180;
/** True sun position for a latitude, day of year and solar hour. az is a compass bearing. */
export function sunPosition(latDeg: number, day: number, hour: number) {
  const dec = -23.44 * RAD * Math.cos((day + 10) / 365.25 * Math.PI * 2), lat = latDeg * RAD, H = (hour - 12) * 15 * RAD;
  const el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H) * Math.cos(dec), Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(H));
  return { el, az, dir: new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)) };
}

export function label(text: string, bg = '#fbf7ec', fg = '#1f2a1c'): Sprite {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  const font = "600 44px 'Public Sans', system-ui, sans-serif";
  g.font = font;
  c.width = Math.ceil(g.measureText(text).width) + 40; c.height = 68;
  g.font = font; g.fillStyle = bg; g.beginPath(); g.roundRect(1, 1, c.width - 2, c.height - 2, 16); g.fill();
  g.fillStyle = fg; g.textBaseline = 'middle'; g.fillText(text, 20, c.height / 2 + 2);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace;
  const s = new Sprite(new SpriteMaterial({ map: t, depthTest: false, depthWrite: false, sizeAttenuation: false, transparent: true, toneMapped: false, fog: false }));
  s.renderOrder = 20; s.userData.aspect = c.width / c.height;
  return s;
}

function dropChildren(g: Group) {
  freeGeometry(g, new Set());
  g.traverse((o) => { const m = (o as Mesh).material; if (m && !Array.isArray(m) && !o.userData.keep) freeMaterial(m); });
  g.clear();
}
function geo(p: number[], extra?: [string, number[], number], idx?: number[]) {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  if (extra) g.setAttribute(extra[0], new Float32BufferAttribute(extra[1], extra[2]));
  if (idx) g.setIndex(idx);
  return g;
}
/** A flat strip draped along points. u runs in metres, v across -1..1. */
function strip(pts: Pt[], width: (i: number) => number, y: (x: number, z: number, i: number) => number) {
  const p: number[] = [], uv: number[] = [], idx: number[] = [];
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / l * width(i) / 2, nz = (b[0] - a[0]) / l * width(i) / 2;
    if (i) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const [x, z] = pts[i];
    p.push(x - nx, y(x - nx, z - nz, i), z - nz, x + nx, y(x + nx, z + nz, i), z + nz); uv.push(s, -1, s, 1);
    if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  }
  const g = geo(p, ['uv', uv, 2], idx); g.computeVertexNormals(); return g;
}

/** A soft band draped on the ground between two distances from a middle, toward a compass bearing. */
export function wedgeMesh(ground: Ground, cx: number, cz: number, fromDeg: number, color: string, r0: number, r1: number, spread: number, strength = 0.55): Mesh {
  const p: number[] = [], a: number[] = [], idx: number[] = [], NA = 24, NR = 12;
  for (let j = 0; j <= NR; j++) for (let i = 0; i <= NA; i++) {
    const d = bearing(fromDeg + (i / NA - 0.5) * spread * 2), r = lerp(r0, r1, j / NR), x = cx + d[0] * r, z = cz + d[1] * r;
    p.push(x, ground.height(x, z) + 0.12, z); a.push(Math.sin(Math.PI * clamp(0.04 + 0.92 * i / NA)) * smooth(0, 0.6, j / NR));
    if (i < NA && j < NR) { const k = j * (NA + 1) + i; idx.push(k, k + NA + 1, k + 1, k + 1, k + NA + 1, k + NA + 2); }
  }
  const m = new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, uniforms: { c: { value: new Color(color) }, s: { value: strength } }, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    vertexShader: 'attribute float al;varying float a;void main(){a=al;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform vec3 c;uniform float s;varying float a;void main(){gl_FragColor=vec4(c,a*s);\n#include <colorspace_fragment>\n}' });
  const mesh = new Mesh(geo(p, ['al', a, 1], idx), m); mesh.renderOrder = 4;
  // its own material, freed with whatever group holds it
  mesh.userData.ownMaterial = true;
  return mesh;
}

export interface Sectors {
  group: Group;
  /** speed factor of the wind over the ground, for swaying leaves */
  shelter: DataTexture;
  setSite(built: Built[], signature: string): void;
  setView(v: SimView): void;
  /** With the sector map on, it draws the sun arcs, wedges and compass itself: leave ours out. */
  setOverlaid(on: boolean): void;
  step(dt: number): boolean;
  dispose(): void;
}

export function makeSectors(scene: SimScene, ground: Ground, reduced: boolean): Sectors {
  const E = ground.extent;
  // the sun path, wedges and compass are sized to the things on the site, not to the whole map frame
  const all = scene.objects.flatMap((o) => (o.type === 'area' ? o.ring : o.type === 'line' ? o.pts : [[o.x, o.z] as Pt]));
  const xs = all.map((p) => p[0]), zs = all.map((p) => p[1]);
  const cx = all.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0, cz = all.length ? (Math.min(...zs) + Math.max(...zs)) / 2 : 0;
  const Rc = clamp(all.length ? Math.hypot(Math.max(...xs) - cx, Math.max(...zs) - cz) : E * 0.7, 10, E);
  const R = Rc * 1.12;
  const group = new Group();
  const zones = new Group(), sunG = new Group(), windG = new Group(), rainG = new Group(), waterG = new Group(), fireG = new Group();
  group.add(zones, sunG, windG, rainG, waterG, fireG);
  const H = (x: number, z: number) => ground.height(x, z);
  let overlaid = false, built: Built[] = [], sig = '', view: SimView | null = null, clock = 0, t = 0, mode = '', key = '';
  const time = { value: 0 };

  const SN = 96;
  const shelterData = new Uint8Array(SN * SN * 4).fill(255);
  const shelter = new DataTexture(shelterData, SN, SN, RGBAFormat, UnsignedByteType);
  shelter.magFilter = shelter.minFilter = LinearFilter; shelter.needsUpdate = true;
  let windDir: Pt = [0, 1];

  /* ---------- a soft band on the ground showing where something comes from ---------- */
  function wedge(fromDeg: number, color: string, text: string, spread = 28) {
    const r0 = Rc * 0.8, r1 = Rc * 1.45;
    const d = bearing(fromDeg), l = label(text);
    l.position.set(cx + d[0] * r1 * 0.86, H(cx + d[0] * r1 * 0.86, cz + d[1] * r1 * 0.86) + 1.2, cz + d[1] * r1 * 0.86);
    zones.add(wedgeMesh(ground, cx, cz, fromDeg, color, r0, r1, spread), l);
  }
  function compass() {
    const l = label('N', '#1f2a1c', '#fbf7ec'), d = bearing(0), r = Rc * 1.05;
    l.position.set(cx + d[0] * r, H(cx + d[0] * r, cz + d[1] * r) + 0.6, cz + d[1] * r); zones.add(l);
  }

  /* ---------- sun ---------- */
  let ball: Mesh | null = null;
  function buildSun(day: number) {
    dropChildren(sunG);
    const arc = (d: number, color: string, rad: number, text: string, when: number) => {
      const pts: Vector3[] = [];
      for (let h = 4; h <= 20; h += 0.2) { const s = sunPosition(scene.latDeg, d, h); if (s.el > -0.015) pts.push(s.dir.clone().multiplyScalar(R)); }
      if (pts.length < 2) return;
      const mat = new MeshBasicMaterial({ color, toneMapped: false, fog: false });
      sunG.position.set(cx, ground.base(cx, cz), cz);
      sunG.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 90, rad, 6), mat));
      for (let h = 6; h <= 18; h++) { const s = sunPosition(scene.latDeg, d, h); if (s.el < 0) continue; const b = new Mesh(new SphereGeometry(rad * 2.4, 10, 8), mat.clone()); b.position.copy(s.dir).multiplyScalar(R); sunG.add(b); }
      const s = sunPosition(scene.latDeg, d, when), l = label(text, color, '#1f2a1c'); l.position.copy(s.dir).multiplyScalar(R * 1.02); sunG.add(l);
    };
    const k = Rc * 0.004;
    arc(172, '#a9d2ff', k, '21 June', 10.2);
    arc(355, '#ffd98a', k, '21 December', 14.6);
    if (Math.abs(day - 172) > 6 && Math.abs(day - 355) > 6) {
      const date = new Date(Date.UTC(2027, 0, day));
      arc(day, '#ff9d2e', k * 1.5, `${date.getUTCDate()} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][date.getUTCMonth()]}`, 12);
    }
    ball = new Mesh(new SphereGeometry(Rc * 0.05, 24, 16), new MeshBasicMaterial({ color: new Color(4, 2.6, 0.8), fog: false }));
    sunG.add(ball);
  }

  /* ---------- wind ---------- */
  const NW = reduced ? 90 : 150, NK = 36;
  interface P { x: number; z: number; h: number; age: number; life: number; tr: number[] }
  let parts: P[] = [], windMesh: Mesh | null = null;
  const wr = rng(5);
  function windAt(x: number, z: number) {
    const i = Math.floor((x / (2 * E) + 0.5) * SN), j = Math.floor((z / (2 * E) + 0.5) * SN);
    return i < 0 || j < 0 || i >= SN || j >= SN ? 1 : shelterData[(j * SN + i) * 4] / 255;
  }
  function field() {
    const d = windDir;
    for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) {
      const x = ((i + 0.5) / SN - 0.5) * 2 * E, z = ((j + 0.5) / SN - 0.5) * 2 * E;
      let slow = 0;
      for (const b of built) {
        const o = b.shelter; if (!o || o.h < 0.8) continue;
        const rx = x - o.x, rz = z - o.z, s = -(rx * d[0] + rz * d[1]), l = Math.abs(-rx * d[1] + rz * d[0]);
        const wide = o.r + Math.max(0, s) * 0.1;
        if (s < -o.r || l > wide * 1.4) continue;
        slow = Math.max(slow, (1 - o.porous) * clamp(o.h / 2.5) * Math.exp(-Math.max(0, s) / (4.5 * o.h + 1)) * smooth(wide * 1.4, wide * 0.6, l));
      }
      const k = (j * SN + i) * 4; shelterData[k] = shelterData[k + 1] = shelterData[k + 2] = Math.round(255 * (1 - 0.86 * slow));
    }
    shelter.needsUpdate = true;
  }
  function spawn(p: P, anywhere: boolean) {
    const d = windDir, lat = (wr() - 0.5) * 2.4 * E, along = anywhere ? (wr() - 0.5) * 2.4 * E : -E * (1.05 + wr() * 0.25);
    p.x = d[0] * along - d[1] * lat; p.z = d[1] * along + d[0] * lat; p.h = 0.4 + wr() ** 1.6 * 3.4; p.age = 0; p.life = 3 + wr() * 4; p.tr = [];
  }
  function move(p: P, dt: number) {
    const f = windAt(p.x, p.z), sp = E * 0.24 * (p.h > 3 ? 1 : 0.15 + 0.85 * f), sw = Math.sin(clock * 1.7 + p.x * 0.35 + p.z * 0.29) * 0.16 * (1.2 - f * 0.7);
    p.x += (windDir[0] - windDir[1] * sw) * sp * dt; p.z += (windDir[1] + windDir[0] * sw) * sp * dt; p.age += dt;
    p.tr.unshift(p.x, H(p.x, p.z) + p.h, p.z, f); if (p.tr.length > NK * 4) p.tr.length = NK * 4;
    if (p.age > p.life || Math.max(Math.abs(p.x), Math.abs(p.z)) > E * 1.5) spawn(p, false);
  }
  function drawWind() {
    if (!windMesh) return;
    const pos = windMesh.geometry.getAttribute('position') as BufferAttribute, al = windMesh.geometry.getAttribute('al') as BufferAttribute;
    parts.forEach((p, i) => {
      const n = p.tr.length / 4, fade = smooth(0, 0.5, p.age) * smooth(p.life, p.life - 0.8, p.age);
      for (let k = 0; k < NK; k++) {
        const q = Math.min(k, n - 1) * 4, prev = Math.max(0, Math.min(k, n - 1) - 1) * 4, next = Math.min(n - 1, k + 1) * 4;
        const x = p.tr[q] ?? p.x, y = p.tr[q + 1] ?? 0, z = p.tr[q + 2] ?? p.z, f = p.tr[q + 3] ?? 1;
        const dx = (p.tr[prev] ?? x) - (p.tr[next] ?? x), dz = (p.tr[prev + 2] ?? z) - (p.tr[next + 2] ?? z), l = Math.hypot(dx, dz) || 1;
        const w = Rc * 0.0125 * (1 - k / NK) * (k < 1 ? 0.6 : 1) * (0.3 + 0.7 * f), o = (i * NK + k) * 2;
        pos.setXYZ(o, x - dz / l * w, y, z + dx / l * w); pos.setXYZ(o + 1, x + dz / l * w, y, z - dx / l * w);
        const a = n > 2 && k < n ? fade * Math.pow(1 - k / NK, 0.7) * (0.55 + 0.45 * f) : 0; al.setXY(o, a, f); al.setXY(o + 1, a, f);
      }
    });
    pos.needsUpdate = al.needsUpdate = true;
  }
  // built once and kept: only the streaks are thrown afresh
  function buildWind() {
    if (windMesh) { restart(); return; }
    const p = new Float32Array(NW * NK * 2 * 3), a = new Float32Array(NW * NK * 2 * 2), idx: number[] = [];
    for (let i = 0; i < NW; i++) for (let k = 0; k < NK - 1; k++) { const o = (i * NK + k) * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(p, 3).setUsage(DynamicDrawUsage)); g.setAttribute('al', new BufferAttribute(a, 2).setUsage(DynamicDrawUsage)); g.setIndex(idx);
    const side = new Float32Array(NW * NK * 2);
    for (let i = 0; i < side.length; i++) side[i] = i % 2 ? 1 : -1;
    g.setAttribute('side', new BufferAttribute(side, 1));
    windMesh = new Mesh(g, new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide,
      vertexShader: 'attribute vec2 al;attribute float side;varying vec2 a;varying float s;void main(){a=al;s=side;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'varying vec2 a;varying float s;void main(){float core=1.-smoothstep(.25,.75,abs(s));vec3 c=mix(vec3(.05,.17,.34),vec3(.93,.97,1.),core);gl_FragColor=vec4(c,a.x*mix(.55,1.,core)*(1.-smoothstep(.85,1.,abs(s))));\n#include <colorspace_fragment>\n}' }));
    windMesh.frustumCulled = false; windMesh.renderOrder = 8; windG.add(windMesh);
    restart();
  }
  function restart() {
    parts = Array.from({ length: NW }, () => { const q: P = { x: 0, z: 0, h: 1, age: 0, life: 5, tr: [] }; spawn(q, true); return q; });
    for (let s = 0; s < 36; s++) for (const q of parts) move(q, 0.033);
    drawWind();
  }

  /* ---------- rain and water ---------- */
  const waterMat = new MeshStandardMaterial({ color: '#1565c8', emissive: '#0a3f86', emissiveIntensity: 0.55, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.93, side: DoubleSide });
  const head = { value: 0 }, spillHead = { value: 0 }, reach = { value: 0 };
  const flowMat = (speed: number, alpha: number, front: { value: number } = head) => new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: { time, front, a: { value: alpha }, sp: { value: speed } },
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform float time,front,a,sp;varying vec2 u;void main(){float d=fract(u.x*.45-time*sp);float k=smoothstep(.0,.65,d)*smoothstep(1.,.85,d);float e=1.-smoothstep(.55,1.,abs(u.y));float f=smoothstep(front,front-1.,u.x);gl_FragColor=vec4(mix(vec3(.006,.11,.55),vec3(.05,.36,.85),k),a*e*f*(.65+.35*k));\n#include <colorspace_fragment>\n}' });
  const soakMat = new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { reach },
    vertexShader: 'varying vec2 u;varying vec3 w;void main(){u=uv;w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform float reach;varying vec2 u;varying vec3 w;float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}void main(){float v=u.y+(n(w.xz*2.2)-.5)*.3;float a=(1.-smoothstep(reach-.3,reach+.05,v))*smoothstep(0.,.12,u.y)*smoothstep(0.,.8,u.x)*step(.02,reach);gl_FragColor=vec4(.004,.035,.13,a*.55*(1.-.35*u.y));\n#include <colorspace_fragment>\n}' });
  interface Level { mesh: Mesh; lo: number; hi: number }
  let levels: Level[] = [], gauges: Mesh[] = [], overflows: Mesh[] = [];
  const dh = ground.downhill, across: Pt = [-dh[1], dh[0]];
  interface Block { ring: Pt[]; cx: number; cz: number }
  let blocks: Block[] = [];
  const blocked = (x: number, z: number) => blocks.find((b) => {
    if (inRing(b.ring, x, z)) return true;
    for (let i = 0, j = b.ring.length - 1; i < b.ring.length; j = i++) if (segDist(x, z, b.ring[j], b.ring[i]) < 0.3) return true;
    return false;
  });
  const stopsWater = (x: number, z: number) => built.some((b) => {
    const w = b.water; if (!w) return false;
    if (w.kind === 'basin') return Math.hypot(x - w.x, z - w.z) < w.r * 0.8;
    if (w.kind === 'pond') return inRing(w.ring, x, z);
    return false;
  });
  /** The way one trickle runs: downhill, round anything built, and square into a swale, where it stops. */
  function trace(x: number, z: number, steps: number): Pt[] {
    const pts: Pt[] = [];
    let side = 0;
    for (let i = 0; i < steps; i++) {
      pts.push([x, z]);
      if (stopsWater(x, z) || Math.max(Math.abs(x), Math.abs(z)) > E) break;
      let dx = dh[0] + (noise2(x * 0.9, z * 0.9) - 0.5) * 0.35, dz = dh[1] + (noise2(z * 0.9 + 5, x * 0.9) - 0.5) * 0.35, step = 0.3, arrived = false, near = 1e9;
      for (const b of built) {
        const w = b.water; if (w?.kind !== 'swale') continue;
        const hw = swaleHalf(w.widthM);
        for (let k = 1; k < w.pts.length; k++) {
          const a = w.pts[k - 1], c = w.pts[k], ux = c[0] - a[0], uz = c[1] - a[1], L2 = ux * ux + uz * uz;
          if (L2 < 1e-6) continue;
          const u = ((x - a[0]) * ux + (z - a[1]) * uz) / L2; if (u < 0 || u > 1) continue;
          const nx = a[0] + ux * u - x, nz = a[1] + uz * u - z, d = Math.hypot(nx, nz);
          if (d > hw + 1.6 || d >= near || nx * dh[0] + nz * dh[1] < 0) continue;
          near = d; dx = nx / (d || 1); dz = nz / (d || 1); step = Math.min(0.3, Math.max(0.05, d - hw * 0.45)); arrived = d < hw * 0.6;
        }
      }
      if (arrived) break;
      let l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const ob = blocked(x + dx * step, z + dz * step);
      if (ob) {
        side ||= Math.sign((x - ob.cx) * across[0] + (z - ob.cz) * across[1]) || 1;
        dx = across[0] * side; dz = across[1] * side;
        if (blocked(x + dx * step, z + dz * step)) { dx -= dh[0] * 0.7; dz -= dh[1] * 0.7; l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; }
      } else side = 0;
      x += dx * step; z += dz * step;
    }
    return pts;
  }
  /** A band of damp soil spreading from p(i, v), v from 0 to 1. */
  function soak(n: number, at: (i: number, v: number) => Pt, along: (i: number) => number) {
    const NV = 8, p: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i < n; i++) for (let j = 0; j <= NV; j++) {
      const [x, z] = at(i, j / NV); p.push(x, H(x, z) + 0.035, z); uv.push(along(i), j / NV);
      if (i < n - 1 && j < NV) { const k = i * (NV + 1) + j; idx.push(k, k + NV + 1, k + 1, k + 1, k + NV + 1, k + NV + 2); }
    }
    const m = new Mesh(geo(p, ['uv', uv, 2], idx), soakMat); m.userData.keep = true; m.userData.rainOnly = true; m.renderOrder = 3; waterG.add(m);
  }
  function buildWater() {
    dropChildren(waterG); levels = []; gauges = []; overflows = [];
    blocks = built.flatMap((b) => {
      const ring = b.block ?? (b.roof || (b.water?.kind === 'tank') ? b.outline : null);
      return ring && ring.length > 2 ? [{ ring, cx: ring.reduce((s, q) => s + q[0], 0) / ring.length, cz: ring.reduce((s, q) => s + q[1], 0) / ring.length }] : [];
    });
    const spill = (lead: Pt[], x: number, z: number) => {
      const pts = [...lead, ...trace(x, z, 34)];
      if (pts.length < 3) return;
      const m = new Mesh(strip(pts, (i) => 0.34 * (1 - 0.6 * i / pts.length), (a, b) => H(a, b) + 0.06), flowMat(0.9, 1, spillHead)); m.visible = false; m.renderOrder = 6; waterG.add(m); overflows.push(m);
    };
    let low: { y: number; lead: Pt[] } | null = null;
    for (const b of built) {
      const w = b.water; if (!w) continue;
      if (w.kind === 'swale') {
        const run = walk(w.pts, 0.3), hw = swaleHalf(w.widthM), pts = run.slice(1, -1).map((q) => [q.x, q.z] as Pt);
        if (pts.length < 2) continue;
        const floor = pts.map(([x, z]) => H(x, z));
        const m = new Mesh(strip(pts, () => hw * 1.7, (_x, _z, i) => floor[i]), waterMat); m.userData.keep = true; m.receiveShadow = true;
        levels.push({ mesh: m, lo: 0, hi: SWALE_DEPTH * 0.62 }); waterG.add(m);
        const down = run.map((q) => { let nx = -q.dz, nz = q.dx; if (nx * dh[0] + nz * dh[1] < 0) { nx = -nx; nz = -nz; } return [q.x, q.z, nx, nz] as const; });
        soak(down.length, (i, v) => { const [x, z, nx, nz] = down[i], d = hw * 0.8 + v * 3.6; return [x + nx * d, z + nz * d]; }, (i) => Math.min(i, down.length - 1 - i) * 0.3);
        const a = down[1], z = down[down.length - 2], e = H(a[0], a[1]) < H(z[0], z[1]) ? a : z;
        const y = H(e[0], e[1]);
        if (!low || y < low.y) low = { y, lead: [0, 0.5, 1, 1.5].map((f) => [e[0] + e[2] * hw * f, e[1] + e[3] * hw * f] as Pt) };
      } else if (w.kind === 'basin') {
        const p: number[] = [], idx: number[] = [], N = 30;
        for (let i = 0; i <= N; i++) { const a = i / N * 6.283; for (const rr of [w.r * 0.42, w.r * 0.63, w.r * 0.86]) { const x = w.x + Math.cos(a) * rr, z = w.z + Math.sin(a) * rr; p.push(x, H(x, z), z); } if (i < N) { const k = i * 3; for (const j of [0, 1]) idx.push(k + j, k + j + 3, k + j + 1, k + j + 1, k + j + 3, k + j + 4); } }
        const g = geo(p, undefined, idx); g.computeVertexNormals();
        const m = new Mesh(g, waterMat); m.userData.keep = true; levels.push({ mesh: m, lo: 0.005, hi: 0.055 }); waterG.add(m);
        soak(N + 1, (i, v) => { const a = i / N * 6.283, rr = w.r * 0.9 + v * w.r * 1.1; return [w.x + Math.cos(a) * rr, w.z + Math.sin(a) * rr]; }, () => 1);
      } else if (w.kind === 'pond') {
        const s = new Shape(w.ring.map(([x, z]) => ({ x, y: -z }) as never));
        const g = new ShapeGeometry(s); g.rotateX(-Math.PI / 2);
        const m = new Mesh(g, waterMat); m.userData.keep = true; m.userData.pond = true; levels.push({ mesh: m, lo: w.level - 0.3, hi: w.level }); waterG.add(m);
      } else {
        // the level inside the tank, shown as a blue band up its side
        const g = new CylinderGeometry(1, 1, 1, 28, 1, true); g.translate(0, 0.5, 0);
        const gauge = new Mesh(g, new MeshBasicMaterial({ color: '#1c86ee', toneMapped: false, transparent: true, opacity: 0.78, depthWrite: false, side: DoubleSide }));
        gauge.position.set(w.x, w.y, w.z); gauge.scale.set(w.r * 1.07, 0.01, w.r * 1.07); gauge.userData.h = w.h * 0.9; gauge.renderOrder = 7; waterG.add(gauge); gauges.push(gauge);
        let roof: Built['roof'], best = 5;
        for (const q of built) if (q.roof) { const d = Math.hypot(q.roof.x - w.x, q.roof.z - w.z) - q.radius; if (d < best) { best = d; roof = q.roof; } }
        if (roof) {
          const own = built.find((q) => q.roof === roof)!;
          let e: Pt = [roof.x, roof.z], bd = 1e9;
          for (let i = 0; i < own.outline.length; i++) { const a = own.outline[i], c = own.outline[(i + 1) % own.outline.length]; for (let s = 0; s <= 1; s += 0.05) { const x = lerp(a[0], c[0], s), z = lerp(a[1], c[1], s), d = Math.hypot(x - w.x, z - w.z); if (d < bd) { bd = d; e = [x, z]; } } }
          const curve = new CatmullRomCurve3([new Vector3(e[0], roof.y, e[1]), new Vector3(lerp(e[0], w.x, 0.5), lerp(roof.y, w.y + w.h + 0.2, 0.55), lerp(e[1], w.z, 0.5)), new Vector3(w.x, w.y + w.h + 0.12, w.z)]);
          const pipe = new Mesh(new TubeGeometry(curve, 24, 0.045, 6), new MeshStandardMaterial({ color: '#dad7cd', roughness: 0.6 }));
          const flow = new Mesh(new TubeGeometry(curve, 24, 0.062, 6), flowMat(1.2, 0.95)); flow.userData.rainOnly = true;
          const uv = flow.geometry.getAttribute('uv') as BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * curve.getLength(), 0);
          waterG.add(pipe, flow);
        }
      }
    }
    // one overflow only, at the lowest end of the lowest swale
    if (low) { const l = low.lead[low.lead.length - 1]; spill(low.lead.slice(0, -1), l[0], l[1]); }
  }
  function buildRain() {
    dropChildren(rainG);
    const r = rng(11), n = reduced ? 500 : 1500, p: number[] = [], s: number[] = [];
    for (let i = 0; i < n; i++) { const x = (r() - 0.5) * E * 2.4, z = (r() - 0.5) * E * 2.4, o = r(); for (const tip of [0, 1]) { p.push(x, 0, z); s.push(o, tip); } }
    const drops = new LineSegments(geo(p, ['s', s, 2]), new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { time, h: { value: E * 0.9 } },
      vertexShader: 'attribute vec2 s;uniform float time,h;varying float a;void main(){vec3 p=position;float y=fract(s.x-time*.55)*h;p.y=y+s.y*.4-1.;p.x+=s.y*.04;a=(1.-s.y*.7)*smoothstep(0.,.1,y/h);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
      fragmentShader: 'varying float a;void main(){gl_FragColor=vec4(.55,.68,.85,a*.3);}' }));
    drops.frustumCulled = false; rainG.add(drops);
    const step = clamp(Rc / 7, 2.4, 5);
    for (let a = -Rc * 1.15; a < Rc * 1.15; a += step) for (let b = -Rc * 1.15; b < Rc * 1.15; b += step) {
      const x = cx + a + (r() - 0.5) * step * 0.7, z = cz + b + (r() - 0.5) * step * 0.7;
      // water starts on the plot or above it, not out below the last swale
      if ((x - cx) * dh[0] + (z - cz) * dh[1] > Rc * 0.55 || blocked(x, z) || stopsWater(x, z)) continue;
      const pts = trace(x, z, 40);
      if (pts.length < 5) continue;
      const m = new Mesh(strip(pts, (i) => 0.11 * smooth(0, 7, i) + 0.015, (px, pz) => H(px, pz) + 0.05), flowMat(0.45, 0.92)); m.renderOrder = 5; rainG.add(m);
    }
  }

  /* ---------- fire ---------- */
  const FN = 150;
  let arrive = new Float32Array(FN * FN), fireEnd = 1, flames: Mesh | null = null, smoke: Sprite[] = [], cells: number[] = [];
  const cellXZ = (k: number): Pt => [((k % FN + 0.5) / FN - 0.5) * 2 * E, ((Math.floor(k / FN) + 0.5) / FN - 0.5) * 2 * E];
  function fireMap(fromDeg: number) {
    const fuel = new Uint8Array(FN * FN).fill(1);
    for (let k = 0; k < FN * FN; k++) {
      const [x, z] = cellXZ(k);
      for (const b of built) {
        const n = b.noFuel; if (!n) continue;
        let hit = false;
        if (n.ring) hit = inRing(n.ring, x, z);
        else if (n.line) { for (let i = 1; i < n.line.length && !hit; i++) hit = segDist(x, z, n.line[i - 1], n.line[i]) < (n.half ?? 0.5) + 0.2; }
        else if (n.r !== undefined) hit = Math.hypot(x - n.x!, z - n.z!) < n.r;
        if (hit) { fuel[k] = 0; break; }
      }
      if (fuel[k] && built.some((b) => b.water && ((b.water.kind === 'basin' && Math.hypot(x - b.water.x, z - b.water.z) < b.water.r * 1.6)))) fuel[k] = 0;
    }
    // shortest travel time from the edge the fire comes from
    arrive = new Float32Array(FN * FN).fill(1e9);
    const from = bearing(fromDeg), wind: Pt = [-from[0], -from[1]], heap: Array<[number, number]> = [];
    const push = (k: number, v: number) => { heap.push([v, k]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= v) break; heap[i] = heap[p]; i = p; } heap[i] = [v, k]; };
    const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c; } heap[i] = last; } return top; };
    for (let k = 0; k < FN * FN; k++) { const [x, z] = cellXZ(k), along = x * from[0] + z * from[1], lat = Math.abs(-x * from[1] + z * from[0]); if (fuel[k] && along > E * 0.93 && along < E * 1.04 && lat < E * 0.75) { arrive[k] = noise2(x, z) * 1.5; push(k, arrive[k]); } }
    const cell = 2 * E / FN;
    while (heap.length) {
      const [v, k] = pop(); if (v > arrive[k]) continue;
      const i = k % FN, j = Math.floor(k / FN);
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        const a = i + di, b = j + dj; if ((!di && !dj) || a < 0 || b < 0 || a >= FN || b >= FN) continue;
        const n = b * FN + a; if (!fuel[n]) continue;
        const l = Math.hypot(di, dj), along = (di * wind[0] + dj * wind[1]) / l, [x, z] = cellXZ(n);
        const speed = (0.45 + 2.4 * Math.max(0, along) ** 2) * (0.35 + 1.5 * noise2(x * 0.6, z * 0.6));
        const nv = v + l * cell / speed; if (nv < arrive[n]) { arrive[n] = nv; push(n, nv); }
      }
    }
    fireEnd = 0; cells = [];
    for (let k = 0; k < FN * FN; k++) if (arrive[k] < 1e8) { fireEnd = Math.max(fireEnd, arrive[k]); cells.push(k); }
    cells.sort((a, b) => arrive[a] - arrive[b]);
  }
  const NF = reduced ? 500 : 1100;
  let smokeTex: CanvasTexture | null = null;
  function buildFire() {
    dropChildren(fireG); smoke = [];
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('o', new InstancedBufferAttribute(new Float32Array(NF * 4), 4).setUsage(DynamicDrawUsage)); g.instanceCount = 0;
    flames = new Mesh(g, new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { time },
      vertexShader: 'attribute vec4 o;uniform float time;varying vec2 u;varying float s;void main(){u=vec2(position.x+.5,position.y);s=o.x*3.1+o.z*1.7;vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);float h=o.w*(.75+.35*sin(time*11.+s*5.));vec3 p=o.xyz+r*position.x*o.w*.62+vec3(0,position.y*h,0)+r*sin(time*7.+s+position.y*3.)*.1*position.y;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}',
      fragmentShader: 'uniform float time;varying vec2 u;varying float s;void main(){float x=(u.x-.5)*2.;float w=(1.-u.y)*(.75+.25*sin(u.y*9.-time*13.+s));float a=smoothstep(w,w*.3,abs(x))*smoothstep(0.,.12,u.y);vec3 c=mix(vec3(1.,.83,.3),vec3(1.,.38,.02),smoothstep(.05,.45,u.y));c=mix(c,vec3(.6,.07,.0),smoothstep(.45,.95,u.y));gl_FragColor=vec4(c,a*.92);\n#include <colorspace_fragment>\n}' }));
    flames.frustumCulled = false; flames.renderOrder = 9; fireG.add(flames);
    if (!smokeTex) {
      const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!, gr = x.createRadialGradient(32, 32, 2, 32, 32, 31);
      gr.addColorStop(0, 'rgba(255,255,255,.75)'); gr.addColorStop(0.55, 'rgba(255,255,255,.3)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); smokeTex = new CanvasTexture(c);
    }
    for (let i = 0; i < 46; i++) { const s = new Sprite(new SpriteMaterial({ map: smokeTex, color: '#8f8a84', transparent: true, depthWrite: false, opacity: 0 })); s.userData.o = i / 46; s.userData.keepMap = true; s.renderOrder = 10; smoke.push(s); fireG.add(s); }
  }
  function drawFire(tf: number) {
    const burn = ground.burn.image.data as Uint8Array, BN = ground.burn.image.width;
    for (let j = 0; j < BN; j++) for (let i = 0; i < BN; i++) { const k = Math.floor((j + 0.5) / BN * FN) * FN + Math.floor((i + 0.5) / BN * FN); burn[j * BN + i] = Math.round(255 * clamp((tf - arrive[k]) / 1.2)); }
    ground.burn.needsUpdate = true;
    if (!flames) return;
    const o = flames.geometry.getAttribute('o') as BufferAttribute, live: number[] = [];
    const life = fireEnd * 0.05;
    for (const k of cells) { if (arrive[k] > tf) break; if (tf - arrive[k] < life) live.push(k); }
    const step = Math.max(1, live.length / NF);
    let n = 0;
    for (let i = 0; i < live.length && n < NF; i += step) {
      const k = live[Math.floor(i)], [x, z] = cellXZ(k), a = (tf - arrive[k]) / life;
      o.setXYZW(n++, x + (noise2(k, 1) - 0.5) * 0.5, H(x, z) - 0.03, z + (noise2(1, k) - 0.5) * 0.5, (0.6 + noise2(x * 2, z * 2) * 1.4) * Math.sin(Math.PI * clamp(a * 0.85 + 0.1)));
    }
    (flames.geometry as InstancedBufferGeometry).instanceCount = n; o.needsUpdate = true;
    const from = bearing(view?.mode === 'fire' && scene.fire ? scene.fire.fromDeg : 0);
    smoke.forEach((s) => {
      const u = (clock * 0.16 + s.userData.o) % 1, k = live.length ? live[Math.floor(((s.userData.o * 13.7) % 1) * live.length)] : -1;
      const m = s.material as SpriteMaterial; if (k < 0) { m.opacity = 0; return; }
      const [x, z] = cellXZ(k);
      s.position.set(x - from[0] * u * 6, H(x, z) + 0.6 + u * 5, z - from[1] * u * 6); s.scale.setScalar(0.8 + u * 3.6); m.opacity = 0.24 * Math.sin(Math.PI * u);
    });
  }
  const clearFire = () => { (ground.burn.image.data as Uint8Array).fill(0); ground.burn.needsUpdate = true; };

  /* ---------- switching ---------- */
  function refresh() {
    if (!view) return;
    const wind = scene.winds.find((w) => w.id === view!.windId) ?? scene.winds[0];
    const fromDeg = view.mode === 'fire' && scene.fire ? scene.fire.fromDeg : wind?.fromDeg;
    if (fromDeg !== undefined) { const d = bearing(fromDeg); windDir = [-d[0], -d[1]]; }
    const k = `${view.mode}|${view.mode === 'sun' ? view.dayOfYear : ''}|${wind?.id ?? ''}|${sig}`;
    if (k === key) return;
    const wasMode = mode; mode = view.mode; key = k;
    if (wasMode !== mode) t = 0;
    dropChildren(zones); compass();
    field();
    buildWater();
    if (mode !== 'sun') { dropChildren(sunG); ball = null; } else buildSun(view.dayOfYear);
    windG.visible = mode === 'wind' && !!wind;
    if (windG.visible) buildWind();
    if (mode !== 'rain') dropChildren(rainG); else buildRain();
    if (mode !== 'fire' || !scene.fire) { dropChildren(fireG); flames = null; smoke = []; clearFire(); } else { fireMap(scene.fire.fromDeg); buildFire(); }
    if (mode === 'sun') { const n = scene.latDeg < 0 ? 0 : 180; wedge(n, '#f2b23a', scene.latDeg < 0 ? 'Midday sun is in the north' : 'Midday sun is in the south', 34); }
    if (mode === 'wind') { if (wind) wedge(wind.fromDeg, '#6db2e6', wind.name); else { const l = label('No wind recorded'); l.position.set(0, 6, 0); zones.add(l); } }
    if (mode === 'rain') wedge((scene.aspectDeg + 180) % 360, '#3f8fd0', `Water runs downhill, ${scene.slopePct.toFixed(1)}% slope`);
    if (mode === 'fire') { if (scene.fire) wedge(scene.fire.fromDeg, '#e2622c', 'Fire direction'); else { const l = label('No fire direction recorded'); l.position.set(0, 6, 0); zones.add(l); } }
    apply();
  }
  function apply() {
    zones.visible = !overlaid;
    for (const c of sunG.children) { c.visible = c === ball ? c.visible : !overlaid; c.userData.off = overlaid; }
    for (const c of zones.children) c.userData.off = overlaid;
    const raining = mode === 'rain';
    const fill = raining ? (reduced ? 0.85 : smooth(2.5, 15, t)) : 0;
    head.value = reduced ? 1e3 : t * 3.2;
    spillHead.value = reduced ? 1e3 : (t - 15) * 2.4;
    reach.value = raining ? (reduced ? 0.8 : 1.05 * smooth(5, 22, t)) : 0;
    for (const l of levels) {
      if (l.mesh.userData.pond) { const wet = scene.monthlyRainMm[Math.floor(((view?.dayOfYear ?? 1) - 1) / 30.44) % 12] / Math.max(1, ...scene.monthlyRainMm); l.mesh.position.y = lerp(l.lo, l.hi, raining ? Math.max(fill, wet) : 0.4 + 0.6 * wet); l.mesh.visible = true; }
      else { l.mesh.position.y = lerp(l.lo, l.hi, fill); l.mesh.visible = fill > 0.05; }
    }
    for (const g of gauges) { g.scale.y = g.userData.h * (0.12 + 0.88 * fill); g.visible = raining; }
    waterG.traverse((o: Object3D) => { if (o.userData.rainOnly) o.visible = raining; });
    const full = raining && (reduced || t > 15);
    for (const o of overflows) o.visible = full;
    if (mode === 'fire' && scene.fire) drawFire(reduced ? fireEnd * 0.55 : ((t % 24) / 18) * fireEnd);
  }

  return {
    group, shelter,
    setSite(b, s) { built = b; sig = s; refresh(); },
    setOverlaid(v) { if (v !== overlaid) { overlaid = v; if (view) apply(); } },
    setView(v) {
      view = v; refresh(); apply();
      if (ball) { const s = sunPosition(scene.latDeg, v.dayOfYear, v.hour); ball.position.copy(s.dir).multiplyScalar(R); ball.visible = s.el > -0.02; }
    },
    step(dt) {
      if (reduced) return false;
      clock += dt; time.value = clock; t += dt;
      if (mode === 'wind' && windMesh) { for (const p of parts) move(p, dt); drawWind(); }
      apply();
      return mode === 'wind' || mode === 'rain' || (mode === 'fire' && !!scene.fire);
    },
    dispose() {
      clearFire();
      for (const g of [zones, sunG, windG, rainG, waterG, fireG]) dropChildren(g);
      waterMat.dispose(); soakMat.dispose(); shelter.dispose(); smokeTex?.dispose();
    },
  };
}
