// Terrain: a sloped plane with gentle texture, the earth that the design moves, and the ground colours.
import {
  BufferAttribute, BufferGeometry, CanvasTexture, DataTexture, LinearFilter, Mesh, MeshStandardMaterial,
  RedFormat, SRGBColorSpace, UnsignedByteType,
} from 'three';
import type { SimScene } from '../../lib/sim/types';
import { bearing, clamp, inRing, lerp, noise2, segDist, smooth, type Pt } from './engine-util';

/** One piece of moved earth. `p` is how much of it has been done, 0..1. */
export type Carve =
  | { kind: 'swale'; pts: Pt[]; widthM: number; p: number }
  | { kind: 'berm'; pts: Pt[]; widthM: number; p: number }
  | { kind: 'pond'; ring: Pt[]; depth: number; p: number }
  | { kind: 'basin'; x: number; z: number; r: number; mound: number; p: number };

export const SWALE_DEPTH = 0.4, BASIN_DEPTH = 0.16;
export const swaleHalf = (w: number) => clamp(w / 2, 0.5, 0.9);

export interface Ground {
  mesh: Mesh; extent: number; downhill: Pt;
  /** Ground before any digging. */
  base(x: number, z: number): number;
  /** Ground as it is now. */
  height(x: number, z: number): number;
  carve(list: Carve[]): void;
  paint(draw: (ctx: CanvasRenderingContext2D, toPx: (x: number, z: number) => Pt, pxPerM: number) => void): void;
  burn: DataTexture;
  uniforms: { uGreen: { value: number }; uWet: { value: number }; uBurn: { value: DataTexture }; uExtent: { value: number } };
  dispose(): void;
}

const NOISE_GLSL = `
float gh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float gn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x),f.y);}
`;

export function makeGround(scene: SimScene, maxAniso: number): Ground {
  const half = Math.max(scene.widthM, scene.depthM) / 2;
  const extent = half + 4;
  const dh = bearing(scene.aspectDeg);
  const slope = scene.slopePct / 100;
  const base = (x: number, z: number) =>
    -slope * (x * dh[0] + z * dh[1]) + (noise2(x * 0.13 + 9, z * 0.13 + 4) - 0.5) * 0.12 + (noise2(x * 0.55, z * 0.55) - 0.5) * 0.035
    + smooth(extent + 8, extent + 60, Math.max(Math.abs(x), Math.abs(z))) * (noise2(x * 0.03, z * 0.03) - 0.45) * 5;

  // Fine spacing over the site, growing outward to the horizon.
  const step = Math.max(0.14, (extent * 2) / 400);
  const axis: number[] = [];
  for (let v = -extent; v < extent; v += step) axis.push(v);
  axis.push(extent);
  const far = Math.max(extent * 6, 220);
  for (let v = extent, s = step; v < far;) { s *= 1.22; v += s; axis.push(v); axis.unshift(-v); }
  const n = axis.length;
  const pos = new Float32Array(n * n * 3), soil = new Float32Array(n * n), tone = new Float32Array(n * n), hBase = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, x = axis[i], z = axis[j];
    hBase[k] = base(x, z); pos[k * 3] = x; pos[k * 3 + 1] = hBase[k]; pos[k * 3 + 2] = z;
  }
  const idx = new Uint32Array((n - 1) * (n - 1) * 6);
  for (let j = 0, q = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i; idx.set([a, a + n, a + 1, a + 1, a + n, a + n + 1], q); q += 6;
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('soil', new BufferAttribute(soil, 1));
  geo.setAttribute('tone', new BufferAttribute(tone, 1));
  geo.setIndex(new BufferAttribute(idx, 1));
  geo.computeVertexNormals();

  const px = 2048;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = px;
  const ctx = canvas.getContext('2d')!;
  const paintTex = new CanvasTexture(canvas);
  paintTex.colorSpace = SRGBColorSpace; paintTex.anisotropy = maxAniso; paintTex.flipY = false; paintTex.premultiplyAlpha = false;

  const BN = 160;
  const burn = new DataTexture(new Uint8Array(BN * BN), BN, BN, RedFormat, UnsignedByteType);
  burn.magFilter = burn.minFilter = LinearFilter; burn.needsUpdate = true;

  const uniforms = { uGreen: { value: 0.7 }, uWet: { value: 0 }, uBurn: { value: burn }, uExtent: { value: extent }, uPaint: { value: paintTex } };
  const material = new MeshStandardMaterial({ roughness: 0.97, metalness: 0 });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float soil,tone;\nvarying float vSoil,vTone;\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSoil=soil;vTone=tone;vW=position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uGreen,uWet,uExtent;uniform sampler2D uBurn,uPaint;varying float vSoil,vTone;varying vec3 vW;${NOISE_GLSL}`)
      .replace('#include <map_fragment>', `
vec2 w=vW.xz;
float fw=length(fwidth(w));
float a=gn(w*.11),b=gn(w*.47+7.),c=gn(w*1.9+3.),d=gn(w*7.),e=gn(w*23.);
d=mix(d,.5,smoothstep(.06,.25,fw));e=mix(e,.5,smoothstep(.02,.08,fw));
vec3 dry=mix(vec3(.33,.245,.115),vec3(.46,.37,.19),b);
vec3 grn=mix(vec3(.075,.135,.028),vec3(.17,.235,.055),b);
float g=clamp(uGreen*1.35-.18+(a-.5)*.75+(c-.5)*.3,0.,1.);
vec3 col=mix(dry,grn,g);
col*=.72+.3*c+.28*d*d+.22*e*e;
vec3 earth=mix(vec3(.27,.135,.062),vec3(.36,.2,.095),b)*(.78+.3*d+.18*e);
float bare=smoothstep(.62,.8,gn(w*.29+21.)*.75+c*.25);
col=mix(col,earth*1.08,bare*(.75-.45*uGreen));
vec2 uvP=w/(2.*uExtent)+.5;
if(all(greaterThan(uvP,vec2(0.)))&&all(lessThan(uvP,vec2(1.)))){
 vec4 pt=texture2D(uPaint,uvP+(vec2(gn(w*5.),gn(w*5.+9.))-.5)*.0016);
 col=mix(col,pt.rgb*(.8+.25*c*d*2.+.15*e),pt.a);
 float bn=texture2D(uBurn,uvP).r*(1.-pt.a*.85);
 col=mix(col,mix(vec3(.032,.024,.018),vec3(.11,.09,.07),smoothstep(.45,.8,b*.5+d*.5))*(.7+e*.6),smoothstep(.08,.85,bn+(d-.5)*.45+(c-.5)*.3));
}
col=mix(col,earth,smoothstep(.05,.6,vSoil+(c-.5)*.18*step(.02,vSoil)));
col=mix(col,vec3(.075,.034,.017)*(.8+.4*d),clamp(-vTone,0.,1.));
col=mix(col,vec3(.52,.33,.16)*(.8+.3*d+.15*e),clamp(vTone,0.,1.)*.85);
col*=1.-.16*uWet;
diffuseColor.rgb=col;`);
  };

  const mesh = new Mesh(geo, material);
  mesh.receiveShadow = true;

  const lower = (v: number) => { let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (axis[m] > v) hi = m; else lo = m; } return lo; };
  const height = (x: number, z: number) => {
    const cx = clamp(x, axis[0], axis[n - 1] - 1e-3), cz = clamp(z, axis[0], axis[n - 1] - 1e-3);
    const i = lower(cx), j = lower(cz), u = (cx - axis[i]) / (axis[i + 1] - axis[i]), v = (cz - axis[j]) / (axis[j + 1] - axis[j]);
    return lerp(lerp(pos[(j * n + i) * 3 + 1], pos[(j * n + i + 1) * 3 + 1], u), lerp(pos[((j + 1) * n + i) * 3 + 1], pos[((j + 1) * n + i + 1) * 3 + 1], u), v);
  };

  function each(x0: number, z0: number, x1: number, z1: number, f: (k: number, x: number, z: number) => void) {
    for (let j = lower(z0); j <= Math.min(n - 1, lower(z1) + 1); j++) for (let i = lower(x0); i <= Math.min(n - 1, lower(x1) + 1); i++) f(j * n + i, axis[i], axis[j]);
  }

  function carve(list: Carve[]) {
    const off = new Float32Array(n * n);
    soil.fill(0); tone.fill(0);
    for (const c of list) {
      if (c.p <= 0) continue;
      if (c.kind === 'basin') {
        const R = c.r * 1.55;
        each(c.x - R, c.z - R, c.x + R, c.z + R, (k, x, z) => {
          const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz);
          if (d > R) return;
          const inner = c.mound * 1.0;
          // dish with a small dry mound in the middle, half-moon bank on the downhill side
          let v = d < c.r ? -BASIN_DEPTH * smooth(c.r, c.r * 0.66, d) : 0;
          if (d < inner * 1.5) v = lerp(0.03, v, smooth(inner * 0.55, inner * 1.5, d));
          const lee = d ? (dx * dh[0] + dz * dh[1]) / d : 0;
          v += 0.17 * Math.max(0, 1 - Math.abs(d - c.r * 1.18) / (c.r * 0.34)) * smooth(-0.15, 0.45, lee);
          off[k] += v * c.p;
          soil[k] = Math.max(soil[k], smooth(R, c.r * 1.2, d) * 0.9);
        });
        continue;
      }
      if (c.kind === 'pond') {
        const xs = c.ring.map((p) => p[0]), zs = c.ring.map((p) => p[1]);
        each(Math.min(...xs) - 1.6, Math.min(...zs) - 1.6, Math.max(...xs) + 1.6, Math.max(...zs) + 1.6, (k, x, z) => {
          let d = 1e9; for (let i = 0, j = c.ring.length - 1; i < c.ring.length; j = i++) d = Math.min(d, segDist(x, z, c.ring[j], c.ring[i]));
          const inside = inRing(c.ring, x, z);
          if (inside) { off[k] -= c.depth * c.p * smooth(0, 1.1, d); soil[k] = 1; }
          else if (d < 1.5) { const lee = x * dh[0] + z * dh[1]; off[k] += 0.16 * c.p * Math.max(0, 1 - Math.abs(d - 0.55) / 0.6) * (lee > 0 ? 1 : 0.7); soil[k] = Math.max(soil[k], 1 - d / 1.5); }
        });
        continue;
      }
      // swale or berm: walk the line, only as far as it has been dug
      const pts = c.pts, hw = swaleHalf(c.widthM), bw = Math.max(0.4, hw * 1.3), R = hw + bw * 1.6;
      let total = 0; for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      const done = total * c.p;
      const near = new Map<number, [number, number, number]>(); // vertex -> distance, signed downhill offset, along
      for (let i = 1, s0 = 0; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 1e-4) continue;
        const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
        let nx = -uz, nz = ux; if (nx * dh[0] + nz * dh[1] < 0) { nx = -nx; nz = -nz; }
        each(Math.min(a[0], b[0]) - R, Math.min(a[1], b[1]) - R, Math.max(a[0], b[0]) + R, Math.max(a[1], b[1]) + R, (k, x, z) => {
          const t = clamp((x - a[0]) * ux + (z - a[1]) * uz, 0, L), px2 = x - a[0] - ux * t, pz = z - a[1] - uz * t, d = Math.hypot(px2, pz);
          if (d > R) return;
          const cur = near.get(k);
          if (!cur || d < cur[0]) near.set(k, [d, (px2 * nx + pz * nz) >= 0 ? d : -d, s0 + t]);
        });
        s0 += L;
      }
      for (const [k, [d, so, s]] of near) {
        const ends = smooth(0, 0.7, Math.min(s, done - s) + 0.15) * (s <= done ? 1 : 0);
        if (c.kind === 'berm') { off[k] += 0.38 * ends * Math.max(0, 1 - (d / (hw + 0.25)) ** 2); soil[k] = Math.max(soil[k], ends * smooth(hw + 0.6, hw * 0.4, d)); continue; }
        let v = 0;
        if (Math.abs(so) < hw) v -= SWALE_DEPTH * smooth(hw, hw * 0.45, Math.abs(so));
        const bank = Math.max(0, 1 - ((so - hw - bw * 0.55) / (bw * 0.75)) ** 2);
        if (so > hw * 0.8) v += 0.36 * bank;
        const tn = Math.abs(so) < hw ? -smooth(hw, hw * 0.55, Math.abs(so)) : so > 0 ? Math.sqrt(bank) : 0;
        if (Math.abs(tn * ends) > Math.abs(tone[k])) tone[k] = tn * ends;
        off[k] += v * ends;
        const sm = so > 0 ? smooth(hw + bw * 1.45, hw + bw * 1.0, so) : smooth(hw * 1.35, hw * 0.85, -so);
        soil[k] = Math.max(soil[k], sm * ends);
      }
    }
    for (let k = 0; k < n * n; k++) pos[k * 3 + 1] = hBase[k] + off[k];
    geo.attributes.position.needsUpdate = true; geo.attributes.soil.needsUpdate = true; geo.attributes.tone.needsUpdate = true;
    geo.computeVertexNormals();
  }

  const ppm = px / (extent * 2);
  return {
    mesh, extent, downhill: dh, base, height, carve, burn, uniforms,
    paint(draw) {
      ctx.clearRect(0, 0, px, px);
      draw(ctx, (x, z) => [(x + extent) * ppm, (z + extent) * ppm], ppm);
      paintTex.needsUpdate = true;
    },
    dispose() { geo.dispose(); material.dispose(); paintTex.dispose(); burn.dispose(); },
  };
}
