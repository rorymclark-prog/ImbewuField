// Turns a saved design into a scene in metres: x east, z south, origin at the frame centre.
// Works from any DesignCanvasState. Nothing here knows about the sample farm.

import {
  activeBaseMPerPx, ringAreaOf, scaledMPerPx, statusOf,
  type DesignCanvasState, type ElementStatus, type GroundFeatureKind, type LineShape,
} from '../design-canvas';
import { itemLayerKeys, lineLayerKeys, zoneLayerKey } from '../design-layer-membership';
import { ELEMENTS_BY_ID, ZONE_DEFS, type DesignLayerKey } from '../design-elements';
import { resolveRegion } from '../regional-wind';
import { COMPASS16_BEARING, type LocalWindObservation } from '../local-wind';
import { treeInfo } from './tree-facts';
import type { Basis, SimMapId, SimObject, SimScene, SimWind, SimZone, StageId } from './types';

export const SIM_KINDS = [
  'tank', 'borehole', 'tap', 'trough', 'pump', 'diverter', 'outlet', 'water',
  'bed', 'staple', 'veg_garden', 'planting', 'pollinator', 'tree', 'banana', 'hedge', 'windbreak', 'orchard',
  'compost', 'worm_farm', 'shed', 'tunnel', 'shade_house', 'nursery', 'coop', 'kraal', 'pen', 'hutch', 'beehive',
  'playground', 'stall', 'bench', 'sign', 'solar', 'washline', 'shade_sail', 'biodigester', 'structure',
  'pond', 'dam', 'basin', 'half_moon', 'berm', 'terrace', 'terrace_bank', 'vetiver', 'swale', 'cleared',
  'fence', 'gate', 'path', 'pipe', 'drip', 'greywater', 'house', 'driveway', 'patio', 'lawn', 'boundary', 'box',
] as const;
export type SimKind = (typeof SIM_KINDS)[number];

const DEF_KIND: Record<string, SimKind> = {
  jojo_1000: 'tank', jojo_2500: 'tank', jojo_5000: 'tank', jojo_10000: 'tank', rain_barrel: 'tank',
  pond_small: 'pond', duck_pond: 'pond', dam: 'dam', borehole: 'borehole', tap_point: 'tap',
  water_trough: 'trough', water_trough2: 'trough', first_flush: 'diverter', pump_filter: 'pump',
  raised_bed: 'bed', keyhole_bed: 'bed', veg_bed: 'bed', herb_spiral: 'bed',
  banana_circle: 'banana', banana_clump: 'banana',
  tree_basin: 'basin', greywater_basin: 'basin', infiltration_basin: 'basin',
  greywater_outlet: 'outlet', greywater_diverter: 'diverter', half_moon: 'half_moon', berm: 'berm',
  terrace: 'terrace', mulch_bank: 'vetiver', vetiver_row: 'vetiver', spekboom_hedge: 'hedge',
  shed: 'shed', greenhouse_tunnel: 'tunnel', shade_house: 'shade_house', nursery_table: 'nursery',
  chicken_coop: 'coop', chicken_tractor: 'coop', kraal: 'kraal', goat_pen: 'pen', pig_pen: 'pen',
  rabbit_hutch: 'hutch', beehive: 'beehive', compost_bay: 'compost', worm_farm: 'worm_farm',
  playground: 'playground', market_stall: 'stall', bench: 'bench', sign: 'sign', gate: 'gate',
  solar_panel_ground: 'solar', washline: 'washline', shade_sail: 'shade_sail', biodigester: 'biodigester',
  pollinator_strip: 'pollinator', other_water: 'water', other_planting: 'planting', other_structure: 'structure',
};

export function kindOfDef(defId: string): SimKind {
  if (DEF_KIND[defId]) return DEF_KIND[defId];
  return defId.startsWith('tree_') ? 'tree' : 'box';
}

const EARTH: SimKind[] = ['pond', 'dam', 'basin', 'half_moon', 'berm', 'terrace', 'terrace_bank', 'vetiver', 'swale', 'cleared'];
const WATER: SimKind[] = ['tank', 'borehole', 'tap', 'trough', 'pump', 'diverter', 'outlet', 'water', 'pipe', 'drip', 'greywater'];
const ACCESS: SimKind[] = ['fence', 'gate', 'path', 'driveway', 'patio', 'boundary', 'lawn'];
const TREES: SimKind[] = ['tree', 'banana', 'hedge', 'windbreak', 'orchard'];
const BEDS: SimKind[] = ['bed', 'staple', 'veg_garden', 'planting', 'pollinator'];

export function stageOfKind(kind: string): StageId {
  const k = kind as SimKind;
  if (EARTH.includes(k)) return 'earthworks';
  if (WATER.includes(k)) return 'water';
  if (ACCESS.includes(k)) return 'access';
  if (TREES.includes(k)) return 'trees';
  if (BEDS.includes(k)) return 'beds';
  return 'structures';
}

/** Which generated maps a saved shape is drawn on. The layer answer comes from the design studio itself. */
export function mapsOfLayers(layers: DesignLayerKey[], existing: boolean): SimMapId[] {
  const own = layers.flatMap((l): SimMapId[] => l === 'water' || l === 'earthworks' || l === 'planting' || l === 'structures' ? [l]
    : l === 'animals' || l === 'access' ? ['structures'] : l === 'ground' ? ['base'] : []);
  return [...new Set<SimMapId>([...own, ...(existing ? ['base' as const] : ['phasing' as const]), 'whole'])];
}

const FEATURE_NAME: Record<GroundFeatureKind, string> = {
  house: 'House', patio: 'Patio', driveway: 'Driveway', lawn: 'Lawn', veg_garden: 'Vegetable garden',
  orchard: 'Orchard', cleared: 'Cleared ground', boundary: 'Plot boundary', terrace_bank: 'Terrace bank',
  staple_garden: 'Staple crop field',
};
const LINE_NAME: Record<LineShape['kind'], string> = {
  swale: 'Swale', fence: 'Fence', path: 'Path', bedpath: 'Bed path', pipe: 'Water pipe', drip: 'Drip line',
  windbreak: 'Windbreak', greywater: 'Greywater line',
};
/** Drawing widths for the 3D view only. Never shown as a dimension. */
const LINE_WIDTH_M: Record<LineShape['kind'], number> = {
  swale: 1, fence: 0.1, path: 1, bedpath: 0.6, pipe: 0.06, drip: 0.03, windbreak: 2, greywater: 0.1,
};

export interface TracedShape {
  id: string;
  name?: string;
  feature: GroundFeatureKind;
  /** Normalised [0..1] frame coordinates, the same as the design's own shapes. */
  points: Array<[number, number]>;
  status?: ElementStatus;
}

export interface SimSite {
  name: string;
  lat: number;
  lon?: number;
  biome?: string;
  rainfallPattern?: 'winter' | 'summer' | 'year-round';
  /** Twelve values, January first, from the site report. */
  monthlyRainMm?: number[];
  /** Where those rain figures came from, in plain words. */
  rainSource?: string;
  slope?: { slopePct: number; aspectDeg: number; basis: Basis };
  localWind?: LocalWindObservation;
  /** Shapes traced on the map but not held in the design (house, driveway, boundary). */
  extraShapes?: TracedShape[];
}

/** Used only when a site records no slope. An example, not a measurement. */
export const EXAMPLE_SLOPE = { slopePct: 5, aspectDeg: 180, basis: 'example-assumption' as Basis };

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function seasonMonths(season: string): number[] {
  const [a, b] = season.split(',')[0].split(/[–-]/).map(s => MONTH_ABBR.indexOf(s.trim()) + 1);
  if (!a || !b) return [];
  const out = [a];
  for (let m = a; m !== b;) { m = (m % 12) + 1; out.push(m); }
  return out;
}

function patternFromRain(monthly: number[], lat: number): SimSite['rainfallPattern'] {
  if (monthly.length !== 12) return undefined;
  const total = monthly.reduce((a, b) => a + b, 0);
  if (!total) return undefined;
  const octMar = [9, 10, 11, 0, 1, 2].reduce((a, i) => a + monthly[i], 0) / total;
  const warm = lat < 0 ? octMar : 1 - octMar;
  return warm > 0.65 ? 'summer' : warm < 0.35 ? 'winter' : 'year-round';
}

function windsFor(site: SimSite, observation: LocalWindObservation | undefined, monthly: number[]): Pick<SimScene, 'winds' | 'fire'> {
  const region = resolveRegion(site.lat, site.lon, site.biome, site.rainfallPattern ?? patternFromRain(monthly, site.lat));
  const winds: SimWind[] = region.namedWind.map(w => ({
    id: w.id,
    name: (w.title.charAt(0) + w.title.slice(1).toLowerCase()).replace(/\s*[—–]\s*/g, ' with '),
    fromDeg: w.bearingDeg,
    months: seasonMonths(w.season),
    basis: 'regional-assumption',
    note: w.effect,
  }));
  if (observation?.prevailingFrom) {
    winds.unshift({
      id: 'observed', name: 'Everyday wind seen on site', fromDeg: COMPASS16_BEARING[observation.prevailingFrom],
      months: [], basis: 'design', note: 'Observed on site and recorded on the design.',
    });
  }
  const fireMonths = region.fire
    ? winds.find(w => w.id !== 'observed' && w.fromDeg === region.fire!.bearingDeg)?.months ?? []
    : [];
  const fire: SimScene['fire'] = observation?.strongestFrom
    ? { fromDeg: COMPASS16_BEARING[observation.strongestFrom], months: fireMonths, basis: 'design', note: 'Strongest wind observed on site.' }
    : region.fire
      ? { fromDeg: region.fire.bearingDeg, months: fireMonths, basis: 'regional-assumption', note: region.fire.seasonNote }
      : null;
  return { winds, fire };
}

export function buildSimScene(state: DesignCanvasState, site: SimSite): SimScene {
  const mpp = scaledMPerPx(activeBaseMPerPx(state, state.frame.mPerPx), state.scaleFactor);
  const widthM = state.frame.imgW * mpp;
  const depthM = state.frame.imgH * mpp;
  const metres = ([nx, ny]: [number, number]): [number, number] => [(nx - 0.5) * widthM, (ny - 0.5) * depthM];
  const objects: SimObject[] = [];

  const shapes: TracedShape[] = [
    ...(site.extraShapes ?? []),
    // Effort zones have no `feature`: they are advice, not things on the ground.
    ...state.zones.flatMap(z => (z.feature ? [{ id: z.id, name: z.name, feature: z.feature, points: z.points, status: z.status }] : [])),
  ];
  for (const s of shapes) {
    if (s.points.length < 3) continue;
    const ring = s.points.map(metres);
    const kind: SimKind = s.feature === 'staple_garden' ? 'staple' : s.feature;
    const existing = statusOf(s) === 'existing';
    const area = {
      type: 'area' as const, id: s.id, name: s.name ?? FEATURE_NAME[s.feature], kind, ring, areaM2: ringAreaOf(ring),
      existing, stage: existing ? ('today' as const) : stageOfKind(kind),
      maps: mapsOfLayers(s.feature === 'house' ? [zoneLayerKey(s), 'structures'] : [zoneLayerKey(s)], existing),
      // True only when the design itself says existing, not when it is the default.
      statedExisting: s.status === 'existing',
    };
    objects.push(area);
  }

  for (const l of state.lines) {
    if (l.points.length < 2) continue;
    const kind: SimKind = l.kind === 'bedpath' ? 'path' : l.kind;
    const existing = statusOf(l) === 'existing';
    objects.push({
      type: 'line', id: l.id, name: l.name ?? LINE_NAME[l.kind], kind, pts: l.points.map(metres),
      widthM: l.widthM ?? LINE_WIDTH_M[l.kind], existing, stage: existing ? 'today' : stageOfKind(kind),
      maps: mapsOfLayers(lineLayerKeys(l.kind), existing),
    });
  }

  for (const item of state.items) {
    const def = ELEMENTS_BY_ID[item.defId];
    const kind = kindOfDef(item.defId);
    const [x, z] = metres([item.x, item.y]);
    const wM = item.wM ?? def?.wM ?? 1;
    const dM = item.hM ?? def?.hM ?? wM;
    const existing = statusOf(item) === 'existing';
    const grows = kind === 'tree' || kind === 'banana';
    objects.push({
      type: 'point', id: item.id, defId: item.defId, name: item.label ?? def?.name ?? item.defId, kind, x, z, wM, dM,
      rotDeg: item.rot ?? 0, existing, stage: existing ? 'today' : stageOfKind(kind),
      maps: mapsOfLayers(itemLayerKeys(item.defId), existing),
      ...(grows ? { tree: treeInfo(item, def?.wM ?? wM).tree } : {}),
    });
  }

  const effortZones: SimZone[] = state.zones.flatMap(z => {
    if (z.feature || z.points.length < 3) return [];
    const ring = z.points.map(metres);
    return [{ id: z.id, zone: z.zone, name: z.name ?? ZONE_DEFS[z.zone].label, ring, areaM2: ringAreaOf(ring) }];
  });

  const monthlyRainMm = site.monthlyRainMm?.length === 12 ? [...site.monthlyRainMm] : [];
  const slope = site.slope ?? EXAMPLE_SLOPE;
  const scene = {
    rainSource: site.rainSource,
    siteId: state.siteId,
    name: site.name,
    latDeg: site.lat,
    widthM,
    depthM,
    slopePct: slope.slopePct,
    aspectDeg: slope.aspectDeg,
    slopeBasis: slope.basis,
    objects,
    effortZones,
    monthlyRainMm,
    ...windsFor(site, site.localWind ?? state.localWind, monthlyRainMm),
  };
  return scene;
}
