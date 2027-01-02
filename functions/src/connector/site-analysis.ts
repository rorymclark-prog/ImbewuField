import { z } from 'zod';
import { aspectLabel, isWithinSouthAfrica } from '../../../lib/biome';
import { completeMonthlyRainfallMm } from '../../../lib/climate-temperature';
import { effectiveFireWind, effectivePrevailingWind, regionalPrevailingPick } from '../../../lib/local-wind';
import { rainfallSeasonFromMonthly } from '../../../lib/rainfall-season';
import {
  roofHarvestLitres, TANK_CALCULATOR_ROOF_RUNOFF_COEFFICIENT, WATER_SHEET_ROOF_RUNOFF_COEFFICIENT,
} from '../../../lib/roof-runoff';
import { deriveSectorModel, type SectorSite } from '../../../lib/sector';
import { computeTankSizing } from '../../../lib/tank-sizing';
import { surveyRoofEvidence } from '../../../lib/survey-roof-evidence';
import type { Tool } from './authoring';
import { fail } from './policy';
import { sharedReport } from './shared-report';
import { siteObservations } from './site-observations';
import type { ConnectorStorage, Context } from './storage';

type Report = Awaited<ReturnType<typeof sharedReport>>;
type SiteEvidence = {
  current: { id: string; lat: number; lon: number; placeId: string | null; uniquePin: boolean };
  place: unknown;
  survey: unknown;
  design: unknown;
};

const siteInput = { siteId: z.string().min(1).max(160).describe('Exact ID returned by list_sites.') };
const waterInputs = {
  roofAreaM2: z.number().positive().max(Number.MAX_SAFE_INTEGER).optional().describe('Explicit roof footprint for this scenario.'),
  dailyUseL: z.number().positive().max(Number.MAX_SAFE_INTEGER).optional().describe('Explicit water use in litres per day.'),
  annualRainfallMm: z.number().nonnegative().max(Number.MAX_SAFE_INTEGER).optional().describe('Scenario annual rainfall. Omit monthly rainfall when using this value.'),
  monthlyRainfallMm: z.array(z.number().nonnegative().max(Number.MAX_SAFE_INTEGER)).length(12).optional().describe('Scenario monthly rainfall in mm, in January through December order.'),
};
type WaterScenario = z.infer<z.ZodObject<typeof waterInputs>>;

function nonNegative(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function positive(value: unknown): number | null {
  const number = nonNegative(value);
  return number !== null && number > 0 ? number : null;
}

function historicalRain<T extends number | number[]>(reading: { value: T; kind: string; source: string } | undefined, report: Report) {
  if (!report || !reading) return null;
  const { value, kind, source } = reading;
  const supported = kind === 'reported' && source === 'grower-entered'
    || kind === 'modelled' && (source === 'nasa-power' || source === 'open-meteo');
  return supported ? { value, kind, source, basis: report.origin === 'map' ? 'owner-shared-map' : 'owner-shared-report', savedAt: report.savedAt } : null;
}

export function historicalMonthlyRain(report: Report) {
  const rain = historicalRain(report?.evidence.climate.monthlyRainfallMm, report);
  return rain && completeMonthlyRainfallMm(rain.value) ? rain : null;
}

export function sectorElevation(report: Report): SectorSite['elevation'] {
  const terrain = report?.evidence.terrain;
  if (!terrain || terrain.directionConfidence?.value !== 'site-local-indicative') return undefined;
  const { slopeDeg, slopePct, aspectDeg, sampleBaselineM } = terrain;
  if (slopeDeg?.kind !== 'modelled' || slopePct?.kind !== 'modelled' || aspectDeg?.kind !== 'modelled'
    || sampleBaselineM?.kind !== 'modelled' || sampleBaselineM.value <= 0) return undefined;
  // Require the retained sampling baseline. The sheet's drawing fallback cannot
  // supply a site measurement when a historical report did not include one.
  return { slopeDeg: slopeDeg.value, slopePct: slopePct.value, aspectDeg: aspectDeg.value, aspectLabel: aspectLabel(aspectDeg.value),
    sampleBaselineM: sampleBaselineM.value, directionConfidence: 'site-local-indicative' };
}

export function analyseSite({ current, place, survey, design }: SiteEvidence, report: Report) {
  const { id: siteId, lat, lon } = current;
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) {
    fail('Check this site’s saved location before calculating its sectors.', 422);
  }
  const observations = siteObservations(place, survey, design);
  const localWind = observations.localWind;
  const rain = historicalMonthlyRain(report);
  const rainSeason = rain?.value.some(mm => mm > 0) ? rainfallSeasonFromMonthly(rain.value, lat) : null;
  const elevation = sectorElevation(report);
  const sector = deriveSectorModel({ rainfallPattern: rainSeason?.pattern, elevation },
    lat, isWithinSouthAfrica(lat, lon) ? lon : null);
  return {
    siteId,
    sun: { basis: 'saved-site-latitude', ...sector.solar,
      limits: 'Angles are from true north and solar noon. Geometry assumes an unobstructed horizon. Check shade, slopes and obstructions on the ground.' },
    wind: {
      localObservation: localWind,
      prevailing: effectivePrevailingWind(localWind?.prevailingFrom ? { prevailingFrom: localWind.prevailingFrom } : null,
        regionalPrevailingPick(sector.namedWind)),
      strongestObserved: effectiveFireWind(localWind?.strongestFrom ? { strongestFrom: localWind.strongestFrom } : null, null),
      regionalSectors: sector.namedWind,
      regionalFireWind: sector.fire,
      limits: 'Regional sectors are broad assumptions. Walk the site with the grower and confirm damaging winds and fire approach before locating protection.',
    },
    climate: { savedAnnualRainfall: observations.rainfall, sharedRainTiming: rainSeason?.pattern ?? null,
      observedFrost: observations.field.productionConditions.frost, observedFrostMonths: observations.field.productionConditions.frostMonths },
    terrain: { growerZoneSlopes: observations.terrain.zoneSlopeReadings,
      growerZoneSlopesTruncated: observations.terrain.zoneSlopeReadingsTruncated,
      modelledFall: sector.water && report ? { ...sector.water, basis: report.origin === 'map' ? 'owner-shared-map' : 'owner-shared-report', savedAt: report.savedAt } : null,
      limits: 'An indicative grid slope or a single zone reading cannot establish drainage paths or earthworks suitability.' },
    soil: { observedCondition: observations.field.soilCondition, reportedAmendments: observations.field.soilAmendments },
    sharedReport: report ? { origin: report.origin, savedAt: report.savedAt, provenance: report.provenance, climate: report.evidence.climate,
      terrain: { ...report.evidence.terrain, aspectDeg: elevation ? report.evidence.terrain.aspectDeg : undefined },
      soil: report.evidence.soil, ecology: report.evidence.ecology } : null,
  };
}

function explicit<T>(value: T) {
  return { value, basis: 'explicit-scenario' as const };
}

export function estimateSiteWater({ current, place, survey, design }: SiteEvidence, report: Report, input: WaterScenario) {
  const { roofAreaM2, dailyUseL, annualRainfallMm, monthlyRainfallMm } = input;
  if (annualRainfallMm !== undefined && monthlyRainfallMm !== undefined) {
    fail('Provide annual or monthly rainfall for one scenario.', 422);
  }
  const surveyRoof = surveyRoofEvidence(survey);
  const surveyRoofM2 = positive(surveyRoof.subtotalM2);
  const sharedRoof = report?.evidence.site.roofAreaM2;
  const designDailyUse = positive((design as { dailyWaterUseL?: unknown } | null)?.dailyWaterUseL);
  const roof = roofAreaM2 !== undefined ? explicit(roofAreaM2)
    : surveyRoofM2 !== null ? {
      value: surveyRoofM2, basis: 'saved-survey-roof-subtotal', mainM2: surveyRoof.mainM2, secondaryM2: surveyRoof.secondaryM2,
      mainSource: surveyRoof.mainSource ?? null, secondarySource: surveyRoof.secondarySource ?? null,
    } : report && sharedRoof?.kind === 'mapped' && sharedRoof.source === 'saved report roof footprint' && sharedRoof.value > 0
      ? { value: sharedRoof.value, basis: 'owner-shared-report', savedAt: report.savedAt } : null;
  const dailyUse = dailyUseL !== undefined ? explicit(dailyUseL)
    : designDailyUse === null ? null : { value: designDailyUse, basis: 'saved-studio-daily-use' };
  // An explicit annual scenario cannot borrow a seasonal profile from a different
  // rainfall record. When monthly rain is used, its own total drives both results.
  const monthlyRain = annualRainfallMm !== undefined ? null
    : monthlyRainfallMm !== undefined ? explicit(monthlyRainfallMm) : historicalMonthlyRain(report);
  const savedRain = siteObservations(place, null, null).rainfall;
  const annualRain = monthlyRain !== null ? { ...monthlyRain, value: monthlyRain.value.reduce((sum, mm) => sum + mm, 0), derivedFrom: 'monthly-sum' }
    : annualRainfallMm !== undefined ? explicit(annualRainfallMm)
    : savedRain ? { value: savedRain.annualMm, source: savedRain.source, basis: 'saved-place' }
    : historicalRain(report?.evidence.climate.annualRainfallMm, report);

  const runoff = WATER_SHEET_ROOF_RUNOFF_COEFFICIENT;
  const grossLitres = roof && annualRain ? roof.value * annualRain.value : null;
  if ((grossLitres !== null && (!Number.isFinite(grossLitres) || grossLitres * runoff > Number.MAX_SAFE_INTEGER))
    || (dailyUse && dailyUse.value * 365 > Number.MAX_SAFE_INTEGER)) {
    fail('Check the input units. These figures exceed the calculator’s supported range.', 422);
  }
  const annualHarvestL = grossLitres !== null && roof && annualRain
    ? Math.round(roofHarvestLitres(roof.value, annualRain.value, runoff)) : null;
  const tank = roof && dailyUse && monthlyRain
    ? computeTankSizing({ roofAreaM2: roof.value, dailyUseL: dailyUse.value, monthlyRainfallMm: monthlyRain.value }) : null;
  const storage = tank?.ok ? {
    annualHarvestL: tank.annualHarvestL, annualUseL: tank.annualUseL, wetSeasonHarvestL: tank.wetSeasonHarvestL,
    longestDeficitMonths: tank.dryMonths, longestDeficitShortfallL: tank.dryRunShortfallL,
    storageToBridgeModelledDrawdownL: tank.waterNegative ? null : tank.recommendedStorageL,
    annualDemandExceedsHarvest: tank.waterNegative,
    runoffCoefficient: TANK_CALCULATOR_ROOF_RUNOFF_COEFFICIENT,
  } : null;
  const missing = [!roof && 'positive roof footprint', !annualRain && 'sourced annual rainfall',
    !monthlyRain && 'twelve monthly rainfall totals', !dailyUse && 'positive daily water use'].filter(Boolean);
  return { siteId: current.id, roofAreaM2: roof, dailyUseL: dailyUse, annualRainfallMm: annualRain, monthlyRainfallMm: monthlyRain,
    annualHarvest: annualHarvestL === null ? null : { litres: annualHarvestL, runoffCoefficient: runoff },
    collectionLimit: 'Potential roof harvest only. Check roofDrainage in get_design positions for each connection. Water delivered to tanks is unknown.',
    storage, missing,
    storageLimits: storage ? 'Studio models a repeating year with constant daily demand and assumes a generic roof. Treat results as planning estimates. Check site losses, drought risk and demand before buying tanks.'
      : monthlyRain && monthlyRain.value.every(mm => mm === 0) ? 'This rainfall series yields no harvest. Storage alone cannot supply water.'
      : 'Seasonal storage needs twelve monthly rainfall totals, a roof footprint and daily use.',
  };
}

export function registerSiteAnalysis(tool: Tool, store: ConnectorStorage,
  readSite: (store: ConnectorStorage, context: Context, siteId: string) => Promise<SiteEvidence>) {
  tool('get_site_analysis', 'Read Studio’s seasonal sun paths, local and regional wind, and available climate, soil and terrain evidence for the selected site. Report evidence may be historical. No forecast or engineering survey.',
    'field:read', siteInput, false, async ({ siteId }, context) => {
      const site = await readSite(store, context, siteId);
      return analyseSite(site, await sharedReport(store, context, site.current));
    });
  tool('estimate_site_water_harvest', 'Calculate estimated roof catch and seasonal storage with the Studio models. Inputs can override recorded roof area, daily use, or annual or monthly rainfall. Annual rainfall alone cannot size seasonal storage. Read only.',
    'field:read', { ...siteInput, ...waterInputs }, false, async ({ siteId, ...scenario }, context) => {
      const site = await readSite(store, context, siteId);
      return estimateSiteWater(site, await sharedReport(store, context, site.current), scenario);
    });
}
