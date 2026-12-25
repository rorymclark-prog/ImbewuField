// What each of the nine maps says about a scene: a title, a sentence or two, and
// figures worked out from the design. Nothing is invented: a figure the data does
// not hold is left out.

import { ELEMENTS_BY_ID, ZONE_KEY } from '../design-elements';
import { statedTankCapacityLitres } from '../water-system';
import { roofHarvestLitres, WATER_SHEET_ROOF_RUNOFF_COEFFICIENT } from '../roof-runoff';
import { lineLength } from './plan';
import { compass } from './tour';
import type { Basis, Fact, SimArea, SimMapId, SimObject, SimPlan, SimPoint, SimScene, SimView } from './types';

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Words for the map controls, panel and side profile. Kept together so they can be translated. */
export const MAP_STRINGS = {
  group: 'Maps',
  allOff: 'All off',
  others: 'Maps that are on',
  labels: {
    base: 'Base', sector: 'Sectors', zones: 'Zones', water: 'Water', earthworks: 'Earthworks', planting: 'Planting',
    structures: 'Structures', whole: 'Whole design', phasing: 'Build order',
  } as Record<SimMapId, string>,
  on: (name: string) => `${name} map on.`,
  off: (name: string) => `${name} map off.`,
  none: 'All maps off.',
  plants: 'Plants',
  irrigate: 'Run the irrigation',
  legend: 'Key',
  movedTime: (when: string) => `Time moved to ${when} so the new work shows.`,
  profile: {
    title: 'Side view: a cut from A to B',
    a: 'A (top)', b: 'B (bottom)',
    fall: 'Fall', slope: 'Slope', length: 'Length',
    metres: (v: string) => `${v} m`,
    slopeValue: (pct: string, deg: string) => `${pct}% (${deg} degrees)`,
    fromSite: 'From the slope recorded for this site.',
    example: 'Example slope. Not measured on this site.',
    fromContours: (source: string) => `From contour lines: ${source}.`,
    check: 'Check levels on site before digging.',
    exaggerated: (n: string) => `Heights drawn ${n} times taller than lengths.`,
    trueScale: 'Heights and lengths drawn to the same scale.',
    symbols: 'Depths, heights of buildings and tree shapes are drawings, not measurements. Dashed: planned, not built yet.',
    contour: (h: string) => `${h} m`,
    describe: (len: string, fall: string, pct: string, names: string) =>
      `Side view from A to B, ${len} metres long, falling ${fall} metres, a slope of ${pct} percent.${names ? ` It crosses: ${names}.` : ''}`,
    kinds: { swale: 'Swale', pond: 'Pond', basin: 'Basin', building: 'Building', tree: 'Tree' },
  },
};

const n = (v: number, places = 0) => {
  const f = 10 ** places;
  return String(Math.round(v * f) / f);
};
const many = (count: number, one: string, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;
const fact = (text: string, basis: Basis, source: string): Fact => ({ text, basis, source });
const monthSpan = (months: number[]) => (!months.length ? '' : months.length === 1 ? MONTH_NAMES[months[0] - 1] : `${MONTH_NAMES[months[0] - 1]} to ${MONTH_NAMES[months[months.length - 1] - 1]}`);
const DESIGN = 'The design';

const isPoint = (o: SimObject): o is SimPoint => o.type === 'point';
const isArea = (o: SimObject): o is SimArea => o.type === 'area';
const onMap = (scene: SimScene, map: SimMapId) => scene.objects.filter(o => o.maps.includes(map));
const plainName = (o: SimObject) => (o.type === 'point' ? ELEMENTS_BY_ID[o.defId]?.name ?? o.name : o.name);
const footprint = (o: SimPoint) => (ELEMENTS_BY_ID[o.defId]?.shape === 'circle' ? Math.PI / 4 : 1) * o.wM * o.dM;
const length = (objects: SimObject[], kinds: string[]) => objects.reduce((sum, o) => sum + (o.type === 'line' && kinds.includes(o.kind) ? lineLength(o.pts) : 0), 0);

/** The maps that show new work, so that they have nothing to draw while the time still stands at "Today". */
const NEW_WORK_MAPS: SimMapId[] = ['water', 'earthworks', 'planting', 'structures', 'whole', 'phasing'];

/**
 * The month a map should open at. Undefined when the time can stay where it is: something on the
 * map has already been started, or the map only shows the site as it stands.
 */
export function monthForMap(map: SimMapId, scene: SimScene, starts: Record<string, { start: number }>, month: number, buildEnd: number): number | undefined {
  if (!NEW_WORK_MAPS.includes(map)) return undefined;
  const fresh = scene.objects.filter(o => !o.existing && o.maps.includes(map));
  if (!fresh.length || fresh.some(o => !starts[o.id] || month > starts[o.id].start)) return undefined;
  return map === 'planting' || map === 'whole' ? Math.max(buildEnd, 60) : buildEnd;
}

export const monthOfDay = (dayOfYear: number) => new Date(Date.UTC(2001, 0, dayOfYear)).getUTCMonth() + 1;

/** Height of the sun above the horizon at midday, in degrees, and the side of the sky it is on. */
export function middaySun(latDeg: number, dayOfYear: number): { heightDeg: number; side: 'north' | 'south' } {
  const RAD = Math.PI / 180;
  // Same declination formula as sunPosition in components/sim/engine-sectors.ts.
  const dec = -23.44 * RAD * Math.cos(((dayOfYear + 10) / 365.25) * Math.PI * 2);
  const lat = latDeg * RAD;
  const el = Math.asin(Math.min(1, Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec)));
  return { heightDeg: el / RAD, side: lat < dec ? 'north' : 'south' };
}

export function pointInRing(x: number, z: number, ring: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** "Mango Tree (2), Raised Bed" from a list of things. */
function tally(objects: SimObject[]): string {
  const counts = new Map<string, number>();
  for (const o of objects) counts.set(plainName(o), (counts.get(plainName(o)) ?? 0) + 1);
  return [...counts].map(([name, count]) => (count > 1 ? `${name} (${count})` : name)).join(', ');
}

export interface MapFacts { title: string; text: string; facts: Fact[]; empty?: string }
type MapView = Pick<SimView, 'dayOfYear'>;
type Builder = (scene: SimScene, plan: SimPlan, view: MapView) => MapFacts;

const plotArea = (scene: SimScene) => scene.objects.filter(isArea).find(o => o.kind === 'boundary');

const BUILDERS: Record<SimMapId, Builder> = {
  base: scene => {
    const facts: Fact[] = [];
    const plot = plotArea(scene);
    if (plot) facts.push(fact(`The plot is ${n(plot.areaM2)} m².`, 'design', 'Boundary drawn on the design'));
    const deg = Math.atan(scene.slopePct / 100) * 180 / Math.PI;
    facts.push(fact(scene.slopePct > 0
      ? `The ground falls ${compass(scene.aspectDeg)} at ${n(scene.slopePct, 1)}% (${n(deg, 1)} degrees).`
      : 'The ground is taken to be flat.', scene.slopeBasis, 'Slope held for this site'));
    facts.push(scene.contours?.lines.length
      ? fact(`Contour lines every ${n(scene.contours.intervalM, 2)} m.`, 'site-report', scene.contours.source)
      : fact('No contour lines are held for this site. One even slope is drawn.', scene.slopeBasis, 'Slope held for this site'));
    const there = scene.objects.filter(o => o.existing && o.kind !== 'boundary');
    if (there.length) facts.push(fact(`Already there: ${tally(there)}.`, 'design', DESIGN));
    return {
      title: 'Base map', text: 'The site as it is now: the edge of the plot, what already stands on it and the lie of the ground.', facts,
      ...(!plot && !there.length ? { empty: 'No plot boundary or existing features are drawn on this design yet. Draw them in the design studio, Existing site step.' } : {}),
    };
  },

  sector: scene => {
    const facts: Fact[] = scene.winds.map(w => fact(
      `${w.name}: from the ${compass(w.fromDeg)}${w.months.length ? `, ${monthSpan(w.months)}` : ''}.`, w.basis, w.note));
    if (scene.fire) facts.push(fact(`Fire is most likely from the ${compass(scene.fire.fromDeg)}${scene.fire.months.length ? `, ${monthSpan(scene.fire.months)}` : ''}.`, scene.fire.basis, scene.fire.note));
    for (const [name, day] of [['June', 172], ['December', 355]] as const) {
      const sun = middaySun(scene.latDeg, day);
      facts.push(fact(`Midday sun on 21 ${name}: ${n(sun.heightDeg)} degrees up, in the ${sun.side}.`, 'computed', 'Worked out from the latitude of the site'));
    }
    return {
      title: 'Sector map', text: 'What comes onto the site from outside: sun, wind and fire. Plan shelter and clear ground on the sides they come from.', facts,
      ...(!scene.winds.length && !scene.fire ? { empty: 'No wind or fire direction is recorded for this site. Record them on site and add them to the design.' } : {}),
    };
  },

  zones: scene => {
    const points = scene.objects.filter(isPoint);
    const facts = [...scene.effortZones].sort((a, b) => a.zone - b.zone).map(z => {
      const key = ZONE_KEY[z.zone];
      const inside = points.filter(p => pointInRing(p.x, p.z, z.ring));
      const label = z.name && z.name !== key?.label ? `${key?.label ?? ''}, ${z.name}` : z.name;
      return fact(`Zone ${z.zone} (${label}): ${n(z.areaM2)} m². ${inside.length ? `Inside it: ${tally(inside)}.` : 'No items are placed inside it.'}${key ? ` Zone ${z.zone} means: ${key.desc.split(' — ').join(': ')}.` : ''}`, 'design', DESIGN);
    });
    return {
      title: 'Zone map', text: 'Zones show how often a place is visited. Put what needs daily care closest to the door.', facts,
      ...(!facts.length ? { empty: 'No zones are drawn on this design yet. Draw them in the design studio, Zones step.' } : {}),
    };
  },

  water: (scene, _plan, view) => {
    const items = onMap(scene, 'water');
    const facts: Fact[] = [];
    const tanks = items.filter(isPoint).filter(o => o.kind === 'tank');
    if (tanks.length) {
      const sizes = tanks.map(t => { const def = ELEMENTS_BY_ID[t.defId]; return def ? statedTankCapacityLitres(def) : null; });
      const known = sizes.filter((v): v is number => v !== null);
      const litres = known.reduce((a, b) => a + b, 0);
      const unsized = tanks.length - known.length;
      facts.push(fact(`${many(tanks.length, 'water tank')}.${known.length ? ` ${unsized ? `${many(known.length, 'tank')} with a stated size hold${known.length === 1 ? 's' : ''}` : 'Together they hold'} ${n(litres)} litres.` : ''}${unsized ? ` ${many(unsized, 'tank')} ${unsized === 1 ? 'has' : 'have'} no stated size.` : ''}`, 'design', 'Tank sizes named in the design'));
    }
    const pipe = length(items, ['pipe']), drip = length(items, ['drip']), grey = length(items, ['greywater']);
    if (pipe) facts.push(fact(`${n(pipe, 1)} m of water pipe.`, 'computed', 'Measured along the drawn lines'));
    if (drip) facts.push(fact(`${n(drip, 1)} m of drip line.`, 'computed', 'Measured along the drawn lines'));
    if (grey) facts.push(fact(`${n(grey, 1)} m of greywater line.`, 'computed', 'Measured along the drawn lines'));
    const others = items.filter(isPoint).filter(o => o.kind !== 'tank');
    if (others.length) facts.push(fact(`Also: ${tally(others)}.`, 'design', DESIGN));
    const roof = scene.objects.filter(isArea).filter(o => o.kind === 'house').reduce((a, o) => a + o.areaM2, 0);
    if (roof && scene.monthlyRainMm.length === 12) {
      const month = monthOfDay(view.dayOfYear);
      const rain = scene.monthlyRainMm[month - 1];
      const litres = roofHarvestLitres(roof, rain, WATER_SHEET_ROOF_RUNOFF_COEFFICIENT);
      facts.push(fact(`Buildings cover ${n(roof)} m². If all of it is roof with gutters, ${MONTH_NAMES[month - 1]} rain (${n(rain)} mm) gives about ${n(Math.round(litres / 100) * 100)} litres.`, 'computed',
        `Assumes ${n(WATER_SHEET_ROOF_RUNOFF_COEFFICIENT * 100)}% of the rain on the roof is caught. Flat floor area is used as roof area.`));
    }
    return {
      title: 'Water map', text: 'Where water is caught, stored and sent. Run the irrigation to follow it through the pipes.', facts,
      ...(!items.some(o => o.kind !== 'house') ? { empty: 'No tanks, pipes or drip lines are on this design yet. Add them in the design studio, Water step.' } : {}),
    };
  },

  earthworks: scene => {
    const items = onMap(scene, 'earthworks');
    const facts: Fact[] = [];
    const swale = length(items, ['swale']);
    if (swale) facts.push(fact(`${n(swale, 1)} m of swale.`, 'computed', 'Measured along the drawn lines'));
    for (const [kinds, one, more] of [[['basin', 'half_moon'], 'basin', 'basins'], [['pond', 'dam'], 'pond', 'ponds']] as const) {
      const found = items.filter(isPoint).filter(o => (kinds as readonly string[]).includes(o.kind));
      if (found.length) facts.push(fact(`${many(found.length, one, more)}, ${n(found.reduce((a, o) => a + footprint(o), 0), 1)} m² of ground in all.`, 'computed', 'From the sizes on the design'));
    }
    const rest = items.filter(o => o.kind !== 'swale' && !['basin', 'half_moon', 'pond', 'dam'].includes(o.kind));
    if (rest.length) facts.push(fact(`Also: ${tally(rest)}.`, 'design', DESIGN));
    return {
      title: 'Earthworks map', text: 'Shaping the ground to slow rain and let it soak in. Mark swales on the contour and check levels before digging.', facts,
      ...(!items.length ? { empty: 'No swales, basins or ponds are on this design yet. Add them in the design studio, Water step.' } : {}),
    };
  },

  planting: (scene, _plan, view) => {
    const items = onMap(scene, 'planting');
    const facts: Fact[] = [];
    const points = items.filter(isPoint);
    if (points.length) facts.push(fact(`Plants and beds: ${tally(points)}.`, 'design', DESIGN));
    const areas = new Map<string, number[]>();
    for (const o of items) {
      if (o.type === 'area') areas.set(o.name, [...(areas.get(o.name) ?? []), o.areaM2]);
      if (o.type === 'line') facts.push(fact(`${o.name}: ${n(lineLength(o.pts), 1)} m.`, 'computed', 'Measured along the drawn line'));
    }
    for (const [name, sizes] of areas) {
      const total = n(sizes.reduce((x, y) => x + y, 0));
      facts.push(fact(sizes.length > 1 ? `${name}: ${sizes.length} areas, ${total} m² in all.` : `${name}: ${total} m².`, 'design', DESIGN));
    }
    const trees = items.filter(isPoint).filter(o => o.tree);
    const bare = trees.filter(o => o.tree!.deciduous);
    if (bare.length) facts.push(fact(`${many(bare.length, 'plant')} ${bare.length === 1 ? 'loses its' : 'lose their'} leaves in winter: ${tally(bare)}.`, 'example-assumption', 'Tree figures, lib/sim/tree-facts.ts'));
    const month = monthOfDay(view.dayOfYear);
    if (trees.some(o => o.tree!.fruitMonths.length)) {
      const fruit = trees.filter(o => o.tree!.fruitMonths.includes(month));
      facts.push(fact(fruit.length
        ? `Picking season in ${MONTH_NAMES[month - 1]}, once the trees are old enough: ${tally(fruit)}.`
        : `No recorded picking season falls in ${MONTH_NAMES[month - 1]}.`, 'regional-assumption', 'Picking months, lib/perennial-harvest.ts'));
    }
    return {
      title: 'Planting map', text: 'Trees, beds and other plants. Move the time slider to see them grow and the time of year to see the seasons.', facts,
      ...(!items.length ? { empty: 'No trees or beds are on this design yet. Add them in the design studio, Planting step.' } : {}),
    };
  },

  structures: scene => {
    const items = onMap(scene, 'structures');
    const rows = new Map<string, number>();
    for (const o of items) {
      const size = o.type === 'point' ? `${n(o.wM, 1)} by ${n(o.dM, 1)} m` : o.type === 'area' ? `${n(o.areaM2)} m²` : `${n(lineLength(o.pts), 1)} m long`;
      const text = `${plainName(o)}: ${size}`;
      rows.set(text, (rows.get(text) ?? 0) + 1);
    }
    const facts = [...rows].map(([text, c]) => fact(`${text}${c > 1 ? ` (${c} of these)` : ''}.`, 'design', DESIGN));
    return {
      title: 'Structures map', text: 'Buildings, animal housing, paths and fences, with the ground each one takes up.', facts,
      ...(!items.length ? { empty: 'No buildings, paths or fences are on this design yet. Add them in the design studio, Structures step.' } : {}),
    };
  },

  whole: (scene, plan) => {
    const items = onMap(scene, 'whole').filter(o => o.kind !== 'boundary');
    const facts: Fact[] = [];
    const plot = plotArea(scene);
    if (plot) facts.push(fact(`The plot is ${n(plot.areaM2)} m².`, 'design', 'Boundary drawn on the design'));
    if (items.length) {
      const old = items.filter(o => o.existing).length;
      facts.push(fact(`${many(items.length, 'thing')} on the design: ${old} already there, ${items.length - old} new.`, 'design', DESIGN));
    }
    const trees = items.filter(o => o.type === 'point' && o.tree).length;
    if (trees) facts.push(fact(`${many(trees, 'tree and banana plant', 'trees and banana plants')}.`, 'design', DESIGN));
    const days = plan.stages.reduce((a, s) => a + s.labourDays, 0);
    if (days) facts.push(fact(`About ${many(Number(n(days)), 'day')} of work for one person to build the new parts.`, 'example-assumption', 'Work rates in the plan'));
    return {
      title: 'Whole design', text: 'Everything together: what is there now and what the plan adds.', facts,
      ...(!items.length ? { empty: 'Nothing is drawn on this design yet. Start in the design studio.' } : {}),
    };
  },

  phasing: (_scene, plan) => {
    const facts = plan.stages.filter(s => s.id !== 'today').map((s, i) => fact(
      `${i + 1}. ${s.title}: starts in month ${s.startMonth}, takes ${many(s.months, 'month')}, ${many(Number(n(s.labourDays, 1)), 'day')} of work.`, 'example-assumption', 'Order from the design; times from example work rates'));
    return {
      title: 'Build order', text: 'The order to build in. Water and earth shaping come first, so that plants have water when they go in.', facts,
      ...(!facts.length ? { empty: 'Nothing new is planned: everything on this design is marked as already there.' } : {}),
    };
  },
};

export function mapFacts(map: SimMapId, scene: SimScene, plan: SimPlan, view: MapView): MapFacts {
  return BUILDERS[map](scene, plan, view);
}
