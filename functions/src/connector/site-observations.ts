import { normaliseMarketEvidence } from '../../../lib/market-evidence';
import { annualRainfallMm } from '../../../lib/climate-temperature';
import { isCompassDirection16 } from '../../../lib/local-wind';

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function text(value: unknown, limit: number) {
  return typeof value === 'string' ? value.trim().slice(0, limit) || null : null;
}

function recordedDate(value: unknown) {
  if (typeof value !== 'string') return null;
  const date = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const time = Date.parse(date);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date ? date : null;
}

function recordedTime(value: unknown) {
  return typeof value === 'string' && recordedDate(value.slice(0, 10)) &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    Number.isFinite(Date.parse(value)) ? value : null;
}

function choice<const T extends string>(value: unknown, options: readonly T[]): T | null {
  return options.find(option => option === value) ?? null;
}

function choices<const T extends string>(value: unknown, options: readonly T[]) {
  if (!Array.isArray(value)) return [];
  const selected = options.filter(option => value.includes(option));
  return selected.length > 1 ? selected.filter(option => option !== 'none' && option !== 'nothing') : selected;
}

function amount(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function direction(value: unknown) {
  return typeof value === 'string' && isCompassDirection16(value) ? value : null;
}

function terraceSlopes(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.flatMap(entry => {
    const zone = record(entry);
    const zoneId = text(zone.id, 160);
    const slopePct = amount(zone.measuredSlopePct);
    return zone.feature === 'terrace_bank' && zoneId && slopePct !== null
      ? [{ zoneId, name: text(zone.name, 160), slopePct, source: 'grower-entered-zone-measurement' as const }]
      : [];
  });
}

/** Read the allowlisted fields of records already selected by the connector's site access check. */
export function siteObservations(place: unknown, survey: unknown, design: unknown) {
  const savedPlace = record(place);
  const savedSurvey = record(survey);
  const canvas = record(design);
  const rainfallSource = choice(savedPlace.rainfallSource, ['nasa-power', 'open-meteo', 'grower-entered']);
  const annualMm = annualRainfallMm({ annual: savedPlace.rainfall, rainfallSource });
  const conditions = record(savedSurvey.productionConditions);
  const frost = choice(conditions.frost, ['yes', 'no', 'unknown']);
  const observedMonths = conditions.frostMonths;
  const frostMonths = frost === 'yes' && Array.isArray(observedMonths)
    ? Array.from({ length: 12 }, (_, index) => index + 1).filter(month => observedMonths.includes(month))
    : [];
  const measuredSlopes = terraceSlopes(canvas.zones);
  // A grower's reading applies to one ring. The connector does not have the browser's terrain model.
  const terrain = { wholeSiteSlopePct: null, zoneSlopeReadings: measuredSlopes.slice(0, 50),
    zoneSlopeReadingsTruncated: measuredSlopes.length > 50 };

  const wind = record(canvas.localWind);
  const prevailingFrom = direction(wind.prevailingFrom);
  const strongestFrom = direction(wind.strongestFrom);
  const localWind = prevailingFrom || strongestFrom
    ? { prevailingFrom, strongestFrom, recordedAt: recordedTime(wind.recordedAt), source: 'grower-observed' as const }
    : null;

  // The date of the survey is independent from the date of the buyer conversation.
  const evidence = normaliseMarketEvidence(savedSurvey.marketEvidence);
  const marketType = choice(savedSurvey.marketType, ['farm-stall', 'local-market', 'wholesale', 'not-sure']);
  const market = evidence || marketType
    ? { marketType, notes: evidence?.notes ?? null, source: evidence?.source ?? null, observedOn: evidence?.observedOn ?? null, independentlyVerified: false as const }
    : null;

  return {
    rainfall: rainfallSource && annualMm !== null ? { annualMm, source: rainfallSource } : null,
    terrain,
    field: {
      surveySavedAt: recordedTime(savedSurvey.savedAt),
      productionConditions: {
        frost, frostMonths,
        drySeasonWater: choice(conditions.drySeasonWater, ['reliable', 'limited', 'rain-only', 'unknown']),
        drainage: choice(conditions.drainage, ['drains-well', 'stays-wet', 'unknown']),
        sunlight: choice(conditions.sunlight, ['full-sun', 'part-shade', 'mostly-shade', 'unknown']),
      },
      landPreparation: choice(savedSurvey.landPrepMethod, ['hand', 'tractor', 'animal', 'none']),
      soilCondition: choice(savedSurvey.soilCondition, ['healthy', 'compacted', 'sandy', 'clay', 'unknown']),
      soilAmendments: choices(savedSurvey.soilAmendments, ['compost', 'kraal-manure', 'mulch', 'commercial-fert', 'none']),
      cultivation: {
        existingCrops: choices(savedSurvey.existingCrops, ['vegetables', 'fruit-trees', 'herbs', 'indigenous', 'fodder', 'grain', 'nothing']),
        existingGrowingAreaM2: amount(savedSurvey.existingGrowingAreaM2),
        existingGrowingAreaSource: choice(savedSurvey.existingGrowingAreaSource, ['auto', 'manual']),
        farmingPractice: choice(savedSurvey.farmingPractice, ['organic', 'mostly-organic', 'conventional', 'experimenting']),
        challenges: choices(savedSurvey.challenges, ['drought', 'pests', 'soil', 'water', 'funding', 'labour', 'flooding', 'market', 'none']),
      },
    },
    localWind,
    market,
  };
}

// Route only from the same bounded survey choices the grower can see.
// Conditions can coexist (a wet hollow and a dry season, for example).
// Keep these comparisons separate from evidence and from the saved plan.
export function productionReview(field: ReturnType<typeof siteObservations>['field']) {
  const { challenges, farmingPractice } = field.cultivation;
  const { drainage, drySeasonWater } = field.productionConditions;
  const checks: { topic: string; ask: string; compare: string; reconsider: string }[] = [];
  if (drainage === 'stays-wet' || challenges.includes('flooding')) checks.push({
    topic: 'drainage', ask: 'Where does water collect or leave the land after rain?',
    compare: 'Compare the wet patch with a nearby working bed and trace incoming road water and downstream users from safe ground.',
    reconsider: 'Keep earthworks out of the plan until levels, outlets, rights and downstream effects are checked.',
  });
  if (drySeasonWater === 'limited' || drySeasonWater === 'rain-only' || challenges.includes('water') || challenges.includes('drought')) checks.push({
    topic: 'dry-season', ask: 'Which bed loses water first in the dry season?',
    compare: 'Check the source, near bed and far end during the same watering. Identify shared supply failures and priority uses.',
    reconsider: 'If only the far end is weak, check delivery before expanding storage. If supply fails, compare a smaller core with staged planting.',
  });
  if (challenges.includes('pests')) checks.push({
    topic: 'damage', ask: 'Where is there fresh damage since the last check?',
    compare: 'Compare affected and healthy plants, recent inputs, beneficial activity and irrigation reach. Seek a close-up and a wider view if helpful.',
    reconsider: 'If injury is spreading, seek local identification. A photo alone cannot justify a treatment.',
  });
  if (challenges.includes('soil') || field.soilCondition === 'compacted') checks.push({
    topic: 'soil', ask: 'What differs between the struggling area and a patch that grows well?',
    compare: 'Compare drainage, traffic, rooting, cover and input history for the same planting.',
    reconsider: 'If the difference follows water delivery, check that first. Verify persistent differences with separate representative samples before prescribing inputs.',
  });
  if (farmingPractice === 'organic' || farmingPractice === 'mostly-organic') checks.push({
    topic: 'organic', ask: 'What goes back to the bed after harvest?',
    compare: 'Trace the source, previous use and handling of inputs. Check feed needs and labour before allocating residues to cover.',
    reconsider: 'Protect essential competing uses. Verify any organic claim against current assurance records and the intended market.',
  });
  if (challenges.includes('labour')) checks.push({
    topic: 'work', ask: 'Which jobs compete on the busiest day?',
    compare: 'Walk the watering and harvest routes with whoever does the work. Compare staging with moving a frequent task closer.',
    reconsider: 'If the peak still exceeds available help, reduce the area or change the timing before expanding.',
  });
  if (challenges.includes('market')) checks.push({
    topic: 'market', ask: 'What has a buyer actually accepted and paid for?',
    compare: 'Compare requested grade, timing and collection with accepted quantities, losses and receipts.',
    reconsider: 'Where a buyer or reliable delivery is unconfirmed, test a small outlet before increasing production.',
  });
  if (challenges.includes('funding')) checks.push({
    topic: 'cash', ask: 'Which costs fall due before payment arrives?',
    compare: 'Compare phased spending with the full proposal using documented costs, upkeep and payment dates.',
    reconsider: 'If payment slips, identify what can pause without losing the current crop.',
  });
  return {
    use: 'Possible field checks based on submitted answers. Confirm what is still current. Choose the most useful comparison and skip known questions. These are not observations or diagnoses.',
    organicStatus: 'unverified', checks,
  };
}
