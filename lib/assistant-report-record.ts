import { canonicalCoordinateSiteId } from './site-id';

// Bind the copy both to a saved place and to its pin. Moving a pin must never make
// the previous site's evidence appear to describe the new one.
export function reportShareDocument(placeId: unknown) {
  return typeof placeId === 'string' && /^[a-zA-Z0-9:_.,-]{1,160}$/.test(placeId)
    ? 'assistant-report-' + placeId : null;
}

export const SHARE_TEXT_LIMIT = 48000;

export function matchesReportPin(places: unknown, placeId: string, siteId: string) {
  if (!canonicalCoordinateSiteId(siteId) || !Array.isArray(places)) return false;
  const matches = places.filter(p => p && typeof p.lat === 'number' && typeof p.lon === 'number' &&
    'site:' + p.lat.toFixed(5) + ',' + p.lon.toFixed(5) === siteId);
  return matches.length === 1 && matches[0].id === placeId && places.filter(p => p?.id === placeId).length === 1;
}
