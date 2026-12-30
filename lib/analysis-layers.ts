import type { SectorModel } from './sector';
import type { SunPath } from './solar';
import type { AnalysisLayer } from '../functions/src/connector/map-sketch-notes';

export const layerNames = ['sector', 'water', 'shade', 'contours'] as const;
export type AnalysisView = Record<AnalysisLayer | 'contours', boolean> & {
  season:'summer' | 'winter' | 'equinox';
  height:string;
  opacity:number;
};

export function analysisView(query: string | null): AnalysisView {
  const keys = new Set(query?.split(','));
  return { sector:keys.has('sector'), water:keys.has('water'), shade:keys.has('shade'), contours:keys.has('contours'),
    season:'winter', height:'', opacity:90 };
}

// Keep the grid mean as supporting evidence when a regional sector exists.
// A mean wind speed is not a measured speed for that regional wind.
export function windForOverlay(model: SectorModel, season: 'summer' | 'winter'): SectorModel['windSummer'] {
  const id = season === 'summer' ? 'summer_cooling' : 'cold_front';
  const wind = model.namedWind.find(entry => entry.id === id);
  return wind ? { bearingDeg:wind.bearingDeg, fromLabel:wind.fromLabel }
    : null;
}

// Footprint depth (hM) and canopy diameter cannot supply a vertical height.
export function noonOffset(sun: SunPath, height: string, mPerPx: number) {
  const h = Number(height);
  if (!(h > 0) || !(mPerPx > 0) || sun.shadowRatio === null || sun.noonAltitudeDeg <= 0) return null;
  const pixels = h * sun.shadowRatio / mPerPx;
  return Number.isFinite(pixels) ? (sun.noonSide === 'overhead' ? 0 : sun.noonSide === 'N' ? pixels : -pixels) : null;
}
