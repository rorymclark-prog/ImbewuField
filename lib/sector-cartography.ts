// Sector Analysis presentation tokens. This module deliberately contains no canvas or DOM code:
// it translates the factual sector model into a stable visual vocabulary for any renderer.

import type { Provenance } from '@/lib/regional-wind';
import type { SectorModel } from '@/lib/sector';

export type SectorVisualKind =
  | 'summer-sun'
  | 'winter-sun'
  | 'midday-sun'
  | 'summer-cooling-wind'
  | 'cold-front-wind'
  | 'berg-wind'
  | 'fire'
  | 'driveway'
  | 'water'
  | 'frost';

export type SectorLegendIcon = 'sun' | 'wind' | 'fire' | 'driveway' | 'water' | 'frost';
export type SectorLineStyle = 'solid' | 'dashed';

export interface SectorStrokeToken {
  color: string;
  labelColor: string;
  width: { minPx: number; frameRatio: number };
  dash: readonly [number, number] | readonly [];
  fillAlpha: number;
  lineStyle: SectorLineStyle;
}

/** The benchmark's visual register, kept separate from factual bearings and source data. */
export const SECTOR_STYLES: Readonly<Record<SectorVisualKind, SectorStrokeToken>> = {
  'summer-sun': { color: '#F7C97E', labelColor: '#F7C97E', width: { minPx: 3, frameRatio: 0.005 }, dash: [], fillAlpha: 0, lineStyle: 'solid' },
  'winter-sun': { color: '#F5DFA6', labelColor: '#F5DFA6', width: { minPx: 3, frameRatio: 0.005 }, dash: [], fillAlpha: 0, lineStyle: 'solid' },
  'midday-sun': { color: '#F7C97E', labelColor: '#F7C97E', width: { minPx: 3.5, frameRatio: 0.0045 }, dash: [], fillAlpha: 0, lineStyle: 'solid' },
  'summer-cooling-wind': { color: '#25BFC0', labelColor: '#9EF3EA', width: { minPx: 7, frameRatio: 0.0056 }, dash: [14, 7], fillAlpha: 0.14, lineStyle: 'dashed' },
  'cold-front-wind': { color: '#4D8FE0', labelColor: '#B9D7FF', width: { minPx: 7, frameRatio: 0.0056 }, dash: [14, 7], fillAlpha: 0.14, lineStyle: 'dashed' },
  'berg-wind': { color: '#E08B24', labelColor: '#FFC071', width: { minPx: 7, frameRatio: 0.0056 }, dash: [14, 7], fillAlpha: 0.15, lineStyle: 'dashed' },
  fire: { color: '#E7562D', labelColor: '#FFAA8E', width: { minPx: 3, frameRatio: 0.0038 }, dash: [10, 5], fillAlpha: 0.12, lineStyle: 'dashed' },
  driveway: { color: '#B1B7BD', labelColor: '#E2E6EA', width: { minPx: 3, frameRatio: 0.0036 }, dash: [], fillAlpha: 0, lineStyle: 'solid' },
  water: { color: '#3A8EC4', labelColor: '#8FD0F0', width: { minPx: 3, frameRatio: 0.004 }, dash: [8, 6], fillAlpha: 0, lineStyle: 'dashed' },
  frost: { color: '#9FD0E8', labelColor: '#CDE7FA', width: { minPx: 2.4, frameRatio: 0.0034 }, dash: [3, 4], fillAlpha: 0, lineStyle: 'dashed' },
};

export interface SectorPresentation {
  key: string;
  kind: SectorVisualKind;
  label: string;
  icon: SectorLegendIcon;
  style: SectorStrokeToken;
  priority: number;
  provenance: Provenance;
  bearings: readonly number[];
  halfWidthDeg?: number;
  sourceKey?: string;
}

export interface SectorEvidenceSummary {
  propertyEvidence: readonly string[];
  missingEvidence: readonly string[];
  headline: string;
  footer: string;
}

/**
 * Makes the distinction between property evidence and regional context impossible to miss.
 * A regional wind profile may legitimately look similar across nearby properties; this status
 * prevents that shared context from masquerading as a complete property-specific analysis.
 */
export function sectorEvidenceSummary(model: SectorModel): SectorEvidenceSummary {
  const propertyEvidence = ['latitude sun path'];
  const missingEvidence: string[] = [];

  if (model.water) propertyEvidence.push('terrain fall');
  else missingEvidence.push('terrain / slope');

  if (model.driveway) propertyEvidence.push('traced driveway access');

  if (model.siteWindEvidence) propertyEvidence.push('coordinate climate grid');
  else missingEvidence.push('coordinate climate grid');

  const headline = missingEvidence.length > 0
    ? `Property analysis incomplete · missing ${missingEvidence.join(' + ')}`
    : `Property evidence: ${propertyEvidence.join(', ')}`;
  const footer = missingEvidence.length > 0
    ? `PROPERTY DATA INCOMPLETE — missing ${missingEvidence.join(' and ')}. Open this property on the map to fetch its site analysis before making design decisions.`
    : `PROPERTY-SPECIFIC EVIDENCE — ${propertyEvidence.join(', ')}.`;

  return { propertyEvidence, missingEvidence, headline, footer };
}

const WIND_KIND: Record<string, SectorVisualKind> = {
  summer_cooling: 'summer-cooling-wind',
  cold_front: 'cold-front-wind',
  berg: 'berg-wind',
};

const WIND_PRIORITY: Record<string, number> = {
  summer_cooling: 30,
  cold_front: 31,
  berg: 32,
};

function entry(
  key: string,
  kind: SectorVisualKind,
  label: string,
  icon: SectorLegendIcon,
  priority: number,
  provenance: Provenance,
  bearings: readonly number[],
  halfWidthDeg?: number,
  sourceKey?: string,
): SectorPresentation {
  return { key, kind, label, icon, style: SECTOR_STYLES[kind], priority, provenance, bearings, halfWidthDeg, sourceKey };
}

/**
 * Builds benchmark-oriented presentation records without changing the sector model.
 * Missing model fields produce no record: absence is data, not a reason to guess.
 */
export function presentSectorCartography(model: SectorModel): SectorPresentation[] {
  const result: SectorPresentation[] = [];
  const addSun = (key: 'summer' | 'winter', kind: 'summer-sun' | 'winter-sun', priority: number) => {
    const path = model.solar[key];
    if (path.sunriseAzDeg == null || path.sunsetAzDeg == null || !path.riseLabel16 || !path.setLabel16) return;
    result.push(entry(
      `${key}-sun`, kind, `${key[0].toUpperCase()}${key.slice(1)} sun — ${path.riseLabel16} → ${path.noonSide} → ${path.setLabel16}`,
      'sun', priority, 'computed', [path.sunriseAzDeg, path.sunsetAzDeg], undefined,
    ));
  };
  addSun('summer', 'summer-sun', 10);
  addSun('winter', 'winter-sun', 11);

  const middayBearings = model.sun.middayFrom === 'mixed' ? [0, 180] : [model.sun.middayFrom === 'N' ? 0 : 180];
  result.push(entry('midday-sun', 'midday-sun', `Midday sun — ${model.sun.middayFrom}`, 'sun', 12, 'computed', middayBearings));

  for (const wind of model.namedWind) {
    const kind = WIND_KIND[wind.id];
    if (!kind) continue;
    result.push(entry(`wind:${wind.id}`, kind, `${wind.title} — ${wind.fromLabel}`, 'wind', WIND_PRIORITY[wind.id] ?? 30, wind.provenance, [wind.bearingDeg], wind.halfWidthDeg, wind.sourceKey));
  }
  if (model.fire) result.push(entry('fire', 'fire', `Fire approach — ${model.fire.fromLabel}`, 'fire', 40, model.fire.provenance, [model.fire.bearingDeg], model.fire.halfWidthDeg, model.fire.sourceKey));
  if (model.driveway) result.push(entry('driveway', 'driveway', `Driveway access, dust & noise — ${model.driveway.fromLabel}`, 'driveway', 50, model.driveway.provenance, [model.driveway.bearingDeg], model.driveway.halfWidthDeg));
  if (model.water) result.push(entry('water', 'water', `Terrace fall ~${model.water.slopePct.toFixed(0)}%${model.water.indicative ? ' (indicative)' : ''}`, 'water', 60, 'computed', [model.water.downhillBearingDeg]));
  if (model.frost) result.push(entry('frost', 'frost', 'Cold-air drainage (inferred)', 'frost', 70, 'computed', [model.frost.downhillBearingDeg]));
  return result;
}

/** Key wording for one sector, shared by the exact sheet and the AI guide. A regional pattern must
 * say so in its own words, because the AI page does not carry the exact sheet's footnote mark. */
export function sectorKeyText(key: string, from: string): string {
  switch (key) {
    case 'wind:summer_cooling': return `Regional summer cooling wind — ${from}`;
    case 'wind:cold_front': return `Regional cold front — driving rain — ${from}`;
    case 'wind:berg': return `Regional berg wind — ${from}`;
    case 'fire': return `Regional fire approach (${from})`;
    case 'driveway': return `Driveway access — dust & noise — ${from}`;
    default: throw Error('No sector key wording for ' + key);
  }
}

/**
 * The two seasonal paths share one centre, so their radius is part of the message rather than
 * decoration: the lower, shorter winter path belongs INSIDE the high summer path. Keeping this
 * calculation here prevents the exact sheet and Studio overlay from quietly teaching opposite
 * readings of the same solar model.
 */
export function seasonalSunArcRadii(
  ringRadius: number,
  arrowLength: number,
  noonIconRadius: number,
): { summerR: number; winterR: number } {
  const safeRing = Number.isFinite(ringRadius) && ringRadius > 0 ? ringRadius : 0;
  const safeArrow = Number.isFinite(arrowLength) && arrowLength > 0 ? arrowLength : 0;
  const safeIcon = Number.isFinite(noonIconRadius) && noonIconRadius > 0 ? noonIconRadius : 0;
  const winterR = safeRing + safeArrow * 0.30;
  // The marker gap is a paint-time clearance only. It must push summer outward, never put the
  // winter sun outside the path it is meant to describe.
  const summerR = Math.max(safeRing + safeArrow * 0.62, winterR + safeIcon * 2.6);
  return { summerR, winterR };
}

export function sectorStrokeWidth(kind: SectorVisualKind, frameWidthPx: number): number {
  const token = SECTOR_STYLES[kind].width;
  return Math.max(token.minPx, frameWidthPx * token.frameRatio);
}

export function sectorFillColor(kind: SectorVisualKind): string {
  const token = SECTOR_STYLES[kind];
  return `${token.color}${Math.round(token.fillAlpha * 255).toString(16).padStart(2, '0')}`;
}
