import { fenceJoins } from '../../../lib/boundary-geometry';
import { buildingMapLabel, canBeOval, ELEMENTS_BY_ID, GROUND_FEATURES, ZONE_DEFS } from '../../../lib/design-elements';
import type { StudioFrame } from '../../../lib/studio-projection';
import { fail } from './policy';

type Point = [number, number];
type Status = 'existing' | 'proposed' | 'unknown';
// The caller validates saved geometry before passing the drawing. Optional legacy metadata is checked here.
type Row = Record<string, any>;
type Drawing = { frame: StudioFrame; zones: Row[]; lines: Row[]; items: Row[] };

const statusStyles = {
  existing: { label: 'Existing', color: '#264638', dash: '' },
  proposed: { label: 'Proposed', color: '#1d5e83', dash: ' stroke-dasharray="7 4"' },
  unknown: { label: 'Status unrecorded', color: '#635848', dash: ' stroke-dasharray="2 4"' },
};
const routeStyles = {
  swale: { name: 'Swale', color: '#206d8b' },
  fence: { name: 'Fence', color: '#775578' },
  path: { name: 'Path', color: '#87653e' },
  bedpath: { name: 'Bed path', color: '#87653e' },
  pipe: { name: 'Water pipe', color: '#206d8b' },
  drip: { name: 'Drip line', color: '#206d8b' },
  windbreak: { name: 'Windbreak row', color: '#376839' },
  greywater: { name: 'Greywater line', color: '#775578' },
};
const layout = { width: 900, mapX: 28, mapY: 105, mapW: 844, mapH: 580 };
const limits = { features: 300, vertices: 8000, legendEntries: 160, bytes: 224 * 1024 };

function lookup<T>(table: object, key: unknown): T | undefined {
  if ((typeof key === 'string' || typeof key === 'number') && Object.hasOwn(table, key))
    return (table as Record<string, T>)[key];
  return undefined;
}
function escapeXml(text: string) {
  return text.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}
function label(value: unknown, fallback: string) {
  const name = typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim() : '';
  return Array.from(name || fallback).slice(0, 100).join('');
}
function truncate(value: string) {
  const letters = Array.from(value);
  return letters.length > 29 ? letters.slice(0, 27).join('') + '…' : value;
}
function statusOf(value: unknown): Status {
  return value === 'existing' || value === 'proposed' ? value : 'unknown';
}
function itemMark(shape: string | undefined, category: string | undefined, x: number, y: number) {
  if (category === 'water') return `<path d="M${x} ${y - 7} l6 7 a6 6 0 1 1 -12 0 Z"/>`;
  if (category === 'access') return `<path d="M${x} ${y - 7} l7 7 -7 7 -7 -7 Z"/>`;
  if (shape === 'rect') return `<rect x="${x - 6}" y="${y - 5}" width="12" height="10" rx="1"/>`;
  return `<circle cx="${x}" cy="${y}" r="6"/>`;
}

export function checkDrawingSize(state: Drawing) {
  const paths = [...state.zones, ...state.lines];
  if (paths.length + state.items.length > limits.features ||
      paths.reduce((total, row) => total + row.points.length, 0) > limits.vertices)
    fail('This design is too large for one drawing export. Export from Studio.', 413);
}

export function exportDrawing(state: Drawing, siteName?: string) {
  checkDrawingSize(state);
  const { width, mapX, mapY, mapW, mapH } = layout;
  const aspect = state.frame.imgW / state.frame.imgH;
  const w = Math.min(mapW, mapH * aspect);
  const h = Math.min(mapH, mapW / aspect);
  if (w < 1 || h < 1) fail('This frame cannot be represented safely. Check it in Studio.', 409);
  const left = mapX + (mapW - w) / 2;
  const project = ([x, y]: Point): Point => [Math.round(left + x * w), Math.round(mapY + y * h)];
  const geometry: string[] = [];
  const badges: { key: string; x: number; y: number; status: Status }[] = [];
  const legend = new Map<string, { key: string; name: string; status: Status; count: number }>();
  function keyFor(prefix: string, name: string, status: Status) {
    const id = JSON.stringify([prefix, name, status]);
    const existing = legend.get(id);
    if (existing) { existing.count++; return existing.key; }
    if (legend.size >= limits.legendEntries)
      fail('This design has too many labels for one drawing export. Export from Studio.', 413);
    const key = prefix + (legend.size + 1);
    legend.set(id, { key, name, status, count: 1 });
    return key;
  }
  function drawPath(points: Point[], name: string, status: Status, color: string, polygon: boolean, boundary = false) {
    const mapped = points.map(project);
    const anchorPoints = polygon
      ? mapped
      : mapped.slice(Math.floor((mapped.length - 1) / 2), Math.floor(mapped.length / 2) + 1);
    const [x, y] = anchorPoints.reduce(([a, b], [x, y]) => [a + x / anchorPoints.length, b + y / anchorPoints.length], [0, 0]);
    const key = keyFor(polygon ? 'A' : 'L', name, status);
    const shape = polygon ? 'polygon' : 'polyline';
    geometry.push(`<${shape} points="${mapped.map(point => point.join(',')).join(' ')}" fill="${polygon && !boundary ? color : 'none'}" fill-opacity="0.13" stroke="${color}" stroke-width="${polygon ? 2 : 3}"${statusStyles[status].dash}><title>${key} · ${escapeXml(name)} · ${statusStyles[status].label}</title></${shape}>`);
    badges.push({ key, x, y, status });
  }
  for (const zone of state.zones) {
    const ground = lookup<{ label: string; color: string }>(GROUND_FEATURES, zone.feature);
    const area = lookup<{ label: string; color: string }>(ZONE_DEFS, zone.zone);
    const fallback = zone.feature === 'house' ? buildingMapLabel(siteName)
      : ground?.label ?? (zone.feature ? 'Ground feature' : area ? `Zone ${zone.zone} · ${area.label}` : 'Zone');
    const boundary = zone.feature === 'boundary';
    drawPath(zone.points, label(zone.name, fallback), statusOf(zone.status), boundary ? '#45614c' : ground?.color ?? area?.color ?? '#635848', true, boundary);
  }
  for (const line of state.lines) {
    const style = lookup<(typeof routeStyles)[keyof typeof routeStyles]>(routeStyles, line.kind);
    drawPath(line.points, label(line.name, style?.name ?? 'Route'), statusOf(line.status), style?.color ?? '#635848', false);
  }
  // A fence traced in pieces is closed here as it is on the finished maps. Saved lines stay as they are.
  for (const join of fenceJoins(state.lines.filter(line => line.kind === 'fence') as { points: Point[]; status?: string }[], state.frame))
    geometry.push(`<polyline points="${join.points.map(point => project(point).join(',')).join(' ')}" fill="none" stroke="${routeStyles.fence.color}" stroke-width="3"${statusStyles[statusOf(join.status)].dash}><title>Fence joined between two saved lines</title></polyline>`);
  for (const item of state.items) {
    const def = lookup<(typeof ELEMENTS_BY_ID)[string]>(ELEMENTS_BY_ID, item.defId);
    const name = label(item.label, def?.name ?? 'Uncatalogued item');
    const status = statusOf(item.status);
    const key = keyFor('I', name, status);
    const [x, y] = project([item.x, item.y]);
    const style = statusStyles[status];
    if (def && canBeOval(def)) {
      const perM = w / (state.frame.imgW * state.frame.mPerPx);
      const rx = Math.max(4, (item.wM ?? def.wM) * perM / 2), ry = Math.max(4, (item.hM ?? def.hM) * perM / 2);
      if (Number.isFinite(rx) && Number.isFinite(ry))
        geometry.push(`<ellipse cx="${x}" cy="${y}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" transform="rotate(${Number(item.rot) || 0} ${x} ${y})" fill="#9fc9d8" stroke="${style.color}"${style.dash}/>`);
    }
    geometry.push(`<g fill="#f8fbf6" stroke="${style.color}" stroke-width="2"${style.dash}><title>${key} · ${escapeXml(name)} · ${style.label}</title>${itemMark(def?.shape, def?.category, x, y)}</g>`);
    badges.push({ key, x, y, status });
  }

  // Label offsets are page layout only. The leader starts at the saved symbol or trace.
  const occupied: Point[] = [];
  const offsets = [[17, -14], [17, 15], [-17, -14], [-17, 15], [25, 0], [-25, 0], [0, -26], [0, 26]];
  const keys = badges.map(({ key, x, y, status }) => {
    let position: Point | undefined;
    for (const [dx, dy] of offsets) {
      const p: Point = [Math.max(mapX + 16, Math.min(mapX + mapW - 16, x + dx)), Math.max(mapY + 9, Math.min(mapY + h + 8, y + dy))];
      if (occupied.every(([a, b]) => Math.abs(a - p[0]) > 33 || Math.abs(b - p[1]) > 17)) { position = p; break; }
    }
    if (!position) return '';
    occupied.push(position);
    const [a, b] = position;
    const style = statusStyles[status];
    return `<path d="M${x} ${y} L${a} ${b}" fill="none" stroke="${style.color}" stroke-width="0.8"/><rect x="${a - 15}" y="${b - 8}" width="30" height="16" rx="4" fill="#fff" stroke="${style.color}"${style.dash}/><text x="${a}" y="${b + 3.5}" text-anchor="middle" font-size="10" fill="${style.color}">${key}</text>`;
  });
  const legendY = Math.ceil(mapY + h + 38);
  const legendLines = [...legend.values()].map(({ key, status, name, count }, index) => {
    const x = mapX + index % 3 * 285, y = legendY + 24 + Math.floor(index / 3) * 22;
    const style = statusStyles[status];
    return `<g><title>${escapeXml(name)} · ${style.label}</title><rect x="${x}" y="${y - 12}" width="34" height="16" rx="4" fill="#fff" stroke="${style.color}"${style.dash}/><text x="${x + 17}" y="${y}" text-anchor="middle" font-size="10" fill="${style.color}">${key}</text><text x="${x + 42}" y="${y}" font-size="12">${escapeXml(truncate(name))}${count > 1 ? ` ×${count}` : ''}</text></g>`;
  });
  const pageHeight = legendY + 35 + Math.max(1, Math.ceil(legend.size / 3)) * 22;
  const statusKey = (Object.keys(statusStyles) as Status[]).map((status, index) => {
    const x = mapX + index * 138;
    const style = statusStyles[status];
    return `<path d="M${x} 83 h21" stroke="${style.color}" stroke-width="2"${style.dash}/><text x="${x + 28}" y="87" font-size="12">${style.label}</text>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${pageHeight}" viewBox="0 0 ${width} ${pageHeight}" role="img"><title>Design Studio drawing</title><desc>Saved areas, routes and marked symbol centres. Drawing coordinates only, without GPS or a measured scale.</desc><rect width="100%" height="100%" fill="#faf8f0"/><g fill="#21372c" font-family="sans-serif"><text x="${mapX}" y="38" font-size="24" font-weight="bold">Design Studio drawing</text><text x="${mapX}" y="62" font-size="13">Drawing coordinates only · Symbols mark saved centres · No scale or base image</text>${statusKey.join('')}<rect x="${left}" y="${mapY}" width="${w}" height="${h}" fill="#fffefa" stroke="#adb5a6"/>${geometry.join('')}${keys.join('')}<text x="${mapX}" y="${legendY}" font-size="15" font-weight="bold">${legend.size ? 'Feature key' : 'No saved features'}</text>${legendLines.join('')}</g></svg>`;
  if (Buffer.byteLength(svg) > limits.bytes)
    fail('This drawing exceeds the export size limit. Export from Studio.', 413);
  return { svg, bounds: { left, top: mapY, width: w, height: h }, counts: { items: state.items.length, zones: state.zones.length, lines: state.lines.length } };
}
