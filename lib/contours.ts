// Approximate contour lines for the Design Studio.
//
// HONEST SCOPE: our elevation source (lib/elevation.ts, SRTM 30 m) samples only a few points
// and yields ONE slope + aspect for the whole site — SRTM's 30 m resolution is coarser than a
// typical smallholding, so true surveyed contours aren't derivable. What IS useful for
// permaculture is the CONTOUR DIRECTION: on a uniform slope, contours are parallel lines
// running perpendicular to the downhill (aspect) direction, spaced by a vertical interval.
// That's what a farmer needs to lay swales / vetiver "on contour". These lines are that
// planar approximation — a directional guide, not a survey.

/** A contour line in normalised [0..1] frame coords, with its (approx) elevation label. */
export interface ContourLine {
  a: [number, number];
  b: [number, number];
  elevM: number; // metres relative to the mid line (0 at centre, +uphill)
}

export interface ContourResult {
  lines: ContourLine[];
  intervalM: number; // vertical spacing between lines
  tooFlat: boolean;
  status: 'ok' | 'too-flat' | 'unavailable';
}

export type ContourIntervalResult = Pick<ContourResult, 'intervalM' | 'tooFlat' | 'status'>;

const unavailableResult = (): ContourResult => ({
  lines: [],
  intervalM: 0,
  tooFlat: false,
  status: 'unavailable',
});

function hasUsableBoundary(boundary: Array<[number, number]>): boolean {
  if (
    boundary.length < 3
    || boundary.some(([x, y]) =>
      !Number.isFinite(x)
      || !Number.isFinite(y)
      || x < 0
      || x > 1
      || y < 0
      || y > 1)
  ) {
    return false;
  }
  let twiceArea = 0;
  for (let i = 0; i < boundary.length; i++) {
    const [ax, ay] = boundary[i];
    const [bx, by] = boundary[(i + 1) % boundary.length];
    twiceArea += ax * by - bx * ay;
  }
  return Number.isFinite(twiceArea) && twiceArea !== 0;
}

/**
 * Choose the sheet interval without manufacturing contour geometry. The established rule targets
 * roughly eight readable levels across the property and rounds to 1/2/5 × 10ⁿ metres. Real sheet
 * contours use this interval only; their shapes come from Terrain-RGB marching squares.
 */
export function contourIntervalForFrame(
  slopeDeg: number,
  aspectDeg: number,
  boundary: Array<[number, number]>,
  mPerPx: number,
  imgW: number,
  imgH: number,
): ContourIntervalResult {
  if (
    !Number.isFinite(slopeDeg)
    || slopeDeg < 0
    || slopeDeg >= 90
    || !Number.isFinite(aspectDeg)
    || !Number.isFinite(mPerPx)
    || mPerPx <= 0
    || !Number.isFinite(imgW)
    || imgW <= 0
    || !Number.isFinite(imgH)
    || imgH <= 0
    || !hasUsableBoundary(boundary)
  ) {
    return { intervalM: 0, tooFlat: false, status: 'unavailable' };
  }
  if (slopeDeg < 1.5) {
    return { intervalM: 0, tooFlat: true, status: 'too-flat' };
  }

  const pts = boundary.map(([x, y]) => [x * imgW, y * imgH] as [number, number]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const canonicalAspectDeg = ((aspectDeg % 360) + 360) % 360;
  const aspectRad = (canonicalAspectDeg * Math.PI) / 180;
  const downhill: [number, number] = [Math.sin(aspectRad), -Math.cos(aspectRad)];
  let projMin = Infinity;
  let projMax = -Infinity;
  for (const [px, py] of pts) {
    const projection = (px - cx) * downhill[0] + (py - cy) * downhill[1];
    projMin = Math.min(projMin, projection);
    projMax = Math.max(projMax, projection);
  }
  const rangePx = projMax - projMin;
  const rawIntervalM = (rangePx / 8) * mPerPx * Math.tan((slopeDeg * Math.PI) / 180);
  const intervalM = niceInterval(rawIntervalM);
  if (!Number.isFinite(intervalM) || intervalM <= 0) {
    return { intervalM: 0, tooFlat: false, status: 'unavailable' };
  }
  return { intervalM, tooFlat: false, status: 'ok' };
}

/**
 * Build parallel contour lines across the property.
 * @param slopeDeg  slope steepness in degrees (from lib/elevation)
 * @param aspectDeg downhill bearing, clockwise from North (0=N, 90=E)
 * @param boundary  property ring in normalised [0..1] coords (for the extent + centre)
 * @param mPerPx    metres per logical pixel of the frame
 * @param imgW,imgH logical pixel size of the frame (so px spacing → normalised)
 */
export function computeContourLines(
  slopeDeg: number,
  aspectDeg: number,
  boundary: Array<[number, number]>,
  mPerPx: number,
  imgW: number,
  imgH: number,
): ContourResult {
  const interval = contourIntervalForFrame(slopeDeg, aspectDeg, boundary, mPerPx, imgW, imgH);
  if (interval.status !== 'ok') return { lines: [], ...interval };

  // Work in logical px so metres↔px is a single mPerPx scale, then normalise at the end.
  const pts = boundary.map(([x, y]) => [x * imgW, y * imgH] as [number, number]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const diag = Math.hypot(maxX - minX, maxY - minY);

  const canonicalAspectDeg = ((aspectDeg % 360) + 360) % 360;
  const aspectRad = (canonicalAspectDeg * Math.PI) / 180;
  // Canvas is y-DOWN, North is up. Downhill unit vector for a compass bearing:
  const dHat: [number, number] = [Math.sin(aspectRad), -Math.cos(aspectRad)];
  // Contours run perpendicular to downhill.
  const perp: [number, number] = [Math.cos(aspectRad), Math.sin(aspectRad)];

  // Extent of the property measured ALONG the downhill direction (px).
  let projMin = Infinity, projMax = -Infinity;
  for (const [px, py] of pts) {
    const proj = (px - cx) * dHat[0] + (py - cy) * dHat[1];
    if (proj < projMin) projMin = proj;
    if (proj > projMax) projMax = proj;
  }
  const rangePx = projMax - projMin;

  const slopeRad = (slopeDeg * Math.PI) / 180;
  const intervalM = interval.intervalM;
  const spacingPx = intervalM / mPerPx / Math.tan(slopeRad);
  if (!Number.isFinite(spacingPx) || spacingPx <= 0) return unavailableResult();

  const half = diag; // each line spans well past the bbox; SVG clipPath trims to the boundary
  const lines: ContourLine[] = [];
  const n = Math.ceil(rangePx / spacingPx / 2) + 1;
  for (let i = -n; i <= n; i++) {
    const offset = i * spacingPx;
    // Line centre point, shifted along downhill by `offset`.
    const mx = cx + dHat[0] * offset;
    const my = cy + dHat[1] * offset;
    const a: [number, number] = [(mx - perp[0] * half) / imgW, (my - perp[1] * half) / imgH];
    const b: [number, number] = [(mx + perp[0] * half) / imgW, (my + perp[1] * half) / imgH];
    // Uphill is OPPOSITE the downhill vector, so elevation increases as offset decreases.
    lines.push({ a, b, elevM: Math.round(-i * intervalM * 10) / 10 });
  }
  if (
    lines.length === 0
    || lines.some(({ a, b, elevM }) =>
      !Number.isFinite(a[0])
      || !Number.isFinite(a[1])
      || !Number.isFinite(b[0])
      || !Number.isFinite(b[1])
      || !Number.isFinite(elevM))
  ) {
    return unavailableResult();
  }
  return { lines, intervalM, tooFlat: false, status: 'ok' };
}

// Round a raw interval to a tidy 1 / 2 / 5 × 10ⁿ step so labels read cleanly.
function niceInterval(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / pow;
  const step = norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10;
  return Math.max(0.5, step * pow);
}

// An old garden may have only straight fence runs. They can bound the ink
// without becoming a property boundary. Never snap gaps, include proposals,
// or pick one of several enclosures on the grower's behalf.
type XY = [number, number];
type Run = {kind:string; status?:string; points:XY[]};
export function contourExtent(boundary:XY[], lines:Run[]):XY[] {
  if (boundary.length) return hasUsableBoundary(boundary) ? boundary : [];
  const runs=lines.filter(l=>l.kind==='fence' && l.status==='existing');
  if (!runs.length || runs.some(l=>l.points.length<2)) return [];
  const key=(p:XY)=>p.join(',');
  const ends=new Map<string,XY[][]>();
  for (const {points} of runs) {
    for (const p of [points[0],points[points.length-1]]) {
      const k=key(p);
      const group=ends.get(k) ?? [];
      group.push(points);
      ends.set(k,group);
    }
  }
  if ([...ends.values()].some(group=>group.length!==2)) return [];
  const ring=[...runs[0].points];
  const used=new Set([runs[0].points]);
  while (used.size<runs.length) {
    const k=key(ring[ring.length-1]);
    const next=ends.get(k)?.find(points=>!used.has(points));
    if (!next) return [];
    used.add(next);
    const ordered=key(next[0])===k ? next : [...next].reverse();
    for (let i=1;i<ordered.length;i++) ring.push(ordered[i]);
  }
  if (key(ring[0])!==key(ring.pop()!)) return [];
  return new Set(ring.map(key)).size===ring.length && hasUsableBoundary(ring) ? ring : [];
}
