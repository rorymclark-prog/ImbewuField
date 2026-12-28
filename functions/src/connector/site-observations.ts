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
