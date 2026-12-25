// The side-profile line A-B: along the way the ground falls, through the middle of the plot.
// The 3D base map draws it and the side profile panel reads it, so both use this one function.

import type { SimObject, SimScene } from './types';

type P = [number, number];

/** The plot boundary ring, if the design has one. */
export function boundaryRing(scene: SimScene): P[] | null {
  const b = scene.objects.find((o) => o.kind === 'boundary' && o.type === 'area');
  return b && b.type === 'area' && b.ring.length > 2 ? b.ring : null;
}

const pointsOf = (o: SimObject): P[] => (o.type === 'area' ? o.ring : o.type === 'line' ? o.pts
  : [[o.x - o.wM / 2, o.z - o.dM / 2], [o.x + o.wM / 2, o.z + o.dM / 2]]);

/** A box around everything on the site; the whole frame when there is nothing. */
export function contentRing(scene: SimScene): P[] {
  const all = scene.objects.flatMap(pointsOf);
  const xs = all.length ? all.map((p) => p[0]) : [-scene.widthM / 2, scene.widthM / 2];
  const zs = all.length ? all.map((p) => p[1]) : [-scene.depthM / 2, scene.depthM / 2];
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
}

function centroid(r: P[]): P {
  let a = 0, x = 0, z = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length], c = p[0] * q[1] - q[0] * p[1];
    a += c; x += (p[0] + q[0]) * c; z += (p[1] + q[1]) * c;
  }
  if (Math.abs(a) < 1e-9) return [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
  return [x / (3 * a), z / (3 * a)];
}

/** Unit vector pointing downhill: 0 = north = -z, 90 = east = +x. */
export function fallDirection(scene: SimScene): P {
  const a = scene.aspectDeg * Math.PI / 180;
  return [Math.sin(a), -Math.cos(a)];
}

/** a = the uphill end, b = the downhill end, both on the plot boundary (or the content bounds). */
export function sectionLine(scene: SimScene): { a: P; b: P } {
  const ring = boundaryRing(scene) ?? contentRing(scene);
  const c = centroid(ring), d = fallDirection(scene);
  let lo = 0, hi = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length], ex = q[0] - p[0], ez = q[1] - p[1];
    const den = d[0] * ez - d[1] * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((p[0] - c[0]) * ez - (p[1] - c[1]) * ex) / den;
    const u = ((p[0] - c[0]) * d[1] - (p[1] - c[1]) * d[0]) / den;
    if (u < -1e-9 || u > 1 + 1e-9) continue;
    lo = Math.min(lo, t); hi = Math.max(hi, t);
  }
  return { a: [c[0] + d[0] * lo, c[1] + d[1] * lo], b: [c[0] + d[0] * hi, c[1] + d[1] * hi] };
}
