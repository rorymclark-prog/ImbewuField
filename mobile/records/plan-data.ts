type Dict = Record<string, unknown>;
export type Point = readonly [number, number];
export type PlanFeature = {
  key: string;
  type: 'point' | 'line' | 'polygon';
  paths: Point[][];
  label: string;
  category: string;
  status?: 'existing' | 'proposed';
  note?: string;
  measurement?: string;
};
export type Plan = {
  key: string;
  title: string;
  source: 'Garden plan' | 'Mapped features';
  updatedAt: number;
  features: PlanFeature[];
  summary?: string;
  frame?: readonly [number, number];
};

const object = (value: unknown): Dict | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Dict) : undefined;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const time = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : Date.parse(text(value)) || 0;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: unknown): value is number => finite(value) && value > 0;
const words = (value: string) => value.replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase());

function readStore(value: unknown): Dict {
  if (typeof value !== 'string') return {};
  const parsed: unknown = JSON.parse(value);
  const store = object(parsed);
  if (!store) throw new Error('Invalid garden plan document');
  return store;
}

function coordinate(raw: unknown, geographic: boolean): Point | null {
  if (!Array.isArray(raw)) return null;
  const [x, y] = raw;
  if (!finite(x) || !finite(y)) return null;
  if (geographic && (Math.abs(x) > 180 || Math.abs(y) > 90)) return null;
  return [x, y];
}

function path(raw: unknown, minimum: number, geographic = false): Point[] | null {
  if (!Array.isArray(raw) || raw.length < minimum) return null;
  const points = raw.map((value) => coordinate(value, geographic));
  return points.every((point) => point !== null) ? points : null;
}

function geometry(raw: unknown, feature: Omit<PlanFeature, 'type' | 'paths'>): PlanFeature[] {
  const shape = object(raw);
  if (!shape) return [];
  const { coordinates } = shape;
  const multipart = (parts: unknown, type: string) =>
    list(parts).flatMap((part, index) =>
      geometry({ type, coordinates: part }, { ...feature, key: `${feature.key}/${index}` }),
    );
  switch (shape.type) {
    case 'Point': {
      const point = coordinate(coordinates, true);
      return point ? [{ ...feature, type: 'point', paths: [[point]] }] : [];
    }
    case 'LineString': {
      const points = path(coordinates, 2, true);
      return points ? [{ ...feature, type: 'line', paths: [points] }] : [];
    }
    case 'Polygon': {
      const rings = list(coordinates).map((ring) => path(ring, 4, true));
      return rings.length &&
        rings.every((ring) => ring && ring[0][0] === ring.at(-1)?.[0] && ring[0][1] === ring.at(-1)?.[1])
        ? [{ ...feature, type: 'polygon', paths: rings as Point[][] }]
        : [];
    }
    case 'MultiPoint':
      return multipart(coordinates, 'Point');
    case 'MultiLineString':
      return multipart(coordinates, 'LineString');
    case 'MultiPolygon':
      return multipart(coordinates, 'Polygon');
    case 'GeometryCollection':
      return list(shape.geometries).flatMap((part, index) =>
        geometry(part, { ...feature, key: `${feature.key}/${index}` }),
      );
    default:
      return [];
  }
}

function canvasFeatures(state: Dict) {
  const features: PlanFeature[] = [];
  for (const [index, raw] of list(state.zones).entries()) {
    const row = object(raw);
    if (!row) continue;
    const points = path(row.points, 3);
    const feature = text(row.feature);
    if (
      !points ||
      (!feature && (!Number.isInteger(row.zone) || Number(row.zone) < 0 || Number(row.zone) > 5))
    )
      continue;
    const category = feature ? words(feature) : `Zone ${row.zone}`;
    features.push({
      key: `area-${index}`,
      type: 'polygon',
      paths: [points],
      category,
      label: text(row.name) || category,
      status:
        row.status === 'existing' || row.status === 'proposed'
          ? row.status
          : feature
            ? 'existing'
            : 'proposed',
    });
  }
  for (const [index, raw] of list(state.lines).entries()) {
    const row = object(raw);
    if (!row) continue;
    const points = path(row.points, 2);
    const kind = text(row.kind);
    if (!points || !kind) continue;
    const category = words(kind);
    features.push({
      key: `line-${index}`,
      type: 'line',
      paths: [points],
      category,
      label: text(row.name) || category,
      status: row.status === 'existing' ? 'existing' : 'proposed',
      measurement: positive(row.widthM) ? `${row.widthM} m wide` : undefined,
    });
  }
  for (const [index, raw] of list(state.items).entries()) {
    const row = object(raw);
    if (!row) continue;
    const point = coordinate([row.x, row.y], false);
    const definition = text(row.defId);
    if (!point || !definition) continue;
    features.push({
      key: `item-${index}`,
      type: 'point',
      paths: [[point]],
      category: words(definition),
      label: text(row.label) || words(definition),
      status: row.status === 'existing' ? 'existing' : 'proposed',
      note: text(row.note) || undefined,
      measurement: positive(row.wM) && positive(row.hM) ? `${row.wM} × ${row.hM} m` : undefined,
    });
  }
  return features;
}

function mappedFeatures(state: Dict, siteId: string): PlanFeature[] {
  return list(state.layers).flatMap((raw, index) => {
    const layer = object(raw);
    if (!layer || layer.siteId !== siteId) return [];
    const category = words(text(layer.layerType)) || 'Site feature';
    return geometry(layer.geometry, {
      key: `layer-${index}`,
      label: text(layer.name) || category,
      category,
      note: text(layer.notes) || undefined,
      measurement: positive(layer.areaM2) ? text(layer.areaLabel) || undefined : undefined,
    });
  });
}

function siteTitles(raw: unknown) {
  const places = object(raw);
  const deleted = object(places?.deleted);
  const names = new Map<string, { name: string; updatedAt: number }>();
  for (const rawPlace of list(places?.places)) {
    const place = object(rawPlace);
    if (!place) continue;
    const id = text(place.id);
    const name = text(place.name);
    const updatedAt = time(place.updatedAt ?? place.savedAt);
    if ((id && time(deleted?.[id]) > updatedAt) || !name) continue;
    if (finite(place.lat) && finite(place.lon) && Math.abs(place.lat) <= 90 && Math.abs(place.lon) <= 180) {
      const siteId = `site:${place.lat.toFixed(5)},${place.lon.toFixed(5)}`;
      if (!names.has(siteId) || names.get(siteId)!.updatedAt < updatedAt)
        names.set(siteId, { name, updatedAt });
    }
  }
  return names;
}

export function readPlans(
  canvasJson: unknown,
  designJson: unknown,
  deletionDoc: unknown,
  placesDoc: unknown,
): Plan[] {
  const deleted = object(object(deletionDoc)?.sites);
  const titles = siteTitles(placesDoc);
  const plans: Plan[] = [];
  for (const source of ['Garden plan', 'Mapped features'] as const) {
    for (const [siteId, raw] of Object.entries(
      readStore(source === 'Garden plan' ? canvasJson : designJson),
    )) {
      const state = object(raw);
      if (!state || state.siteId !== siteId || siteId === 'site:unselected') continue;
      const updatedAt = time(state.updatedAt);
      if (finite(deleted?.[siteId]) && deleted[siteId] > updatedAt) continue;
      const frame = object(state.frame);
      const canvas = source === 'Garden plan';
      if (canvas && (!positive(frame?.imgW) || !positive(frame?.imgH))) continue;
      const features = canvas ? canvasFeatures(state) : mappedFeatures(state, siteId);
      const plan = object(state.generatedPlan);
      const summary = !canvas && plan?.siteId === siteId ? text(plan.summary) || undefined : undefined;
      if (!features.length && !summary) continue;
      const title =
        titles.get(siteId)?.name ||
        (/^site:-?\d+\.\d{5},-?\d+\.\d{5}$/.test(siteId) ? siteId.slice(5).replace(',', ', ') : siteId);
      plans.push({
        key: `${source}/${siteId}`,
        title,
        source,
        updatedAt,
        features,
        summary,
        frame: canvas ? [frame!.imgW as number, frame!.imgH as number] : undefined,
      });
    }
  }
  return plans.sort((a, b) => b.updatedAt - a.updatedAt);
}

type Plot = { features: PlanFeature[]; width: number; height: number };
export function plotPlan(plan: Plan): Plot | null {
  if (!plan.features.length) return null;
  const frame = plan.frame;
  const project = ([x, y]: Point): Point => {
    if (frame) return [x * frame[0], y * frame[1]];
    const sine = Math.max(-0.9999, Math.min(0.9999, Math.sin((y * Math.PI) / 180)));
    // Web Mercator with equal units on both axes to preserve the mapped plan's aspect ratio.
    return [(x * Math.PI) / 180, -Math.log((1 + sine) / (1 - sine)) / 2];
  };
  let minX = frame ? 0 : Infinity;
  let minY = frame ? 0 : Infinity;
  let maxX = frame ? frame[0] : -Infinity;
  let maxY = frame ? frame[1] : -Infinity;
  const projected = plan.features.map((feature) => ({
    ...feature,
    paths: feature.paths.map((points) =>
      points.map((point) => {
        const [x, y] = project(point);
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
        return [x, y] as Point;
      }),
    ),
  }));
  const span = Math.max(maxX - minX, maxY - minY);
  if (!Number.isFinite(span)) return null;
  // A single uniform scale fits any frame into the canvas without moving the saved points.
  const scale = span > 0 ? 320 / span : 1;
  const width = Math.max(100, (maxX - minX) * scale + 36);
  const height = Math.max(100, (maxY - minY) * scale + 36);
  const dx = (width - (maxX - minX) * scale) / 2;
  const dy = (height - (maxY - minY) * scale) / 2;
  return {
    width,
    height,
    features: projected.map((feature) => ({
      ...feature,
      paths: feature.paths.map((points) =>
        points.map(([x, y]) => [(x - minX) * scale + dx, (y - minY) * scale + dy]),
      ),
    })),
  };
}
