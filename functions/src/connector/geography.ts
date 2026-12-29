import { intersection, type Pair, type Polygon } from 'polygon-clipping';
import { fail } from './policy';

// Studio draws in one continuous image. A point just to the east of 179.999°
// can be reported by the phone as -179.999°. Pick the copy nearest this map.
export function longitudeOnFrame(lon: number, centre: number) {
  const offset = lon - centre;
  return offset > 180 ? lon - 360 : offset < -180 ? lon + 360 : lon;
}

export function geographicPoint([lon, lat]: Pair): Pair {
  // Keep reads and subsequent moves on the same supported satellite domain.
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 540 || Math.abs(lat) > 85)
    fail('This point is outside the supported satellite view. Use drawing coordinates.', 409);
  return [longitudeOnFrame(lon, 0), lat];
}

const shift = ([lon, lat]: Pair, offset: number): Pair => [lon + offset, lat];
const same = (a: Pair, b: Pair) => a[0] === b[0] && a[1] === b[1];

function splitLine(points: Pair[], seam: number) {
  const parts: Pair[][] = [];
  const append = (a: Pair, b: Pair) => {
    const middle = (a[0] + b[0]) / 2;
    const offset = middle > 180 ? -360 : middle < -180 ? 360 : 0;
    const start = shift(a, offset), end = shift(b, offset);
    const previous = parts[parts.length - 1];
    if (previous && same(previous[previous.length - 1], start)) previous.push(end);
    else parts.push([start, end]);
  };
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if ((a[0] - seam) * (b[0] - seam) < 0) {
      const t = (seam - a[0]) / (b[0] - a[0]);
      const cut: Pair = [seam, a[1] + t * (b[1] - a[1])];
      append(a, cut);
      append(cut, b);
    } else append(a, b);
  }
  return { type: 'MultiLineString', coordinates: parts };
}

// RFC 7946 §3.1.9. Wrapping individual vertices first would turn a short
// windbreak into a line across the planet. Cut only the exported copy.
// A concave garden can produce several separate rings on the same side.
export function geographicPath(points: Pair[], polygon: boolean) {
  let min = Infinity, max = -Infinity;
  for (const point of points) {
    geographicPoint(point);
    min = Math.min(min, point[0]);
    max = Math.max(max, point[0]);
  }
  if (max - min >= 180) fail('Review this unusually wide map before exporting it.', 409);
  const cutsEast = min < 180 && max > 180;
  const cutsWest = min < -180 && max > -180;
  if (!cutsEast && !cutsWest) {
    const offset = max > 180 ? -360 : min < -180 ? 360 : 0;
    const path = points.map(p => shift(p, offset));
    if (!polygon) return { type: 'LineString', coordinates: path };
    if (!same(path[0], path[path.length - 1])) path.push([...path[0]]);
    return { type: 'Polygon', coordinates: [path] };
  }
  const seam = cutsEast ? 180 : -180;
  if (!polygon) return splitLine(points, seam);
  const side = (west: number, east: number, offset: number): Polygon[] => {
    const clip: Polygon = [[[west, -90], [east, -90], [east, 90], [west, 90], [west, -90]]];
    const pieces = intersection([points], clip);
    if (!pieces.length) fail('Check this boundary in Studio before exporting it.', 409);
    return pieces.map(piece => piece.map(ring => ring.map(p => shift(p, offset))));
  };
  return {
    type: 'MultiPolygon',
    coordinates: [...side(seam - 360, seam, 180 - seam), ...side(seam, seam + 360, -180 - seam)],
  };
}
