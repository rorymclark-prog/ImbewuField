/** defIds that count as plantable beds for the crop planner. */
export const BED_DEF_IDS = ['veg_bed', 'raised_bed', 'keyhole_bed', 'herb_spiral'] as const;

/**
 * Real-world area (shoelace, same maths as studio-traced-areas.ts's ringAreaM2) plus the ring's
 * bounding-box short side, both in metres, for a normalised ring evaluated at this frame's scale.
 * `<3` points or a ~zero area is degenerate — the caller skips it rather than plant a phantom plot.
 */
export function ringMetrics(
  points: ReadonlyArray<readonly [number, number]>,
  wMetres: number,
  hMetres: number,
): { areaM2: number; minDimM: number } {
  if (points.length < 3) return { areaM2: 0, minDimM: 0 };
  let twice = 0;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i][0] * wMetres, yi = points[i][1] * hMetres;
    const xj = points[j][0] * wMetres, yj = points[j][1] * hMetres;
    twice += xj * yi - xi * yj;
    if (xi < minX) minX = xi;
    if (xi > maxX) maxX = xi;
    if (yi < minY) minY = yi;
    if (yi > maxY) maxY = yi;
  }
  return { areaM2: Math.abs(twice) / 2, minDimM: Math.min(maxX - minX, maxY - minY) };
}
