// The colours of the nine maps, shared by the 3D view and the page legend. No three.js here.

import { ZONE_DEFS } from '../design-elements';
import { SECTOR_STYLES } from '../sector-cartography';
import type { SimMapId, SimObject, SimScene, SimWind, StageId } from './types';

/** One accent per map, for its switch. */
export const MAP_COLORS: Record<SimMapId, string> = {
  base: '#8A6D3B', sector: '#E08B24', zones: '#D02A2A', water: '#1F78D1', earthworks: '#A0522D',
  planting: '#2F7A4A', structures: '#5B4A8A', whole: '#26352C', phasing: '#B83280',
};

export const STAGE_COLORS: Record<Exclude<StageId, 'today'>, string> = {
  earthworks: '#E0701B', water: '#1F78D1', access: '#E8E2D0', structures: '#7B44C4', trees: '#2FA84F', beds: '#F2C200',
};
export const STAGE_NAMES: Record<Exclude<StageId, 'today'>, string> = {
  earthworks: 'Earthworks', water: 'Water', access: 'Access', structures: 'Structures', trees: 'Trees', beds: 'Beds',
};

export const INK = {
  contour: '#FFF3C9', boundary: '#FFD447', existing: '#FFFFFF', fall: '#132018', section: '#E2442C',
  storage: '#0B5FA8', pipe: '#1557B0', greywater: '#57B7D9', drip: '#8FD6FF', swale: '#2E86DE', tap: '#0A3D91', overflow: '#38A8F0',
  dug: '#6E2F0C', raised: '#F5C04A', runoff: '#BFE6FF',
  fruit: '#F28C28', indigenous: '#D94F70', otherTree: '#2FB38A', banana: '#C9DB3A', windbreak: '#1C6B52', bed: '#FFD23F', field: '#B58EE0',
  building: '#5B4A8A', access: '#EDE6D2', animals: '#C0553A',
  layerWater: '#2E86DE', layerEarth: '#E0701B', layerPlanting: '#3E9B32', layerStructures: '#7B5FB8',
  summerSun: SECTOR_STYLES['summer-sun'].color, winterSun: SECTOR_STYLES['winter-sun'].color, fire: SECTOR_STYLES.fire.color,
} as const;

export function windColor(w: Pick<SimWind, 'id' | 'name'>): string {
  const t = `${w.id} ${w.name}`.toLowerCase();
  if (/berg/.test(t)) return SECTOR_STYLES['berg-wind'].color;
  if (/cold|front|winter/.test(t)) return SECTOR_STYLES['cold-front-wind'].color;
  return SECTOR_STYLES['summer-cooling-wind'].color;
}

export const zoneColor = (zone: number): string => ZONE_DEFS[(Math.max(0, Math.min(5, Math.round(zone))) as 0 | 1 | 2 | 3 | 4 | 5)].color;

export interface MapKey { color: string; label: string; shape: 'line' | 'fill' | 'dash' | 'dot' | 'arrow' }

/** What sort of thing this is, for colouring. Reads only the saved kind and definition. */
export type MapSort = 'storage' | 'pipe' | 'greywater' | 'drip' | 'swale' | 'tap' | 'berm' | 'basin' | 'pond' | 'terrace'
  | 'fruit' | 'indigenous' | 'otherTree' | 'banana' | 'windbreak' | 'bed' | 'field' | 'orchard' | 'building' | 'access' | 'animals' | 'boundary' | 'other';

const INDIGENOUS = /marula|num_?num|kei|amatungulu|wild_plum|waterberry|monkey_orange|tree_fig_sycamore/;
const SHADE_TREE = /^tree_indigenous$|moringa|sweet_thorn|fever|acacia|pigeon|shade|indigenous_tree|nitrogen/;

export function sortOf(o: SimObject): MapSort {
  const k = o.kind.toLowerCase(), def = o.type === 'point' ? o.defId.toLowerCase() : '', s = `${k} ${def}`;
  if (/banana/.test(s)) return 'banana';
  if (/basin|half_?moon/.test(s)) return 'basin';
  if (k === 'tank' || /jojo|barrel/.test(def) || k === 'trough') return 'storage';
  if (k === 'pond' || k === 'dam') return 'pond';
  if (k === 'pipe') return 'pipe';
  if (k === 'greywater') return 'greywater';
  if (k === 'drip') return 'drip';
  if (k === 'swale') return 'swale';
  if (k === 'tap' || /tap_point/.test(def)) return 'tap';
  if (k === 'terrace' || k === 'terrace_bank') return 'terrace';
  if (k === 'berm' || k === 'vetiver') return 'berm';
  if (k === 'tree') return INDIGENOUS.test(def) ? 'indigenous' : SHADE_TREE.test(def) ? 'otherTree' : 'fruit';
  if (k === 'windbreak' || k === 'hedge') return 'windbreak';
  if (k === 'staple') return 'field';
  if (k === 'bed' || k === 'veg_garden' || k === 'planting' || k === 'pollinator') return 'bed';
  if (k === 'orchard') return 'orchard';
  if (k === 'boundary') return 'boundary';
  if (['fence', 'gate', 'path', 'driveway', 'patio', 'lawn'].includes(k)) return 'access';
  if (['coop', 'kraal', 'pen', 'hutch', 'beehive'].includes(k)) return 'animals';
  if (['house', 'shed', 'tunnel', 'shade_house', 'nursery', 'compost', 'worm_farm', 'playground', 'stall', 'bench', 'sign', 'solar', 'washline', 'shade_sail', 'biodigester', 'structure', 'box'].includes(k)) return 'building';
  return 'other';
}

// A fallback tilt makes the model readable but cannot tell a grower where water goes.
export function showDownhillGuide(scene: SimScene): boolean {
  return scene.slopePct > 0 && scene.slopeBasis !== 'example-assumption' && !scene.directionUnconfirmed;
}

export function mapKeys(map: SimMapId, scene: SimScene): MapKey[] {
  const out: MapKey[] = [];
  const add = (when: boolean, color: string, label: string, shape: MapKey['shape']) => { if (when) out.push({ color, label, shape }); };
  const on = scene.objects.filter((o) => o.maps.includes(map));
  const has = (...sorts: MapSort[]) => on.some((o) => sorts.includes(sortOf(o)));
  if (map === 'base') {
    add(scene.slopePct > 0 || !!scene.contours, INK.contour, scene.contours ? 'Contour lines' : 'Contour lines (from the slope)', 'line');
    add(showDownhillGuide(scene), INK.fall, 'Way the ground falls', 'arrow');
    add(scene.objects.some((o) => o.kind === 'boundary'), INK.boundary, 'Plot boundary', 'line');
    add(scene.objects.some((o) => o.existing && o.kind !== 'boundary'), INK.existing, 'Already there', 'line');
    add(true, INK.section, 'Side profile A to B', 'dash');
  } else if (map === 'sector') {
    add(true, INK.summerSun, 'Summer sun', 'line');
    add(true, INK.winterSun, 'Winter sun', 'dash');
    for (const w of scene.winds) add(true, windColor(w), w.name, 'fill');
    add(!!scene.fire, INK.fire, 'Fire', 'fill');
  } else if (map === 'zones') {
    const seen = new Set<number>();
    for (const z of [...scene.effortZones].sort((a, b) => a.zone - b.zone)) {
      if (seen.has(z.zone)) continue;
      seen.add(z.zone);
      add(true, zoneColor(z.zone), `Zone ${z.zone}: ${ZONE_DEFS[z.zone as 0 | 1 | 2 | 3 | 4 | 5]?.label ?? z.name}`, 'fill');
    }
  } else if (map === 'water') {
    add(has('storage'), INK.storage, 'Water storage', 'line');
    add(has('pond'), INK.swale, 'Pond', 'fill');
    add(has('pipe'), INK.pipe, 'Water pipe', 'line');
    add(has('greywater'), INK.greywater, 'Greywater line', 'dash');
    add(has('drip'), INK.drip, 'Drip line', 'dash');
    add(has('swale'), INK.swale, 'Swale', 'fill');
    add(has('tap'), INK.tap, 'Tap', 'dot');
    add(showDownhillGuide(scene) && has('storage', 'swale', 'pond'), INK.overflow, 'Possible downhill flow', 'arrow');
  } else if (map === 'earthworks') {
    add(has('swale', 'basin', 'pond'), INK.dug, 'Dug ground', 'fill');
    add(has('swale', 'basin', 'berm', 'terrace'), INK.raised, 'Raised ground', 'fill');
    add(has('swale') && showDownhillGuide(scene), INK.runoff, 'Possible run-off', 'arrow');
  } else if (map === 'planting') {
    add(has('fruit'), INK.fruit, 'Fruit and nut trees', 'fill');
    add(has('indigenous'), INK.indigenous, 'Indigenous fruit', 'fill');
    add(has('otherTree'), INK.otherTree, 'Shade and other trees', 'fill');
    add(has('banana'), INK.banana, 'Bananas', 'fill');
    add(has('windbreak'), INK.windbreak, 'Windbreaks and hedges', 'line');
    add(has('bed'), INK.bed, 'Beds', 'line');
    add(has('field'), INK.field, 'Staple crops', 'fill');
    add(has('orchard'), INK.fruit, 'Orchard', 'dash');
  } else if (map === 'structures') {
    add(has('building', 'storage', 'other', 'basin', 'pond'), INK.building, 'Buildings and structures', 'line');
    add(has('animals'), INK.animals, 'Animals', 'line');
    add(has('access'), INK.access, 'Paths, fences and driveway', 'line');
  } else if (map === 'whole') {
    add(has('storage', 'pipe', 'greywater', 'drip', 'tap'), INK.layerWater, 'Water', 'line');
    add(has('swale', 'berm', 'basin', 'pond', 'terrace'), INK.layerEarth, 'Earthworks', 'line');
    add(has('fruit', 'indigenous', 'otherTree', 'banana', 'windbreak', 'bed', 'field', 'orchard'), INK.layerPlanting, 'Planting', 'line');
    add(has('building', 'animals', 'access'), INK.layerStructures, 'Structures', 'line');
  } else if (map === 'phasing') {
    for (const stage of Object.keys(STAGE_COLORS) as Array<Exclude<StageId, 'today'>>) {
      add(scene.objects.some((o) => !o.existing && o.stage === stage), STAGE_COLORS[stage], STAGE_NAMES[stage], 'fill');
    }
  }
  return out;
}
