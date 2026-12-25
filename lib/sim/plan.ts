// Stages of work, labour, spend and a ten year estimate for a scene.
// Prices come from lib/price-book. Work rates, wages and tree crops are examples
// the officer can change; every one of them is listed in `assumptions`.

import { costForAreaLine, costForItem, costForLine, type CostLine } from '../price-book';
import { DEFAULT_CASHFLOW_SETTINGS, estimatedYieldKg, harvestMonthForCrop, type CropPlanState } from '../crop-plan';
import { cropByKey } from '../crop-catalog';
import { DEFAULT_CROP_PRICES } from '../crop-prices';
import { ELEMENTS_BY_ID } from '../design-elements';
import { statedTankCapacityLitres } from '../water-system';
import { treeInfo } from './tree-facts';
import { stageOfKind } from './scene';
import type { Fact, SimMonth, SimObject, SimPlan, SimScene, SimStage, StageId } from './types';

/** Work done by one person in one day. Every value is an example assumption. */
export const LABOUR_RATES = {
  swale: { perDay: 5, unit: 'm', label: 'hand-dug swale' },
  fence: { perDay: 10, unit: 'm', label: 'fence' },
  path: { perDay: 8, unit: 'm', label: 'path' },
  pipe: { perDay: 15, unit: 'm', label: 'pipe or greywater line' },
  drip: { perDay: 60, unit: 'm', label: 'drip line' },
  windbreak: { perDay: 10, unit: 'm', label: 'windbreak row' },
  bed: { perDay: 6, unit: 'm²', label: 'vegetable bed' },
  area: { perDay: 25, unit: 'm²', label: 'ground preparation' },
  earth: { perDay: 2, unit: 'm²', label: 'pond, basin or bank' },
  tree: { perDay: 6, unit: 'plants', label: 'trees planted' },
  tank: { perDay: 0.5, unit: 'tanks', label: 'tank stand and fitting' },
  structure: { perDay: 4, unit: 'm²', label: 'building a structure' },
  unit: { perDay: 1, unit: 'item', label: 'other items' },
} as const;
export type LabourKey = keyof typeof LABOUR_RATES;

export interface PlanOptions {
  crewSize?: number;
  dayRateRand?: number;
  workDaysPerMonth?: number;
  /** Calendar month (1-12) of the first month of work. */
  startMonth?: number;
  rates?: Partial<Record<LabourKey, number>>;
  /** The farm's own crop plan. Without it no bed harvest is counted. */
  cropPlan?: CropPlanState;
  /** Extra assumptions the caller wants listed with the plan. */
  notes?: Fact[];
}

export const DEFAULT_PLAN_OPTIONS = { crewSize: 3, dayRateRand: 250, workDaysPerMonth: 20, startMonth: 9 };
export const PLAN_MONTHS = 120;
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const STAGE_ORDER: StageId[] = ['earthworks', 'water', 'access', 'structures', 'trees', 'beds'];
export const STAGE_TITLES: Record<StageId, string> = {
  today: 'Your site today', earthworks: 'Earthworks', water: 'Water', access: 'Paths and fences',
  structures: 'Structures', trees: 'Trees', beds: 'Garden beds',
};

interface Priced {
  qty: number; unit: string; labour: LabourKey; line: CostLine | null;
  /** 'installed': the price already pays for the work. 'labour': pure work, costed at the day rate. */
  covers: 'materials' | 'installed' | 'labour';
}

export function lineLength(pts: Array<[number, number]>): number {
  return pts.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
}

const STRUCTURE_PRICE: Record<string, string> = { tunnel: 'tunnel', shed: 'shed', shade_house: 'nursery', nursery: 'nursery' };

function priceOf(o: SimObject): Priced {
  if (o.type === 'line') {
    const qty = lineLength(o.pts);
    const m = (labour: LabourKey, kind: string, covers: Priced['covers']): Priced =>
      ({ qty, unit: 'm', labour, covers, line: costForLine(kind, qty) });
    if (o.kind === 'swale') return m('swale', 'swale', 'labour');
    if (o.kind === 'fence') return m('fence', 'fence', 'installed');
    if (o.kind === 'path') return m('path', 'path', 'installed');
    if (o.kind === 'pipe' || o.kind === 'greywater') return m('pipe', 'pipe', 'installed');
    if (o.kind === 'windbreak') return m('windbreak', 'windbreak', 'installed');
    return m('drip', 'drip', 'materials');
  }
  if (o.type === 'area') {
    const paved = o.kind === 'driveway' || o.kind === 'patio';
    return {
      qty: o.areaM2, unit: 'm²', labour: o.kind === 'veg_garden' ? 'bed' : 'area', covers: paved ? 'installed' : 'materials',
      line: paved ? costForAreaLine(o.kind, o.areaM2) : o.kind === 'veg_garden' ? costForItem('veg_bed', o.areaM2, 1) : null,
    };
  }
  const def = ELEMENTS_BY_ID[o.defId];
  const round = def?.shape === 'circle';
  const area = (round ? Math.PI / 4 : 1) * o.wM * o.dM;
  const one = (labour: LabourKey, line: CostLine | null, covers: Priced['covers'] = 'materials'): Priced =>
    ({ qty: 1, unit: 'item', labour, line, covers });
  const per = (labour: LabourKey, line: CostLine | null, covers: Priced['covers'] = 'materials'): Priced =>
    ({ qty: area, unit: 'm²', labour, line, covers });
  if (o.kind === 'tank') {
    const litres = def ? statedTankCapacityLitres(def) : null;
    return one('tank', litres && litres >= 2000 ? costForItem('tank', o.wM, o.dM, litres) : null, 'installed');
  }
  if (o.defId === 'banana_circle') return one('unit', costForItem('banana_circle', o.wM, o.dM));
  if (o.defId === 'herb_spiral') return one('unit', costForItem('herb_spiral', o.wM, o.dM));
  if (o.kind === 'bed') return per('bed', costForItem('veg_bed', area, 1));
  if (o.kind === 'tree') {
    const type = o.defId === 'tree_avocado' ? 'avo_tree'
      : ['tree_citrus', 'tree_orange', 'tree_lemon', 'tree_grapefruit'].includes(o.defId) ? 'citrus_tree'
        : o.defId === 'tree_natal_plum' || o.defId === 'tree_moringa' ? 'shrub' : 'fruit_tree';
    return one('tree', costForItem(type, o.wM, o.dM));
  }
  if (o.kind === 'banana') return one('tree', null);
  if (o.kind === 'compost') return one('unit', costForItem('compost_bay', o.wM, o.dM), 'installed');
  if (o.kind === 'coop') return one('unit', costForItem('coop', o.wM, o.dM), 'installed');
  if (o.kind === 'beehive') return one('unit', costForItem('beehive', o.wM, o.dM));
  if (o.kind === 'borehole') return one('unit', costForItem('borehole', o.wM, o.dM), 'installed');
  if (o.kind === 'biodigester') return one('unit', costForItem('biogas', o.wM, o.dM), 'installed');
  if (o.kind === 'pond') return per('earth', costForItem('pond', area, 1), 'installed');
  if (o.kind === 'dam') return per('earth', costForAreaLine('waterbody', area), 'installed');
  if (STRUCTURE_PRICE[o.kind]) return per('structure', costForItem(STRUCTURE_PRICE[o.kind], o.wM, o.dM));
  if (['basin', 'half_moon', 'berm', 'terrace', 'vetiver'].includes(o.kind)) return per('earth', null);
  return one('unit', null);
}

/** Splits a whole number over n months so the parts add back exactly. */
function spread(total: number, n: number): number[] {
  const base = Math.floor(total / n);
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? total - base * (n - 1) : base));
}
const tenth = (v: number) => Math.round(v * 10) / 10;

export function buildSimPlan(scene: SimScene, opts: PlanOptions = {}): SimPlan {
  const { crewSize, dayRateRand, workDaysPerMonth, startMonth } = { ...DEFAULT_PLAN_OPTIONS, ...stripUndefined(opts) };
  const rate = (k: LabourKey) => {
    const v = opts.rates?.[k];
    return v && v > 0 ? v : LABOUR_RATES[k].perDay;
  };
  const stages: SimStage[] = [];
  const unpriced: string[] = [];
  const usedRates = new Set<LabourKey>();
  const included = new Set<string>();

  const today = scene.objects.filter(o => o.existing);
  stages.push({ id: 'today', title: STAGE_TITLES.today, startMonth: 0, months: 0, objectIds: today.map(o => o.id), labourDays: 0, materialCost: 0, labourCost: 0, lines: [] });

  let next = 1;
  for (const id of STAGE_ORDER) {
    const objects = scene.objects.filter(o => !o.existing && stageOfKind(o.kind) === id);
    if (!objects.length) continue;
    const rows = new Map<string, { label: string; qty: number; unit: string; labourDays: number; cost: number }>();
    let material = 0; let wages = 0; let days = 0;
    for (const o of objects) {
      const p = priceOf(o);
      usedRates.add(p.labour);
      // Pure work is rounded first, so the cost is exactly the days shown times the day rate.
      const d = p.covers === 'labour' ? tenth(p.qty / rate(p.labour)) : p.qty / rate(p.labour);
      const price = p.line?.zar ?? 0;
      if (!p.line) unpriced.push(o.name);
      const bundled = !!p.line && p.covers === 'installed';
      if (bundled) included.add(o.kind);
      const mat = p.covers === 'labour' ? 0 : price;
      const lab = bundled ? 0 : Math.round(d * dayRateRand);
      material += mat; wages += lab; days += d;
      const plain = o.type === 'point' ? ELEMENTS_BY_ID[o.defId]?.name ?? o.name : o.name;
      const label = bundled ? `${plain} (price includes the work)` : plain;
      const row = rows.get(label) ?? { label, qty: 0, unit: p.unit, labourDays: 0, cost: 0 };
      row.qty += p.qty; row.labourDays += d; row.cost += mat + lab;
      rows.set(label, row);
    }
    const labourDays = tenth(days);
    const months = Math.max(1, Math.ceil(labourDays / (crewSize * workDaysPerMonth)));
    stages.push({
      id, title: STAGE_TITLES[id], startMonth: next, months, objectIds: objects.map(o => o.id), labourDays,
      materialCost: material, labourCost: wages,
      lines: [...rows.values()].map(r => ({ ...r, qty: tenth(r.qty), labourDays: tenth(r.labourDays) })),
    });
    next += months;
  }

  const rows: SimMonth[] = Array.from({ length: PLAN_MONTHS }, (_, i) => ({ month: i + 1, labourDays: 0, spend: 0, harvestLow: 0, harvestHigh: 0, balanceLow: 0, balanceHigh: 0 }));
  for (const s of stages) {
    if (!s.months) continue;
    const spend = spread(s.materialCost + s.labourCost, s.months);
    const work = spread(Math.round(s.labourDays * 10), s.months);
    for (let i = 0; i < s.months && s.startMonth - 1 + i < PLAN_MONTHS; i++) {
      rows[s.startMonth - 1 + i].spend += spend[i];
      rows[s.startMonth - 1 + i].labourDays = tenth(rows[s.startMonth - 1 + i].labourDays + work[i] / 10);
    }
  }

  const assumptions: Fact[] = [];
  const say = (text: string, basis: Fact['basis'], source: string) => assumptions.push({ text, basis, source });
  const kept = 1 - DEFAULT_CASHFLOW_SETTINGS.lossPercent / 100;
  const calendar = (month: number) => ((startMonth - 1 + month - 1) % 12) + 1;
  const readyMonth = (o: SimObject) => {
    if (o.existing) return 1;
    const s = stages.find(st => st.objectIds.includes(o.id));
    return s ? s.startMonth + s.months : 1;
  };
  const add = (month: number, low: number, high: number) => { rows[month - 1].harvestLow += low; rows[month - 1].harvestHigh += high; };

  // Beds: only what the farm's own crop plan says is sown.
  let bedPlantings = 0;
  for (const p of opts.cropPlan?.plantings ?? []) {
    const bed = scene.objects.find(o => o.id === p.bedId);
    const crop = cropByKey(p.cropKey);
    const price = DEFAULT_CROP_PRICES[p.cropKey];
    if (!bed || bed.type !== 'point' || !crop || !price) continue;
    const kg = estimatedYieldKg(p, bed.wM * bed.dM);
    if (!kg) continue;
    bedPlantings += 1;
    const harvest = harvestMonthForCrop(p.sowMonth, crop);
    const grow = Math.max(1, Math.ceil(crop.daysToHarvest / 30));
    for (let m = readyMonth(bed) + grow; m <= PLAN_MONTHS; m++) {
      if (calendar(m) === harvest) add(m, kg * 0.5 * kept * price.wholesalePerKg, kg * kept * price.retailPerKg);
    }
  }

  // Trees and bananas: from the first crop year, rising to full bearing.
  const species = new Map<string, string>();
  for (const o of scene.objects) {
    if (o.type !== 'point' || !o.tree || o.existing || o.tree.firstCropYear === null) continue;
    const info = treeInfo({ defId: o.defId, wM: o.wM }, o.wM);
    const { kg, rand, product } = info.example;
    const first = o.tree.firstCropYear;
    const months = o.tree.fruitMonths.length ? o.tree.fruitMonths : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    const name = ELEMENTS_BY_ID[o.defId]?.name ?? o.name;
    if (!kg[1]) {
      species.set(o.defId, `${name}: no crop figures recorded, so no harvest is counted for it.`);
      continue;
    }
    const planted = readyMonth(o);
    for (let m = planted; m <= PLAN_MONTHS; m++) {
      const age = Math.floor((m - planted) / 12);
      if (age < first || !months.includes(calendar(m))) continue;
      const ramp = Math.min(1, 0.2 + 0.8 * (age - first) / Math.max(1, info.fullBearingYear - first));
      add(m, (kg[0] * ramp * kept * rand[0]) / months.length, (kg[1] * ramp * kept * rand[1]) / months.length);
    }
    species.set(o.defId, `${name}: first ${product} in year ${first}${info.firstCropSource ? ' (sourced)' : ' (example)'}, full bearing about year ${info.fullBearingYear}, ${kg[0]} to ${kg[1]} kg a plant a year, R${rand[0]} to R${rand[1]} a kg. ${o.tree.fruitMonths.length ? `Picking months ${months.map(n => MONTH_NAMES[n - 1]).join(', ')}.` : 'No picking months recorded, so spread over the year.'}`);
  }

  let low = 0; let high = 0; let spent = 0;
  for (const r of rows) {
    r.harvestLow = Math.round(r.harvestLow);
    r.harvestHigh = Math.round(r.harvestHigh);
    spent += r.spend; low += r.harvestLow; high += r.harvestHigh;
    r.balanceLow = low - spent;
    r.balanceHigh = high - spent;
  }

  say(`Work starts in ${MONTH_NAMES[startMonth - 1]} with a crew of ${crewSize}, ${workDaysPerMonth} working days a month. Stages follow one another and each is given at least one month, so a small job can be done sooner.`, 'example-assumption', 'Change in the plan options');
  say(`A day of work is costed at R${dayRateRand} a person. This is an example, not a legal wage figure.`, 'example-assumption', 'Change in the plan options');
  for (const k of usedRates) say(`Work rate, ${LABOUR_RATES[k].label}: ${rate(k)} ${LABOUR_RATES[k].unit} per person per day.`, 'example-assumption', 'LABOUR_RATES');
  if (usedRates.has('swale')) say('Swales are work only: work days times the day rate.', 'computed', 'lib/sim/plan.ts');
  say('Material prices are the app price book estimates, not quotes. Bed prices include compost and seed for the first planting.', 'computed', 'lib/price-book.ts');
  if (included.size) say(`The price includes the work for: ${[...included].join(', ')}. No separate wage is added, so changing the day rate does not move these. The work days are still shown.`, 'computed', 'lib/price-book.ts');
  if (unpriced.length) say(`Not priced, so materials are missing from the totals (work days are counted): ${[...new Set(unpriced)].join(', ')}.`, 'computed', 'lib/price-book.ts has no rate');
  if (bedPlantings) {
    say(`Bed harvest uses the farm crop plan (${bedPlantings} sowings), repeated every year. ${DEFAULT_CASHFLOW_SETTINGS.lossPercent} percent is taken off for losses.`, 'design', 'Crop plan, lib/crop-catalog.ts yields');
    say('Low bed value is half the catalogue yield at wholesale price. High is the full yield at retail price. Value counts food eaten at home as well as food sold.', 'example-assumption', 'lib/crop-prices.ts price snapshot');
  } else {
    say('No crop plan for the beds, so no bed harvest is counted.', 'computed', 'No crop plan given');
  }
  for (const text of species.values()) say(text, 'example-assumption', 'lib/sim/tree-facts.ts and lib/perennial-harvest.ts');
  if (rows.some(r => r.harvestHigh > 0) && species.size) say(`A tree gives a fifth of its full crop in its first bearing year and rises evenly to full bearing. ${DEFAULT_CASHFLOW_SETTINGS.lossPercent} percent is taken off for losses.`, 'example-assumption', 'lib/sim/plan.ts');
  say('Left out: upkeep, seed and compost after the first planting, picking and selling labour, water bills, loans, price rises, drought, frost, pests, and any crop from existing trees or fields.', 'computed', 'lib/sim/plan.ts');

  assumptions.push(...(opts.notes ?? []));
  const plan = { stages, months: rows, assumptions, crewSize };
  return plan;
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}
