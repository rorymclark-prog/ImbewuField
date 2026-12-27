// A saved pin identifies a place. A proposed budget, a survey and an installed
// garden are separate evidence and none of them implies either of the others.
type Entry = Record<string, unknown>;
export type Pin = { lat: number; lon: number };
export type SiteBrief = { kind: 'site'; name: string; goals: string; keep?: string; check?: string; pin?: Pin };
export const COST_CATEGORIES = ['feed','seed','fuel','equipment','labour','transport','other'] as const;
export type CostBrief = { kind: 'cost'; item: string; amountCents: number; spentAt: string; category: typeof COST_CATEGORIES[number] };
export type Brief = SiteBrief | CostBrief;
export function siteNotes(brief: SiteBrief) {
  return ['Goals — ' + brief.goals, brief.keep && 'Keep — ' + brief.keep, brief.check && 'Still to check — ' + brief.check].filter(Boolean).join('\n');
}

// Amounts are cents throughout a draft. Never turn a fractional cent or an
// unreadable account row into a rounded, apparently complete statement.
function add(a: number, b: number) {
  if (!Number.isSafeInteger(b) || b < 0 || !Number.isSafeInteger(a + b)) throw new Error('Check the amounts in whole cents.');
  return a + b;
}
export function budgetSummary(lines: {item:string; quantity:number; unitCents:number}[], availableCents?: number) {
  let totalCents = 0;
  const items = lines.map(line => {
    if (!Number.isSafeInteger(line.quantity) || line.quantity < 1) throw new Error('Check the number of units.');
    const lineCents = line.quantity * add(0, line.unitCents);
    totalCents = add(totalCents, lineCents);
    return {...line, lineCents};
  });
  return {status:'estimate', currency:'ZAR', items, totalCents,
    remainingCents: availableCents === undefined ? null : add(0, availableCents) - totalCents};
}

export function personalSpending(rows: Entry[], uid: string, from: string, through: string) {
  const byCategoryCents: Record<string, number> = {};
  let totalCents = 0, entries = 0;
  for (const row of rows) {
    if (row.profile_id !== uid || typeof row.spent_at !== 'string' || !Number.isFinite(Date.parse(row.spent_at))) {
      throw new Error('Check ownership and dates in My records before reporting costs.');
    }
    const when = Date.parse(row.spent_at);
    if (when < Date.parse(from) || when > Date.parse(through)) continue;
    if (typeof row.amount !== 'number' || !Number.isFinite(row.amount) || row.amount < 0 ||
        Math.round(row.amount * 100) / 100 !== row.amount ||
        (row.currency !== undefined && row.currency !== 'ZAR')) throw new Error('Check amounts and currencies in My records.');
    const cents = Math.round(row.amount * 100);
    const category = COST_CATEGORIES.find(c => row.category === c) ?? 'uncategorised';
    byCategoryCents[category] = add(byCategoryCents[category] ?? 0, cents);
    totalCents = add(totalCents, cents);
    entries++;
  }
  return {from, through, currency:'ZAR', entries, totalCents, byCategoryCents,
    coverage:'Synced expenses for this account across all sites. Excludes unsynced costs. This is not a profit calculation.'};
}

export function siteReport(name: string, notes: string | undefined, survey: Entry | undefined, design: Entry | undefined,
  review: { canDesign?: boolean; pending?: string[]; stale?: boolean } = {}) {
  const list = (v:unknown) => Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && !!s.trim()) : [];
  const goals = list(survey?.goals), water = list(survey?.waterSource);
  const items: Entry[] = Array.isArray(design?.items) ? design.items : [];
  const zones: Entry[] = Array.isArray(design?.zones) ? design.zones : [];
  const lines: Entry[] = Array.isArray(design?.lines) ? design.lines : [];
  const stats = (rows: Entry[]) => {
    const recorded = rows.filter(i => i?.status === 'existing').length;
    const proposed = rows.filter(i => i?.status === 'proposed').length;
    return {recorded, proposed, unspecified:rows.length-recorded-proposed};
  };
  // Older clients read design as the symbol count. Include paths and areas in a separate full inventory.
  const featureSummary = design ? {
    symbols:stats(items), areas:stats(zones), lines:stats(lines), total:stats([...items,...zones,...lines]),
  } : null;
  const checks = [];
  if (review.stale) checks.push('Review the outdated draft against the submitted survey before reusing answers.');
  if (review.pending?.length) checks.push('Review the pending answers in get_site_survey before asking the grower again.');
  if (!goals.length && !review.pending?.includes('goals')) checks.push('Confirm the goals with the grower in the survey.');
  if (!water.length && !review.pending?.includes('waterSource')) checks.push('Check which water sources are available.');
  if (!design) checks.push(review.canDesign ? 'Preview create_design with expectedRevision=new or open Studio.' : 'Open Studio to start the site plan.');
  else if (!items.length) checks.push('Mark what is already there before adding proposals.');
  if (featureSummary?.total.proposed) checks.push('Check proposed positions and access on the ground before building.');
  return {status:'draft', name, notes:notes || null, goals, waterSources:water, surveyPresent:!!survey,
    design:featureSummary?.symbols ?? null, featureSummary,
    checks, evidence:'Saved notes, survey and map. Feature status is user recorded. No field visit, yield or completed work is inferred.'};
}
