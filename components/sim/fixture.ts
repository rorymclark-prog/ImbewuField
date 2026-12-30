// A made-up site with one of everything, for testing the engine. None of it is real data.
import type { SimMapId, SimObject, SimPoint, SimScene, SimTree, StageId } from '../../lib/sim/types';

type P = [number, number];
const tree = (form: SimTree['form'], h: number, w: number, years: number, extra: Partial<SimTree> = {}): SimTree =>
  ({ matureHeightM: h, matureWidthM: w, yearsToMature: years, deciduous: false, form, fruitMonths: [], firstCropYear: 3, ...extra });
const STAGE_MAPS: Record<StageId, SimMapId[]> = { today: ['base'], earthworks: ['earthworks'], water: ['water'], access: ['structures'], structures: ['structures'], trees: ['planting'], beds: ['planting'] };
const mapsOf = (stage: StageId, kind: string): SimMapId[] =>
  [...STAGE_MAPS[stage], ...(kind === 'swale' ? ['water' as const] : kind === 'house' ? ['structures' as const] : []), ...(stage === 'today' ? [] : ['phasing' as const]), 'whole'];
const point = (id: string, kind: string, x: number, z: number, wM: number, dM: number, stage: StageId, extra: Partial<SimPoint> = {}): SimPoint =>
  ({ type: 'point', id, name: id.replace(/-/g, ' '), kind, defId: kind, x, z, wM, dM, rotDeg: 0, stage, existing: stage === 'today', maps: mapsOf(stage, kind), ...extra });
const area = (id: string, kind: string, ring: P[], stage: StageId, crop?: string): SimObject =>
  ({ type: 'area', id, name: id.replace(/-/g, ' '), kind, ring, areaM2: 40, stage, existing: stage === 'today', maps: mapsOf(stage, kind), ...(crop ? { crop } : {}) });
const line = (id: string, kind: string, pts: P[], widthM: number, stage: StageId): SimObject =>
  ({ type: 'line', id, name: id.replace(/-/g, ' '), kind, pts, widthM, stage, existing: stage === 'today', maps: mapsOf(stage, kind) });
const rect = (x: number, z: number, w: number, d: number): P[] => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];

export function fixtureScene(): SimScene {
  const objects: SimObject[] = [
    area('plot', 'boundary', [[-24, -18], [24, -18], [24, 18], [-24, 18]], 'today'),
    area('house', 'house', [[-6, -14], [8, -14], [8, -8], [2, -8], [2, -4], [-6, -4]], 'today'),
    area('driveway', 'driveway', [[9, -18], [12, -18], [12, -8], [9, -8]], 'today'),
    area('lawn', 'lawn', rect(13, -2, 6, 5), 'access'),
    area('maize', 'staple', rect(-16, -11, 9, 8), 'today', 'maize'),
    area('orchard', 'orchard', rect(12, 11, 18, 10), 'trees'),
    line('fence', 'fence', [[-24, -18], [24, -18], [24, 18], [-24, 18], [-24, -18]], 0.1, 'access'),
    line('path', 'path', [[-2, -4], [-2, 3], [-14, 3]], 1, 'access'),
    line('swale-upper', 'swale', [[-20, 1], [0, 1.3], [20, 1]], 1, 'earthworks'),
    line('swale-lower', 'swale', [[-20, 9], [2, 9.3]], 1, 'earthworks'),
    line('pipe', 'pipe', [[9, -11], [4, -2], [-9, -2]], 0.06, 'water'),
    line('greywater', 'greywater', [[-4, -4], [-7, 2], [-9, 6]], 0.1, 'water'),
    line('windbreak', 'windbreak', [[-22.5, -16], [-22.5, 2], [-22.5, 15]], 2, 'trees'),
    line('drip', 'drip', [[-13, 4.5], [-6, 4.5]], 0.03, 'water'),
    point('tank-a', 'tank', 10, -9.5, 2, 2, 'water', { defId: 'jojo_5000' }),
    point('tank-b', 'tank', -7.5, -13, 1.2, 1.2, 'water', { defId: 'jojo_2500' }),
    point('pond', 'pond', 19, 4.5, 5, 4, 'earthworks'),
    point('basin-grey', 'basin', -9.4, 6.8, 1.8, 1.8, 'earthworks', { defId: 'greywater_basin' }),
    point('half-moon', 'half_moon', -18, 13, 2.4, 1.6, 'earthworks'),
    point('berm', 'berm', 18, 12, 6, 1, 'earthworks'),
    point('shed', 'shed', -20, -4, 3.5, 2.5, 'structures'),
    point('tunnel', 'tunnel', 18, -12, 5, 8, 'structures', { defId: 'greenhouse_tunnel' }),
    point('shade-house', 'shade_house', 18.5, -3, 5, 4, 'structures'),
    point('nursery', 'nursery', 8, -1.5, 2.4, 1.6, 'structures', { defId: 'nursery_table' }),
    point('coop', 'coop', -18, 5.5, 3, 2, 'structures', { defId: 'chicken_coop' }),
    point('kraal', 'kraal', -12, 13.5, 6, 5, 'structures'),
    point('compost', 'compost', -10.5, -5, 2.4, 1.2, 'structures', { defId: 'compost_bay' }),
    point('beehive', 'beehive', 22, 16, 0.5, 0.5, 'structures'),
    point('solar', 'solar', 5, -16, 2, 1.2, 'structures'),
    point('washline', 'washline', -10, -15, 4, 1, 'structures'),
    point('bench', 'bench', 0, -1.5, 1.6, 0.5, 'structures'),
    point('sign', 'sign', 7, -16.5, 0.8, 0.1, 'structures'),
    point('mystery-thing', 'box', 4.5, -1.5, 1.2, 1, 'structures'),
    ...[0, 1, 2, 3].map((i) => point(`bed-${i + 1}`, 'bed', -12.5 + i * 2.4, 5, 1.2, 3.6, 'beds', { defId: i === 3 ? 'keyhole_bed' : 'veg_bed' })),
    point('banana', 'banana', -5.5, 7.6, 3, 3, 'trees', { defId: 'banana_circle' }),
  ];
  const kinds: [string, SimTree][] = [
    ['mango', tree('round', 8, 8, 12, { fruitMonths: [12, 1, 2], fruitColor: '#e8a21d' })],
    ['avocado', tree('round', 7, 6, 10, { fruitMonths: [4, 5, 6], fruitColor: '#2f4a1f' })],
    ['citrus', tree('round', 3.5, 3, 6, { fruitMonths: [6, 7, 8], fruitColor: '#f08c14' })],
    ['moringa', tree('upright', 5, 3, 3)],
    ['marula', tree('flat', 7, 8, 12, { deciduous: true })],
    ['palm', tree('palm', 6, 4, 10)],
    ['peach', tree('round', 3.5, 3.5, 5, { deciduous: true, fruitMonths: [12], fruitColor: '#e8705a' })],
    ['pawpaw', tree('upright', 3.5, 2, 2, { fruitMonths: [1, 2, 3, 4], fruitColor: '#e9a52b' })],
  ];
  const spots: P[] = [[-16, 15], [-4, 14], [6, 12.5], [14, 12], [20, 8], [-3, 5.5], [2, 5], [8, 5.5], [13, 5], [-20, 10], [2, 14.5], [10, 15.5], [18, 16], [16, 2.5], [-6, 11.5], [21, -16]];
  spots.forEach(([x, z], i) => { const [name, t] = kinds[i % kinds.length]; objects.push(point(`${name}-${i}`, 'tree', x, z, t.matureWidthM, t.matureWidthM, 'trees', { defId: `tree_${name}`, tree: t })); });
  return {
    siteId: 'fixture', name: 'Test farm (made up)', latDeg: -28, widthM: 56, depthM: 44, slopePct: 9, aspectDeg: 180, slopeBasis: 'example-assumption', objects,
    effortZones: ([[1, 12], [2, 26], [3, 44]] as P[]).map(([zone, w]) => ({ id: `zone-${zone}`, zone, name: `Zone ${zone}`, ring: rect(0, 0, w, w * 0.78), areaM2: w * w * 0.78 })),
    monthlyRainMm: [129, 100, 85, 49, 18, 14, 16, 19, 39, 70, 112, 119],
    winds: [{ id: 'summer', name: 'Summer wind', fromDeg: 45, months: [11, 12, 1], basis: 'regional-assumption', note: '' }, { id: 'berg', name: 'Berg wind', fromDeg: 315, months: [6, 7, 8], basis: 'regional-assumption', note: '' }],
    fire: { fromDeg: 315, months: [6, 7, 8], basis: 'regional-assumption', note: '' },
  };
}
