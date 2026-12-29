// The simulation for the person's own saved design. Nothing is invented: what the site
// does not record stays empty and is listed in `missing` in plain words.

import type { FeatureCollection } from 'geojson';
import { contentCountOf, loadCanvasState, projectorForFrame, type DesignCanvasState } from '../design-canvas';
import { designSiteIdFromLocation, loadDesignStudioState, mergeFarmShapesIntoDesignState, type DesignLayer } from '../design-studio';
import { readLocalFarmShapes } from '../map-sync';
import { getLastSite, isValidLocationData } from '../last-site';
import { loadPlaces, type SavedPlace } from '../saved-places';
import { getSampleMapSite, getSampleWorkspace } from '../sample-mode';
import { loadCropPlan, type CropPlanState } from '../crop-plan';
import { withLocalRainfallSeason } from '../rainfall-season';
import type { SheetContourResult } from '../sheet-contours';
import type { LocationData } from '../types';
import { REPORT_MAP_TYPES } from '../report-map-selection';
import { buildSimScene, EXAMPLE_SLOPE, type SimSite, type TracedShape } from './scene';
import { buildSimPlan, type PlanOptions } from './plan';
import { buildSimTour } from './tour';
import { DEMO_MONTHLY_RAIN_MM, DEMO_RAIN_SOURCE } from './demo';
import { getSimulationSite } from './own-link';
import type { SimContours, SimMapId, SimScene } from './types';

/** ?map= from the address bar. Anything that is not one of the nine maps is ignored. */
export function initialMapsFromParam(value: string | null | undefined): SimMapId[] {
  const found = REPORT_MAP_TYPES.find(t => t.key === value);
  return found ? [found.key] : [];
}

export interface OwnSiteShapes {
  shapes: TracedShape[];
  /** A driveway traced on the map as a line, in frame coordinates. */
  drivewayLine?: Array<[number, number]>;
}

export interface OwnSimulationInput {
  state: DesignCanvasState;
  location?: LocationData | null;
  savedPlace?: SavedPlace | null;
  tracedShapes?: TracedShape[];
  drivewayLine?: Array<[number, number]>;
  cropPlan?: CropPlanState | null;
  /** Rain already recorded for this site when there is no site report (the sample farm). */
  recordedRain?: { monthlyMm: number[]; source: string };
}

const COORDINATES = /-?\d{1,3}[.,]\d{3,}/;
/** A place name, unless it is only coordinates. Those stay private. */
const safeName = (name: string | undefined) => (name && !COORDINATES.test(name) ? name.trim() : '') || 'Your site';

const RAIN_SOURCES: Record<string, string> = { 'nasa-power': 'NASA POWER', 'open-meteo': 'Open-Meteo' };

export function buildOwnSimulation({ state, location, savedPlace, tracedShapes = [], drivewayLine, cropPlan, recordedRain }: OwnSimulationInput) {
  const missing: string[] = [];
  const held = new Set<string>(state.zones.flatMap(z => (z.feature ? [z.feature] : [])));
  const seen = new Set<string>();
  const extraShapes = tracedShapes.filter(s => {
    const key = JSON.stringify(s.points.map(p => p.map(v => v.toFixed(5))));
    if (held.has(s.feature) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // A driveway traced as a line has no area, so it is shown as a path. The saved design is not changed.
  let drawn = state;
  if (drivewayLine && drivewayLine.length > 1 && !held.has('driveway')) {
    const near = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.005;
    const copied = state.lines.some(l => l.kind === 'path' && l.points.length > 1
      && near(l.points[0], drivewayLine[0]) && near(l.points[l.points.length - 1], drivewayLine[drivewayLine.length - 1]));
    if (!copied) drawn = { ...state, lines: [...state.lines, { id: 'traced-driveway', kind: 'path', name: 'Driveway', points: drivewayLine, status: 'existing' }] };
  }

  const reportRain = location?.rainfall?.monthly;
  const fromReport = reportRain?.length === 12 && reportRain.every(Number.isFinite);
  const monthlyRainMm = fromReport ? reportRain : recordedRain?.monthlyMm;
  const rainSource = fromReport
    ? `Monthly rainfall from your site report${location?.rainfall.rainfallSource ? ` (${RAIN_SOURCES[location.rainfall.rainfallSource] ?? location.rainfall.rainfallSource})` : ''}`
    : recordedRain?.source;
  if (!monthlyRainMm) missing.push('Monthly rainfall is not recorded, so no rain figures are shown. Open this site on the map while online to get its site report, then open the design again.');

  const elevation = location?.elevation;
  const slope: SimSite['slope'] = elevation && Number.isFinite(elevation.slopePct) && Number.isFinite(elevation.aspectDeg)
    ? { slopePct: elevation.slopePct, aspectDeg: elevation.aspectDeg, basis: 'site-report' }
    : undefined;
  if (!slope) missing.push(`The slope is not recorded. The picture uses an example slope of ${EXAMPLE_SLOPE.slopePct} percent facing south. Get the site report, or check the slope on the ground.`);
  else if (elevation?.directionConfidence === 'unconfirmed') missing.push('The direction of the slope is not confirmed. Check on the ground which way water runs.');

  const biome = location?.biome?.name || savedPlace?.biome || undefined;
  if (!biome) missing.push('The vegetation type is not recorded, so winds are a rough guess for the area. Get the site report.');
  if (!(state.localWind?.prevailingFrom || state.localWind?.strongestFrom)) missing.push('No wind seen on site is recorded. Add it on the Sector step of the design.');

  const has = (feature: string) => held.has(feature) || extraShapes.some(s => s.feature === feature);
  if (!has('boundary')) missing.push('No plot boundary is traced. Trace it on the map or on the Base step of the design.');
  if (!has('house')) missing.push('No house or roof is traced, so no roof water can be worked out. Trace it on the map or in the design.');

  const site: SimSite = {
    name: safeName(savedPlace?.name),
    lat: location?.lat ?? savedPlace?.lat ?? state.frame.centerLat,
    lon: location?.lon ?? savedPlace?.lon ?? state.frame.centerLng,
    biome,
    rainfallPattern: location?.rainfall?.pattern ?? location?.biome?.rainfallPattern,
    monthlyRainMm,
    rainSource,
    slope,
    extraShapes,
  };
  // The simulator needs no site id, and only a rough latitude for the sun, so no exact position goes with it.
  const full = buildSimScene(drawn, site);
  const scene: SimScene = { ...full, directionUnconfirmed: elevation?.directionConfidence === 'unconfirmed', siteId: 'own-design', latDeg: Math.round(full.latDeg * 10) / 10 };
  const planOptions: PlanOptions = cropPlan?.plantings?.length ? { cropPlan } : {};
  const plan = buildSimPlan(scene, planOptions);
  const tour = buildSimTour(scene, plan);
  return { scene, plan, tour, planOptions, missing };
}

export const isEmptyDesign = (state: DesignCanvasState) => contentCountOf(state) === 0;

/** Real contour lines in the scene's metres, or nothing when there are none to show. */
export function ownContours(result: SheetContourResult, scene: Pick<SimScene, 'widthM' | 'depthM'>): SimContours | undefined {
  if (result.status !== 'ok' || !result.lines.length) return undefined;
  return {
    intervalM: result.intervalM,
    lines: result.lines.map(l => ({
      elevM: l.elevM,
      pts: l.points.map(([x, y]): [number, number] => [(x - 0.5) * scene.widthM, (y - 0.5) * scene.depthM]),
    })),
    source: 'Mapbox terrain heights. Indicative only, not a survey.',
  };
}

type Ring = number[][];
function outline(geometry: DesignLayer['geometry'] | undefined): { area: Ring; line: Ring } {
  if (geometry?.type === 'Polygon') return { area: geometry.coordinates[0] ?? [], line: [] };
  if (geometry?.type === 'MultiPolygon') return { area: geometry.coordinates[0]?.[0] ?? [], line: [] };
  if (geometry?.type === 'LineString') return { area: [], line: geometry.coordinates };
  if (geometry?.type === 'MultiLineString') return { area: [], line: geometry.coordinates[0] ?? [] };
  return { area: [], line: [] };
}

/** The boundary, house and driveway traced on the map, chosen the way the design studio chooses them. */
export function tracedShapesFromMap(shapes: FeatureCollection | null, state: DesignCanvasState, lat: number, lon: number): OwnSiteShapes {
  const near = mergeFarmShapesIntoDesignState(shapes, loadDesignStudioState(state.siteId), state.siteId).layers.filter(l => {
    const { area, line } = outline(l.geometry);
    const c = area[0] ?? line[0];
    return !!c && Math.abs(c[1] - lat) < 0.02 && Math.abs(c[0] - lon) < 0.02;
  });
  const pick = (...types: string[]) => near.find(l => types.includes(l.layerType) && l.approved) ?? near.find(l => types.includes(l.layerType));
  const boundary = pick('property_boundary')
    ?? (getSampleWorkspace() === 'rivier-uitsig' ? undefined
      : near.filter(l => l.layerType !== 'water_body' && outline(l.geometry).area.length >= 3).sort((a, b) => b.areaM2 - a.areaM2)[0]);
  const project = projectorForFrame(state.frame);
  const points = (ring: Ring) => {
    const out = ring.map(c => project([c[0], c[1]]));
    const [a, b] = [out[0], out[out.length - 1]];
    return out.length > 1 && a[0] === b[0] && a[1] === b[1] ? out.slice(0, -1) : out;
  };
  const found: TracedShape[] = [];
  let drivewayLine: Array<[number, number]> | undefined;
  const drive = pick('access');
  for (const [layer, feature] of [[boundary, 'boundary'], [pick('roof', 'structure'), 'house'], [drive, 'driveway']] as const) {
    if (!layer) continue;
    const { area, line } = outline(layer.geometry);
    if (area.length >= 3) found.push({ id: `traced-${feature}`, feature, status: 'existing', points: points(area) });
    else if (feature === 'driveway' && line.length > 1) drivewayLine = line.map(c => project([c[0], c[1]]));
  }
  return { shapes: found, drivewayLine };
}

/** The same cache the design studio writes after it analyses a site. */
function cachedLocation(siteId: string, lat: number, lon: number): LocationData | null {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(`imbewu_loc_v7_${lat.toFixed(5)}_${lon.toFixed(5)}`) ?? 'null');
    if (isValidLocationData(parsed)) return withLocalRainfallSeason(parsed);
  } catch { /* fall through to the last analysed site */ }
  const last = getLastSite()?.locationData;
  return last && designSiteIdFromLocation(last) === siteId ? last : null;
}

function coordinatesOf(siteId: string): [number, number] | null {
  const m = /^site:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(siteId);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** The saved design to simulate, with what this device knows about its site. Browser only. */
export function loadOwnDesign(): (OwnSimulationInput & { siteId: string }) | null {
  const places = loadPlaces();
  const chosen = getSimulationSite();
  const last = getLastSite()?.locationData;
  const sample = getSampleMapSite();
  const candidates = chosen ? [chosen] : [
    ...(sample ? [designSiteIdFromLocation(sample)] : []),
    ...(last ? [designSiteIdFromLocation(last)] : []),
    ...[...places].sort((a, b) => b.savedAt.localeCompare(a.savedAt)).map(p => designSiteIdFromLocation(p)),
  ];
  const saved = candidates.map(siteId => ({ siteId, state: loadCanvasState(siteId) })).filter(c => c.state);
  const hit = saved.find(c => !isEmptyDesign(c.state!)) ?? saved[0];
  if (!hit?.state) return null;
  const { siteId, state } = hit;
  const [lat, lon] = coordinatesOf(siteId) ?? [state.frame.centerLat, state.frame.centerLng];
  const workspace = getSampleWorkspace();
  const location = workspace === 'rivier-uitsig' ? null : cachedLocation(siteId, lat, lon);
  const traced = tracedShapesFromMap(readLocalFarmShapes(), state, lat, lon);
  return {
    siteId,
    state,
    location,
    savedPlace: places.find(p => designSiteIdFromLocation(p) === siteId) ?? null,
    tracedShapes: traced.shapes,
    drivewayLine: traced.drivewayLine,
    cropPlan: loadCropPlan(),
    ...(workspace === 'ubhejane' ? { recordedRain: { monthlyMm: DEMO_MONTHLY_RAIN_MM, source: DEMO_RAIN_SOURCE } } : {}),
  };
}
