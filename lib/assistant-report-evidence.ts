import { isValidLocationData } from './last-site';
import { locationDataCacheKey } from './location-cache-key';
import type { SavedReport } from './saved-reports';
import { annualRainfallMm, sourcedMonthlyRainfall, monthlyTemperatureStatus, recordMinimumC, modelledWindSpeed, reportClimateLabels } from './climate-temperature';
import { reportTerrainValues } from './report-risk';
import { normaliseReportSiteFacts, normaliseMarketEvidence } from './report-site-facts';
import { resolveSiteEcology } from './site-ecology';
import { siteClimateFromLocationData } from './site-climate';
import { BIOMES, isWithinSouthAfrica } from './biome';
import { readPowerTemperatureEvidence } from './power-temperature-evidence';

export interface AssistantEvidenceValue {
  value: number | string | number[];
  source: string;
  kind: 'modelled' | 'reported' | 'mapped';
  unit?: string;
}
export interface AssistantReportEvidence {
  schemaVersion: 1;
  climate: Record<string, AssistantEvidenceValue>;
  terrain: Record<string, AssistantEvidenceValue>;
  soil: Record<string, AssistantEvidenceValue>;
  ecology: Record<string, AssistantEvidenceValue>;
  site: Record<string, AssistantEvidenceValue>;
  market: { recorded: boolean; hasNotes: boolean; hasSource: boolean; observedOn: string | null; kind: 'reported'; source: 'grower-reported-unverified' };
  limitations: string[];
}

/** A saved snapshot is evidence, not permission to send its prose, contacts or images.
 * Free text is deliberately omitted rather than relying on a fragile PII scrubber.
 * Existing report gates remain the authority for whether a number has provenance. */
export function reportEvidence(report: Pick<SavedReport, 'location' | 'facts' | 'origin'>): AssistantReportEvidence {
  const out: AssistantReportEvidence = {
    schemaVersion: 1, climate: {}, terrain: {}, soil: {}, ecology: {}, site: {},
    market: { recorded: false, hasNotes: false, hasSource: false, observedOn: null, kind: 'reported', source: 'grower-reported-unverified' },
    limitations: [
      'This snapshot records an earlier report. Confirm conditions in the field.',
      'Modelled climate and terrain do not establish farm frost, erosion, drainage or earthworks suitability.',
      'Annual rainfall does not establish seasonal water adequacy or required storage.',
      'Check which mapped features exist and where the surveyed boundaries lie.',
      'Reported laboratory attribution does not verify the original result or sample correspondence.',
      'Market flags only record what the report contained. Verify prices and buyers separately.',
    ],
  };
  // Prepared examples cannot be relabelled as evidence from an owner's farm.
  if (!report || (report.origin !== undefined && report.origin !== 'generated')
    || !report.location || typeof report.location !== 'object') return out;
  const l = report.location;
  const add = (section: Record<string, AssistantEvidenceValue>, key: string, value: number | string | number[] | null | undefined,
    source: string, kind: AssistantEvidenceValue['kind'], unit?: string) => {
    if (value === null || value === undefined || (typeof value === 'number' && !Number.isFinite(value))) return;
    section[key] = { value: Array.isArray(value) ? [...value] : value, source, kind, ...(unit ? { unit } : {}) };
  };
  const rainSource = l.rainfall?.rainfallSource;
  const rainKind = rainSource === 'grower-entered' ? 'reported' : 'modelled';
  const rain = annualRainfallMm(l.rainfall);
  const months = sourcedMonthlyRainfall(l.rainfall);
  if (rainSource && (rain !== null || months !== null)) {
    add(out.climate, 'annualRainfallMm', rain, rainSource, rainKind, 'mm/year');
    add(out.climate, 'monthlyRainfallMm', months, rainSource, rainKind, 'mm/month; January–December');
  }
  if (monthlyTemperatureStatus(l.climate) === 'complete') {
    add(out.climate, 'monthlyTemperatureC', l.climate.monthlyTemp, 'nasa-power', 'modelled', '°C; January–December');
    const receipt = readPowerTemperatureEvidence(l.climate.monthlyTempReference, l.climate.monthlyTempSnapshot,
      { latitude: l.lat, longitude: l.lon })?.receipt;
    if (receipt) {
      add(out.climate, 'temperaturePeriodStart', receipt.period.start, 'nasa-power retained temperature receipt', 'modelled');
      add(out.climate, 'temperaturePeriodEnd', receipt.period.end, 'nasa-power retained temperature receipt', 'modelled');
    }
    const code = reportClimateLabels(l).koppen;
    if (code && /^(Af|Am|Aw|As|B[SW][hk]|C[fsw][abc]|D[fsw][abcd]|E[FT])$/.test(code)) {
      add(out.climate, 'koppen', code, 'nasa-power climate classification', 'modelled');
    }
  }
  add(out.climate, 'recordMinimumC', recordMinimumC(l.climate), 'nasa-power grid record minimum; not farm frost frequency', 'modelled', '°C');
  add(out.climate, 'windSpeedMs', modelledWindSpeed(l.climate), 'nasa-power 2 m estimate; coverage may be partial', 'modelled', 'm/s');

  // Keep the crop planner's frost column distinct from the season in which rain falls.
  const calendar = siteClimateFromLocationData(l, l.lat);
  if (calendar) {
    const provenance = 'ImbewuField planner from ' + calendar.rainfallSource + ' rainfall and NASA POWER temperatures';
    add(out.climate, 'rainSeason', calendar.rainSeason, provenance, 'modelled');
    add(out.climate, 'plannerColumn', calendar.pattern, provenance, 'modelled');
    add(out.climate, 'alternativeColumn', calendar.closeCall, provenance, 'modelled');
  }

  const e = l.elevation;
  // Legacy fallbacks have plausible zeroes but no sampling receipt.
  if (e && Number.isFinite(e.sampleBaselineM) && e.sampleBaselineM! > 0
    && ['site-local-indicative', 'unconfirmed'].includes(e.directionConfidence ?? '')) {
    const t = reportTerrainValues(e);
    const source = 'OpenTopoData SRTM30m; coarse grid; confirm on site';
    add(out.terrain, 'sampleBaselineM', e.sampleBaselineM, source, 'modelled', 'm');
    add(out.terrain, 'directionConfidence', e.directionConfidence, source, 'modelled');
    add(out.terrain, 'elevationM', t.elevationM, source, 'modelled', 'm');
    add(out.terrain, 'slopeDeg', t.slopeDeg, source, 'modelled', 'degrees');
    add(out.terrain, 'slopePct', t.slopePct, source, 'modelled', '%');
    if (e.directionConfidence === 'site-local-indicative' && t.aspectLabel !== undefined
      && Number.isFinite(e.aspectDeg) && e.aspectDeg >= 0 && e.aspectDeg < 360) {
      add(out.terrain, 'aspectDeg', e.aspectDeg, source, 'modelled', 'degrees clockwise from north');
    }
  }
  const soil = l.soil;
  const soilGrids = 'SoilGrids model, not a field sample';
  if (soil?.soilSource === 'lab' || soil?.soilSource === 'soilgrids') {
    const source = soil.soilSource === 'lab'
      ? 'Laboratory attribution; original report and sample/site correspondence not verified here'
      : soilGrids;
    const kind = soil.soilSource === 'lab' ? 'reported' : 'modelled';
    if (Number.isFinite(soil.ph) && soil.ph > 0 && soil.ph <= 14) add(out.soil, 'ph', soil.ph, source, kind);
    if (Number.isFinite(soil.organicCarbon) && soil.organicCarbon >= 0 && soil.organicCarbon <= 100) {
      add(out.soil, 'organicCarbonPercent', soil.organicCarbon, source, kind, '% organic carbon');
    }
  }
  // Only modelled fields use the SoilGrids units. Never copy a free-text lab texture.
  if (soil?.soilSource === 'soilgrids') {
    for (const key of ['clay', 'sand', 'silt'] as const) {
      const percent = soil[key];
      if (Number.isFinite(percent) && percent >= 0 && percent <= 100) {
        add(out.soil, key + 'Percent', percent, soilGrids, 'modelled', '%');
      }
    }
  }
  if (l.biome && l.biomeSource === 'sanbi' && isWithinSouthAfrica(l.lat,l.lon)) {
    const ecology = resolveSiteEcology(l.biome, l.vegetation);
    // Registry names are safe structured labels; a custom vegetation name may contain PII.
    const known = Object.values(BIOMES).find(b => b.name === ecology.biomeName);
    if (known && known !== BIOMES.OUTSIDE) add(out.ecology, 'biome', known.name, 'SANBI mapped ecology', 'mapped');
  }
  const facts = normaliseReportSiteFacts(report.facts);
  add(out.site, 'boundaryAreaM2', facts?.boundary?.areaM2, 'saved report traced boundary; not surveyed', 'mapped', 'm²');
  add(out.site, 'roofAreaM2', facts?.roof?.areaM2, 'saved report roof footprint', 'mapped', 'm²');
  const market = normaliseMarketEvidence(facts?.marketEvidence);
  if (market) out.market = { recorded: true, hasNotes: !!market.notes, hasSource: !!market.source,
    observedOn: market.observedOn ?? null, kind: 'reported', source: 'grower-reported-unverified' };
  return out;
}

/** The public map cache is keyed by location, not by account. Only project
 * provider figures from this exact pin. Never fall back to the last site,
 * a survey, lab results, grower edits or the display defaults. */
export function mapEvidence(place: { lat: number; lon: number }, raw: string | null): AssistantReportEvidence | null {
  if (!raw) return null;
  try {
    const location: unknown = JSON.parse(raw);
    if (!isValidLocationData(location) ||
        locationDataCacheKey(location.lat, location.lon) !== locationDataCacheKey(place.lat, place.lon)) return null;
    const projected = reportEvidence({ location: {
      ...location,
      rainfall: { ...location.rainfall, rainfallSource:
        ['nasa-power', 'open-meteo'].includes(location.rainfall.rainfallSource ?? '') ? location.rainfall.rainfallSource : undefined },
      soil: { ...location.soil, soilSource: location.soil.soilSource === 'soilgrids' ? 'soilgrids' : 'estimate' },
    } });
    if (!Object.keys(projected.soil).length && !Object.keys(projected.climate).length) return null;
    projected.limitations = [
      'Owner-shared map estimates. Snapshot date is the copy date. Original cache age is unknown.',
      'Check soil on site. Mapped climate cannot establish local frost, drainage or irrigation needs.',
    ];
    return projected;
  } catch {
    return null;
  }
}
