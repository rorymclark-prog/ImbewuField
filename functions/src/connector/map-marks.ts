import { fenceDrawing, halfOpenGate, type FenceGate, type NormPoint } from '../../../lib/boundary-geometry';
import { offsetPolyline, swaleBankSide, type FallVector } from '../../../lib/swale-sides';
import {
  CATEGORY_STEP,
  ELEMENTS_BY_ID,
  GROUND_FEATURES,
  buildingMapLabel,
  canBeOval,
  ZONE_DEFS,
  type DesignElementDef,
} from '../../../lib/design-elements';

type Point = [number, number];
type Row = Record<string, any>;
type Status = 'existing' | 'proposed' | 'unknown';
type LegendRow = { label: string; color: string; count: number; proposed: number; recorded: number };
type MapState = {
  frame: { imgW: number; imgH: number; mPerPx?: number };
  items: Row[];
  lines: Row[];
  zones: Row[];
};

const colors = {
  water: '#176d92',
  earthworks: '#8a512c',
  planting: '#3e7341',
  structures: '#634d60',
  unknown: '#6f7476',
  boundary: '#35484a',
  trench: '#4d3a2b',
  ground: '#77735a',
};
const routeKinds = {
  pipe: { sheet: 'water', label: 'Water pipe', color: colors.water },
  drip: { sheet: 'water', label: 'Drip irrigation line', color: '#237f88' },
  greywater: { sheet: 'water', label: 'Greywater line', color: '#744578' },
  swale: { sheet: 'earthworks', label: 'Swale', color: colors.earthworks },
  windbreak: { sheet: 'planting', label: 'Windbreak row', color: colors.planting },
  bedpath: { sheet: 'planting', label: 'Bed path', color: '#75633c' },
  fence: { sheet: 'structures', label: 'Fence', color: colors.structures },
  path: { sheet: 'structures', label: 'Path', color: '#75633c' },
};
const waterBasins = new Set(['banana_circle', 'tree_basin', 'greywater_basin', 'infiltration_basin']);
const plantingAreas = new Set(['staple_garden', 'veg_garden', 'orchard']);
const builtAreas = new Set(['house', 'driveway', 'patio']);
const sheets = new Set([
  'site',
  'sector',
  'zones',
  'water',
  'earthworks',
  'planting',
  'structures',
  'whole',
  'phasing',
  'opportunities',
]);

function lookup<T>(table: object, key: unknown): T | undefined {
  if ((typeof key === 'string' || typeof key === 'number') && Object.hasOwn(table, key)) {
    return (table as Record<string, T>)[key];
  }
  return undefined;
}

function isPositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isFraction(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

function statusOf(status: unknown): Status {
  return status === 'existing' || status === 'proposed' ? status : 'unknown';
}

function itemOnSheet(sheet: string, def: DesignElementDef): boolean {
  if (sheet === 'earthworks') return def.category === 'earthworks' || def.id === 'veg_bed';
  if (def.category === 'earthworks') {
    // Hand-built planting beds and the endpoints of water systems also belong with their system.
    return (
      (sheet === 'planting' && def.alsoSteps?.includes('planting') === true) ||
      (sheet === 'water' && waterBasins.has(def.id))
    );
  }
  return CATEGORY_STEP[def.category] === sheet || def.alsoLayers?.some((layer) => layer === sheet) === true;
}

/** A paint-only view of the saved map. The caller supplies the frame's active metres per pixel
 * when known and clips the projected SVG to the sheet's map panel. `fall` points downhill on a
 * north-up map. Without it a swale is one plain band, because its bank side is not known. */
export function mapMarks(state: MapState, sheet: string, project: (x: number, y: number) => Point, siteName?: string,
  fall?: FallVector | null) {
  const shapes: string[] = [];
  const boundaries: string[] = [];
  const legend = new Map<string, LegendRow>();
  let count = 0;
  if (!sheets.has(sheet)) return { svg: '', legend: [], count };

  function record(key: string, label: string, color: string, status: Status) {
    const row = legend.get(key) ?? { label, color: colors.unknown, count: 0, proposed: 0, recorded: 0 };
    if (status !== 'unknown') row.color = color;
    row.count++;
    if (status === 'existing') row.recorded++;
    if (status === 'proposed') row.proposed++;
    legend.set(key, row);
    count++;
  }

  function paint(color: string, status: Status, width: number, fill: number) {
    const ink = status === 'unknown' ? colors.unknown : color;
    const dash =
      status === 'proposed' ? ' stroke-dasharray="5 3"' : status === 'unknown' ? ' stroke-dasharray="2 3"' : '';
    return `fill="${fill ? ink : 'none'}"${fill ? ` fill-opacity="${fill}"` : ''} stroke="${ink}" stroke-width="${width}"${dash}`;
  }

  function point(x: number, y: number): Point | undefined {
    if (!isFraction(x) || !isFraction(y)) return;
    const projected = project(x, y);
    return projected.every(Number.isFinite) ? projected : undefined;
  }

  function path(points: unknown, min: number): string | undefined {
    if (!Array.isArray(points) || points.length < min) return;
    const coordinates: string[] = [];
    for (const pair of points) {
      if (!Array.isArray(pair)) return;
      const p = point(pair[0], pair[1]);
      if (!p) return;
      coordinates.push(p.join(','));
    }
    return coordinates.join(' ');
  }

  const { imgW, imgH, mPerPx } = state.frame;
  const origin = point(0, 0),
    right = point(1, 0),
    bottom = point(0, 1);
  // Measured item footprints use the same planar frame as the saved outlines. The corners of a
  // measured shape may extend beyond the saved frame, while the centre remains exactly where set.
  const scale =
    isPositive(mPerPx) && isPositive(imgW) && isPositive(imgH) && origin && right && bottom
      ? {
          x: [(right[0] - origin[0]) / imgW, (right[1] - origin[1]) / imgW],
          y: [(bottom[0] - origin[0]) / imgH, (bottom[1] - origin[1]) / imgH],
          metres: mPerPx,
        }
      : undefined;

  for (const row of state.zones) {
    const status = statusOf(row.status);
    const ground =
      sheet === 'zones' && row.feature !== 'boundary'
        ? undefined
        : lookup<(typeof GROUND_FEATURES)[keyof typeof GROUND_FEATURES]>(GROUND_FEATURES, row.feature);
    const zone =
      !ground && row.feature === undefined
        ? lookup<(typeof ZONE_DEFS)[keyof typeof ZONE_DEFS]>(ZONE_DEFS, row.zone)
        : undefined;
    const boundary = row.feature === 'boundary';
    const siteRecord = status !== 'proposed';
    const included =
      (sheet === 'whole' && !!ground) ||
      (boundary && (siteRecord || !['site', 'sector', 'opportunities'].includes(sheet))) ||
      (sheet === 'site' && ground && siteRecord) ||
      (sheet === 'sector' && builtAreas.has(row.feature) && siteRecord) ||
      (sheet === 'opportunities' &&
        (builtAreas.has(row.feature) || plantingAreas.has(row.feature)) &&
        siteRecord) ||
      (sheet === 'zones' && zone) ||
      (sheet === 'planting' && plantingAreas.has(row.feature)) ||
      (sheet === 'structures' && builtAreas.has(row.feature)) ||
      (sheet === 'earthworks' && row.feature === 'terrace_bank') ||
      (sheet === 'phasing' && !!ground && status === 'proposed');
    if (!included) continue;
    const points = path(row.points, 3);
    if (!points) continue;
    // This key groups footprints by category. Never copy private aliases into it.
    const label = ground && row.feature === 'house' ? buildingMapLabel(siteName)
      : ground?.label ?? (zone ? `Zone ${row.zone} · ${zone.label}` : 'Uncategorised area');
    const color = boundary ? colors.boundary : (ground?.color ?? zone?.color ?? colors.ground);
    const target = boundary ? boundaries : shapes;
    const outlineOnly = boundary || (sheet === 'planting' && row.feature !== 'staple_garden');
    target.push(`<polygon points="${points}" ${paint(color, status, boundary ? 2 : 1.4, outlineOnly ? 0 : 0.18)}/>`);
    record(JSON.stringify(['area', ground ? row.feature : zone ? row.zone : null]), label, color, status);
  }

  const fences: { points: NormPoint[]; status: Status }[] = [];
  for (const row of state.lines) {
    const route = lookup<(typeof routeKinds)[keyof typeof routeKinds]>(routeKinds, row.kind);
    const status = statusOf(row.status);
    if (
      sheet !== 'whole' &&
      route?.sheet !== sheet &&
      !(row.kind === 'fence' && status === 'existing' && ['sector','zones','water','earthworks','planting','phasing','opportunities'].includes(sheet)) &&
      !(sheet === 'phasing' && status === 'proposed') &&
      !(sheet === 'site' && status === 'existing')
    )
      continue;
    const points = path(row.points, 2);
    if (!points) continue;
    const color = route?.color ?? colors.unknown;
    const width =
      row.kind === 'swale' && scale && isPositive(row.widthM)
        ? (row.widthM / scale.metres) * Math.min(Math.hypot(...scale.x), Math.hypot(...scale.y))
        : 2;
    const screen = row.points.map(([x, y]: Point) => project(x, y)) as Point[];
    const bank = row.kind === 'swale' && width > 2
      ? swaleBankSide(...screen[0], ...screen.at(-1)!, fall) : 0;
    if (row.kind === 'fence') fences.push({ points: row.points.map(([x, y]: Point): NormPoint => [x, y]), status });
    else if (bank) {
      // Water stops in the trench on the uphill side. The dug soil is the bank below it.
      for (const [side, ink] of [[-bank, colors.trench], [bank, color]] as const)
        shapes.push(`<polyline points="${offsetPolyline(screen, side * width / 4).map((p) => p.map((n) => +n.toFixed(2)).join(',')).join(' ')}" ${paint(ink, status, width / 2, 0)} stroke-linejoin="round"/>`);
    } else shapes.push(
      `<polyline points="${points}" ${paint(color, status, width, 0)} stroke-linejoin="round" stroke-linecap="round"/>`,
    );
    record(
      JSON.stringify(['route', route ? row.kind : null]),
      (bank ? 'Swale, bank downhill' : route?.label) ?? 'Uncategorised route',
      color,
      status,
    );
  }

  const gateRows = state.items.filter((row) => row.defId === 'gate' && point(row.x, row.y));
  const gateMark = (gate: Pick<FenceGate, 'x' | 'y' | 'widthM' | 'rot'>, status: Status) => {
    const centre = point(gate.x, gate.y);
    if (!centre || !scale) return;
    const turn = (gate.rot % 360) * Math.PI / 180, c = Math.cos(turn), s = Math.sin(turn);
    const at = ([x, y]: NormPoint) => {
      const u = (x * c - y * s) / scale.metres, v = (x * s + y * c) / scale.metres;
      return [centre[0] + u * scale.x[0] + v * scale.y[0], centre[1] + u * scale.x[1] + v * scale.y[1]].map((n) => +n.toFixed(2));
    };
    const pixel = scale.metres / Math.hypot(...scale.x);
    const { posts, leaves, swings } = halfOpenGate(gate.widthM, 10 * pixel);
    const trace = (points: NormPoint[]) => `<path d="M${points.map((p) => at(p).join(',')).join('L')}"`;
    const ink = status === 'unknown' ? colors.unknown : colors.structures;
    shapes.push(...swings.map((p) => `${trace(p)} ${paint(colors.structures, 'unknown', 0.8, 0)}/>`),
      ...leaves.map((p) => `${trace(p)} ${paint(colors.structures, status, 2.4, 0)}/>`),
      ...posts.map((p) => { const [x, y] = at(p); return `<circle cx="${x}" cy="${y}" r="2.4" fill="${ink}"/>`; }));
  };
  const fenced = fenceDrawing(fences, gateRows.map((row) => ({ x: row.x, y: row.y, status: statusOf(row.status), rot: row.rot,
    wM: isPositive(row.wM) ? row.wM : ELEMENTS_BY_ID.gate.wM })), { imgW, imgH, mPerPx: scale?.metres ?? 0 });
  for (const run of fenced.runs) {
    const points = path(run.points, 2);
    if (points) shapes.push(`<polyline points="${points}" ${paint(colors.structures, statusOf(run.status), 2, 0)} stroke-linejoin="round" stroke-linecap="round"/>`);
  }
  for (const gate of fenced.gates.filter((g) => g.inferred)) {
    gateMark(gate, statusOf(gate.status));
    // Nobody saved this gate. Explain the symbol without adding it to the drawing's totals.
    legend.set('gap', { label: 'Gate, check on site', color: colors.structures, count: 0, proposed: 0, recorded: 0 });
  }
  const onFence = new Set(fenced.gates.filter((g) => !g.inferred).map((g) => `${g.x},${g.y}`));

  for (const row of state.items) {
    const def = lookup<DesignElementDef>(ELEMENTS_BY_ID, row.defId);
    const status = statusOf(row.status);
    if (
      sheet !== 'whole' &&
      !(def && itemOnSheet(sheet, def)) &&
      !(sheet === 'phasing' && status === 'proposed') &&
      !(sheet === 'opportunities' && status === 'existing' && def?.category === 'water') &&
      !(sheet === 'site' && status === 'existing') &&
      !(row.defId === 'gate' && onFence.has(`${row.x},${row.y}`))
    )
      continue;
    const centre = point(row.x, row.y);
    if (!centre) continue;
    const category =
      def?.category === 'earthworks'
        ? sheet === 'water'
          ? 'water'
          : sheet === 'planting'
            ? 'planting'
            : 'earthworks'
        : def
          ? CATEGORY_STEP[def.category]
          : 'unknown';
    const color = colors[category];
    const ink = paint(color, status, 1.2, 0.34);
    if (def?.id === 'gate' && scale) {
      const placed = fenced.gates.find((g) => !g.inferred && g.x === row.x && g.y === row.y);
      gateMark(placed ?? { x: row.x, y: row.y, widthM: isPositive(row.wM) ? row.wM : def.wM, rot: Number.isFinite(row.rot) ? row.rot : 0 }, status);
    } else if (def && scale) {
      const w = (isPositive(row.wM) ? row.wM : def.wM) / scale.metres;
      const h = (isPositive(row.hM) ? row.hM : def.hM) / scale.metres;
      const oval = canBeOval(def) && w !== h;
      const angle =
        (def.shape === 'rect' || oval) && typeof row.rot === 'number' && Number.isFinite(row.rot)
          ? ((row.rot % 360) * Math.PI) / 180
          : 0;
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const [a, b] = scale.x,
        [d, e] = scale.y;
      const matrix = [a * c + d * s, b * c + e * s, d * c - a * s, e * c - b * s, ...centre];
      const geometry =
        oval
          ? `<ellipse rx="${w / 2}" ry="${h / 2}"`
          : def.shape === 'circle'
          ? `<circle r="${w / 2}"`
          : `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}"`;
      shapes.push(
        `${geometry} transform="matrix(${matrix.join(' ')})" ${ink} vector-effect="non-scaling-stroke"/>`,
      );
    } else {
      shapes.push(`<circle cx="${centre[0]}" cy="${centre[1]}" r="3" ${ink}/>`);
    }
    record(JSON.stringify(['item', def?.id ?? null]), def?.name ?? 'Uncatalogued item', color, status);
  }

  return { svg: [...shapes, ...boundaries].join(''), legend: [...legend.values()], count };
}
