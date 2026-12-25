// The guided tour. Each stop holds facts, and `say` is filled from those same
// values by template. No AI writes any of it.

import { ELEMENTS_BY_ID } from '../design-elements';
import { statedTankCapacityLitres } from '../water-system';
import { roofHarvestLitres, ROOF_RUNOFF_COEFFICIENTS } from '../roof-runoff';
import { formatZar } from '../price-book';
import { numberLabel } from '../format-figures';
import { DEFAULT_PLAN_OPTIONS, lineLength } from './plan';
import type { Basis, Fact, SimArea, SimLine, SimObject, SimPlan, SimPoint, SimScene, SimTour, TourStop } from './types';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const COMPASS = ['north', 'north east', 'east', 'south east', 'south', 'south west', 'west', 'north west'];
export const compass = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
const n = (v: number) => numberLabel(Math.round(v), 0);
const many = (count: number, word: string, plural = `${word}s`) => `${count} ${count === 1 ? word : plural}`;
const join = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const fact = (text: string, basis: Basis, source: string): Fact => ({ text, basis, source });
const season = (months: number[]) => (months.length ? `${MONTHS[months[0] - 1]} to ${MONTHS[months[months.length - 1] - 1]}` : '');
const short = (name: string) => {
  const plain = name.replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
  return /^(other|indigenous)\b/.test(plain) ? plain : plain.replace(/\s+tree$/, '');
};
const advice = (text: string) => fact(text, 'example-assumption', 'General advice, not from your design');
const money = (v: number) => formatZar(v);

function centre(o: SimObject): [number, number] {
  if (o.type === 'point') return [o.x, o.z];
  const pts = o.type === 'line' ? o.pts : o.ring;
  return [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
}

/** True when the nearest part of the line is higher up the fall of the ground than the object. */
export function isUphill(line: SimLine, o: SimObject, aspectDeg: number): boolean {
  const down: [number, number] = [Math.sin(aspectDeg * Math.PI / 180), -Math.cos(aspectDeg * Math.PI / 180)];
  const [ox, oz] = centre(o);
  let best: [number, number] | null = null;
  let dist = Infinity;
  for (let i = 1; i < line.pts.length; i++) {
    const [ax, az] = line.pts[i - 1];
    const [bx, bz] = line.pts[i];
    const len = (bx - ax) ** 2 + (bz - az) ** 2;
    const t = len ? Math.max(0, Math.min(1, ((ox - ax) * (bx - ax) + (oz - az) * (bz - az)) / len)) : 0;
    const p: [number, number] = [ax + t * (bx - ax), az + t * (bz - az)];
    const d = Math.hypot(ox - p[0], oz - p[1]);
    if (d < dist) { dist = d; best = p; }
  }
  return !!best && (ox - best[0]) * down[0] + (oz - best[1]) * down[1] > 0;
}

export function buildSimTour(scene: SimScene, plan: SimPlan): SimTour {
  const stops: TourStop[] = [];
  const points = scene.objects.filter((o): o is SimPoint => o.type === 'point');
  const areas = scene.objects.filter((o): o is SimArea => o.type === 'area');
  const lines = scene.objects.filter((o): o is SimLine => o.type === 'line');
  const design = (text: string) => fact(text, 'design', 'Your saved design');
  const computed = (text: string) => fact(text, 'computed', 'Worked out from your design');

  // 1. Today
  {
    const facts: Fact[] = [];
    const say: string[] = [`Welcome. This is ${scene.name}.`];
    facts.push(design(`Site name: ${scene.name}.`));
    const boundary = areas.find(a => a.kind === 'boundary');
    if (boundary) {
      facts.push(computed(`The traced plot is about ${n(boundary.areaM2)} square metres.`));
      say.push(`The plot we traced is about ${n(boundary.areaM2)} square metres.`);
    }
    const house = areas.find(a => a.kind === 'house');
    if (house) {
      facts.push(computed(`The traced roof is about ${n(house.areaM2)} square metres.`));
      say.push(`Your roof covers about ${n(house.areaM2)} square metres.`);
    }
    const fields = areas.filter(a => a.kind === 'staple');
    if (fields.length) {
      const total = n(fields.reduce((a, f) => a + f.areaM2, 0));
      const stated = fields.every(f => (f as SimArea & { statedExisting?: boolean }).statedExisting);
      facts.push(design(`${many(fields.length, 'staple field')} in the design, about ${total} square metres.`));
      say.push(`${stated ? 'You already have' : 'The design shows'} ${many(fields.length, 'staple field')}, about ${total} square metres.`);
    }
    if (!scene.objects.length) { facts.push(design('Nothing is drawn yet.')); say.push('Nothing is drawn yet, so we start with the land itself.'); }
    if (scene.objects.length && !boundary && !house) {
      facts.push(design('No house or plot boundary is traced.'));
      say.push('Your house and plot edge are not traced yet.');
    }
    say.push('We will look at what is here, then add each part of the plan.');
    stops.push({ id: 'today', title: 'Your site today', facts, say: say.join(' '), view: { mode: 'stages', month: 0, camera: 'overview', focus: scene.objects.filter(o => o.existing).map(o => o.id) },
      missing: 'These shapes come from the map and the design. No site survey is recorded here.' });
  }

  // 2. Sun and wind
  {
    const noon = scene.latDeg < 0 ? 'north' : 'south';
    const facts: Fact[] = [fact(`The midday sun is in the ${noon}.`, 'computed', 'Site latitude')];
    const say: string[] = [`At midday your sun stands in the ${noon}.`];
    const regional: string[] = [];
    for (const w of scene.winds.slice(0, 2)) {
      const when = season(w.months);
      const from = `from the ${compass(w.fromDeg)}${when ? `, ${when}` : ''}`;
      const source = w.basis === 'design' ? 'Observed on site' : 'Regional assumption, not measured here';
      facts.push(fact(`${w.name} ${from}.`, w.basis, source));
      if (w.basis === 'design') say.push(`You told us the everyday wind comes ${from}.`);
      else regional.push(`a ${w.name.toLowerCase()} ${from}`);
    }
    if (regional.length) say.push(`Our regional guess is ${regional.join(', and ')}.`);
    if (scene.fire) {
      const dir = compass(scene.fire.fromDeg);
      facts.push(fact(`Fire danger comes from the ${dir}.`, scene.fire.basis, scene.fire.note));
      say.push(scene.fire.basis === 'design'
        ? `Watch for fire from the ${dir}, where your strongest wind comes from.`
        : `The fire direction is a regional guess too. Watch the ${dir} in the dry season.`);
    }
    if (!scene.winds.length && !scene.fire) {
      facts.push(design('No wind or fire direction is recorded.'));
      say.push('We have no wind record for this place yet, so please show us where your strong winds and storms come from.');
    }
    say.push('Does this match what you feel?');
    stops.push({ id: 'sun-wind', title: 'Sun and wind', facts, say: say.join(' '),
      view: { mode: 'wind', month: 0, hour: 12, windId: scene.winds[0]?.id ?? null, camera: 'overview' },
      ...(scene.winds.length ? {} : { missing: 'No wind direction is recorded for this site.' }) });
  }

  // 3. Rain
  {
    const rain = scene.monthlyRainMm;
    const facts: Fact[] = [];
    const say: string[] = [];
    let wettest = 0;
    if (rain.length === 12) {
      const total = rain.reduce((a, b) => a + b, 0);
      wettest = rain.indexOf(Math.max(...rain));
      const driest = rain.indexOf(Math.min(...rain));
      facts.push(fact(`About ${n(total)} millimetres of rain a year. Wettest month ${MONTHS[wettest]}, driest ${MONTHS[driest]}.`, 'site-report', (scene as SimScene & { rainSource?: string }).rainSource ?? 'Rainfall figures given for this site'));
      say.push(`About ${n(total)} millimetres of rain falls in a year, most in ${MONTHS[wettest]}. ${MONTHS[driest]} is driest.`);
      const house = areas.find(a => a.kind === 'house');
      if (house) {
        const litres = Math.round(roofHarvestLitres(house.areaM2, total, ROOF_RUNOFF_COEFFICIENTS.waterSheet) / 1000) * 1000;
        facts.push(computed(`The roof could shed roughly ${n(litres)} litres a year, if it has gutters.`));
        say.push(`Your roof could shed roughly ${n(litres)} litres a year.`);
      }
    }
    if (rain.length !== 12) {
      facts.push(design('No monthly rainfall figures are loaded.'));
      say.push('We have no monthly rain figures for this place yet.');
    }
    const dir = compass(scene.aspectDeg);
    const slope = `${Math.round(scene.slopePct * 10) / 10}`;
    const surveyed = scene.slopeBasis === 'site-report';
    facts.push(fact(`Ground taken to fall ${dir} at about ${slope} percent.`, scene.slopeBasis, surveyed ? 'Site report' : 'Example value, not surveyed'));
    say.push(surveyed ? `The report has your ground falling ${dir}, about ${slope} percent.` : `We have assumed your ground falls ${dir}, about ${slope} percent. Please check where water really runs.`);
    stops.push({ id: 'rain', title: 'Where rain runs', facts, say: say.join(' '),
      view: { mode: 'rain', month: 0, dayOfYear: Math.round(wettest * 30.4 + 15), camera: 'plan' },
      ...(rain.length === 12 ? (surveyed ? {} : { missing: 'No measured slope is recorded.' }) : { missing: 'No monthly rainfall is recorded for this site.' }) });
  }

  // 4. Swales and tanks
  const swales = lines.filter(l => l.kind === 'swale');
  const tanks = points.filter(p => p.kind === 'tank');
  const ponds = points.filter(p => p.kind === 'pond' || p.kind === 'dam');
  if (swales.length || tanks.length || ponds.length) {
    const facts: Fact[] = [];
    const say: string[] = [];
    let missing: string | undefined;
    if (swales.length) {
      const len = n(swales.reduce((a, s) => a + lineLength(s.pts), 0));
      facts.push(computed(`${many(swales.length, 'swale')}, about ${len} metres in all.`));
      say.push(`Here is ${swales.length === 1 ? 'your swale' : `your ${swales.length} swales`}, a shallow ditch with a bank, about ${len} metres long.`);
      const trees = points.filter(p => p.kind === 'tree' || p.kind === 'banana');
      if (trees.length) {
        const below = trees.filter(t => swales.some(s => isUphill(s, t, scene.aspectDeg))).length;
        facts.push(fact(`${below} of ${trees.length} trees sit downhill of a swale.`, scene.slopeBasis === 'site-report' ? 'computed' : 'example-assumption', 'Design positions and the assumed fall of the ground'));
        say.push(below ? `On the slope we assumed, ${below} of your ${trees.length} trees sit below it, where water soaks down to them.` : `On the slope we assumed, none of your ${trees.length} trees sit below it.`);
        if (!below) missing = 'The reason for the swale position is not recorded.';
      } else missing = 'The reason for the swale position is not recorded.';
      facts.push(design('A swale should be pegged level on the ground before digging.'));
      say.push('We peg it level before digging.');
    }
    if (tanks.length) {
      const litres = tanks.reduce((a, t) => a + (statedTankCapacityLitres(ELEMENTS_BY_ID[t.defId] ?? { name: '' }) ?? 0), 0);
      facts.push(design(`${many(tanks.length, 'water tank')}${litres ? `, ${n(litres)} litres in all` : ''}.`));
      say.push(`${tanks.length === 1 ? 'Your tank' : `Your ${tanks.length} tanks`} ${litres ? `can hold ${n(litres)} litres` : 'will store water'} for dry days.`);
    }
    if (ponds.length) {
      facts.push(design(`${many(ponds.length, 'pond')} drawn.`));
      say.push(`We also marked ${many(ponds.length, 'pond')}.`);
      facts.push(advice('Check how a pond fills and where its overflow goes.'));
      say.push('Let us check how it fills, and where the overflow can safely go.');
    }
    if (!swales.length) { facts.push(design('No swale is drawn.')); say.push('No swale is drawn in this plan. We can talk about whether the ground needs one.'); }
    stops.push({ id: swales.length ? 'swales' : 'water', title: swales.length ? 'Swales and tanks' : 'Stored water', facts, say: say.join(' '),
      view: { mode: 'rain', camera: { objectIds: [...swales, ...tanks, ...ponds].map(o => o.id) }, focus: [...swales, ...tanks, ...ponds].map(o => o.id) },
      ...(missing ? { missing } : {}) });
  }

  // 5. Structures for growing and keeping animals
  const built = points.filter(p => ['shade_house', 'nursery', 'tunnel', 'shed', 'coop', 'kraal'].includes(p.kind));
  if (built.length) {
    const names = [...new Set(built.map(b => short(ELEMENTS_BY_ID[b.defId]?.name ?? b.name)))];
    const facts = [design(`Structures drawn: ${join(names)}.`)];
    stops.push({ id: 'structures', title: 'Structures', facts,
      say: `Now the structures. In your plan we have drawn: ${join(names)}. Please check each one is where you can reach it easily and keep an eye on it from day to day.`,
      view: { mode: 'stages', camera: { objectIds: built.map(b => b.id) }, focus: built.map(b => b.id) },
      missing: 'The reason for each position is not recorded.' });
  }

  // 6. Trees
  const trees = points.filter(p => p.kind === 'tree' || p.kind === 'banana');
  if (trees.length) {
    const names = [...new Set(trees.map(t => short(ELEMENTS_BY_ID[t.defId]?.name ?? t.name)))];
    const listed = names.length > 4 ? `${names.slice(0, 4).join(', ')} and others` : join(names);
    const facts: Fact[] = [design(`${many(trees.length, 'tree')}: ${names.join(', ')}.`)];
    const say = [`Your plan has ${many(trees.length, 'tree')}: ${listed}.`];
    const firsts = trees.flatMap(t => (t.tree?.firstCropYear ? [t.tree.firstCropYear] : []));
    if (firsts.length) {
      const lo = Math.min(...firsts); const hi = Math.max(...firsts);
      facts.push(fact(`First crops estimated from year ${lo}${hi > lo ? ` to year ${hi}` : ''} after planting.`, 'example-assumption', 'lib/sim/tree-facts.ts and tree research'));
      say.push(`We estimate first crops from year ${lo}${hi > lo ? ` to year ${hi}` : ''} after planting, so we must be patient.`);
    }
    const widest = trees.reduce((a, b) => ((b.tree?.matureWidthM ?? 0) > (a.tree?.matureWidthM ?? 0) ? b : a));
    const width = Math.round((widest.tree?.matureWidthM ?? widest.wM) * 10) / 10;
    facts.push(fact(`The widest, ${short(ELEMENTS_BY_ID[widest.defId]?.name ?? widest.name)}, is drawn ${width} metres across when grown.`, 'design', 'Design and element catalogue'));
    say.push(`Give them room: the ${short(ELEMENTS_BY_ID[widest.defId]?.name ?? widest.name)} can grow about ${width} metres wide.`);
    say.push('Each one sits on a small dry mound, with water round it, never against the trunk.');
    facts.push(design('Plant each tree on a small dry mound with water round it.'));
    stops.push({ id: 'trees', title: 'Trees', facts, say: say.join(' '),
      view: { mode: 'stages', camera: { objectIds: trees.map(t => t.id) }, focus: trees.map(t => t.id) },
      missing: 'The reason for each tree position is not recorded.' });
  }

  // 7. Beds
  const beds = points.filter(p => p.kind === 'bed');
  const gardens = areas.filter(a => !a.existing && (a.kind === 'veg_garden' || a.kind === 'staple'));
  if (beds.length || gardens.length) {
    const area = n(beds.reduce((a, b) => a + b.wM * b.dM, 0) + gardens.reduce((a, g) => a + g.areaM2, 0));
    const count = beds.length + gardens.length;
    const facts: Fact[] = [computed(`${many(count, 'growing bed')}, about ${area} square metres.`)];
    const say = [`Here are your food beds. There ${count === 1 ? 'is' : 'are'} ${count}, about ${area} square metres of growing space in all.`];
    // Catalogue tips are general advice. They are not the designer's reason.
    const defId = beds[0]?.defId;
    const tip = defId === 'veg_bed'
      ? 'keep them close to the kitchen door and in full sun.'
      : defId ? ELEMENTS_BY_ID[defId]?.tip?.replace(/\s*[—–]\s*/g, ', ') : undefined;
    if (tip && tip.split(' ').length <= 20) {
      const spoken = `As general advice, ${tip.charAt(0).toLowerCase()}${tip.slice(1)}`;
      facts.push(advice(spoken)); say.push(spoken);
    }
    facts.push(advice('Start with crops the family likes to eat, and feed the soil with compost.'));
    say.push('Start with the crops your family likes to eat, and feed the soil with compost.');
    stops.push({ id: 'beds', title: 'Garden beds', facts, say: say.join(' '),
      view: { mode: 'stages', camera: { objectIds: [...beds, ...gardens].map(o => o.id) }, focus: [...beds, ...gardens].map(o => o.id) } });
  }

  const work = plan.stages.filter(s => s.id !== 'today');
  if (work.length) {
    // 8. Work
    const days = n(work.reduce((a, s) => a + s.labourDays, 0));
    const length = work[work.length - 1].startMonth + work[work.length - 1].months - 1;
    const names = work.map(s => s.title.toLowerCase());
    const facts = [
      fact(`Stages in order: ${names.join(', ')}.`, 'computed', 'Plan from your design'),
      fact(`About ${days} days of work for one person, over about ${many(length, 'month')}.`, 'example-assumption', 'Example work rates and crew size'),
      advice('Family or neighbours can share the work.'),
    ];
    const crew = (plan as SimPlan & { crewSize?: number }).crewSize ?? DEFAULT_PLAN_OPTIONS.crewSize;
    let shared = '';
    if (crew > 1) {
      const each = n(Math.ceil(work.reduce((a, s) => a + s.labourDays, 0) / crew));
      facts.push(computed(`About ${each} ${each === '1' ? 'day' : 'days'} for a crew of ${crew}.`));
      shared = `, or about ${each} for a crew of ${crew}`;
    }
    stops.push({ id: 'work', title: 'Stages of work', facts,
      say: `We build in steps: ${join(names)}. We estimate about ${days} ${days === '1' ? 'day' : 'days'} of work for one person${shared}, laid out over about ${many(length, 'month')}, allowing at least a month for each step. Family or neighbours can share it.`,
      view: { mode: 'stages', month: length, camera: 'overview' } });

    // 9. Money
    const cost = money(work.reduce((a, s) => a + s.materialCost + s.labourCost, 0));
    const last = plan.months[plan.months.length - 1];
    const years = plan.months.length / 12;
    const unpriced = plan.assumptions.some(a => a.text.startsWith('Not priced'));
    const low = money(last.balanceLow); const high = money(last.balanceHigh);
    const moneyFacts = [
      fact(`Estimated cost to set up: about ${cost}.`, 'example-assumption', 'Price book estimates and example wage'),
      fact(`Estimated balance after ${years} years: from ${low} to ${high}.`, 'example-assumption', 'Example yields and prices'),
    ];
    if (unpriced) moneyFacts.push(computed('Some items have no price, so the cost is not complete.'));
    const counted = plan.months.some(m => m.harvestHigh > 0);
    if (!counted) moneyFacts.push(computed('No crop value is counted for this plan.'));
    // Spoken money is rounded to the nearest thousand; the exact figures stay in the facts.
    const thousands = (v: number) => Math.round(Math.abs(v) / 1000) * 1000;
    const about = (v: number) => `about ${money(thousands(v) || Math.abs(v))}`;
    const setUp = work.reduce((a, s) => a + s.materialCost + s.labourCost, 0);
    moneyFacts.push(computed(`Rounded for speaking: set up ${about(setUp)}.`));
    let outcome = `No crop value is counted for this plan yet, so after ${years} years we can only show the cost.`;
    if (counted) {
      const { balanceLow: lo, balanceHigh: hi } = last;
      moneyFacts.push(computed(`Rounded for speaking: ${about(lo)} ${lo < 0 ? 'short' : 'to spare'} at the low end, ${about(hi)} ${hi < 0 ? 'short' : 'to spare'} at the high end.`));
      if (hi < 0) outcome = `By year ${years} you could still be ${about(hi)} short at best, or ${about(lo)} short at worst.`;
      else if (lo >= 0) outcome = `By year ${years} the food could have paid it back, with ${about(lo)} to ${about(hi)} to spare.`;
      else outcome = `By year ${years} the food could have paid it back with ${about(hi)} to spare, or could still be ${about(lo)} short.`;
    }
    const fields = areas.filter(a => a.kind === 'staple').length;
    const left = fields ? ` Food from your ${many(fields, 'staple field')} is not counted in this money.` : '';
    stops.push({ id: 'money', title: 'Money', facts: moneyFacts,
      say: `To set this up we estimate ${about(setUp)}, counting paid labour. ${outcome} These are estimates, not promises.${unpriced ? ' Some items are not priced yet.' : ''}`,
      view: { mode: 'stages', month: plan.months.length, camera: 'overview' },
      missing: `Upkeep and later seed costs are not counted.${left}` });

    // 10. Full grown
    const grownFacts = [fact(`This view is an estimate of the garden at year ${years}.`, 'example-assumption', 'Example growth rates')];
    const grownSay = [`And here is year ${years}, as we picture it.`];
    if (trees.length) {
      grownFacts.push(design(`${many(trees.length, 'tree')} near grown size.`));
      grownSay.push(trees.length === 1 ? 'Your 1 tree stands near its grown size.' : `Your ${trees.length} trees stand near their grown size.`);
    }
    grownFacts.push(advice('Weather, care and your own choices will change the result.'));
    grownSay.push('Your garden will not look exactly like this. Weather, care and your own choices will shape it. What would you like to change?');
    stops.push({ id: 'grown', title: 'The grown garden', facts: grownFacts, say: grownSay.join(' '),
      view: { mode: 'stages', month: plan.months.length, camera: 'low' } });
  }

  return { lang: 'en', stops };
}
