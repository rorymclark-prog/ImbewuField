import { WORLDVEG_KENYA_CABBAGE_SOURCE } from './worldveg-kenya-sources';
import type { ProvisionalEvidenceContext, ProvisionalFieldCandidate } from '../provisional-crop-planning';

export { WORLDVEG_KENYA_CABBAGE_SOURCE };

export function worldvegKenyaCabbageReference(countryCode: string | null, cropKey: string) {
  return countryCode === 'KE' && cropKey === 'cabbage' ? WORLDVEG_KENYA_CABBAGE_SOURCE : null;
}

export function worldvegKenyaCabbageRegionMatches(region: string | null): boolean {
  // This matches an explicit grower description only. Do not infer central Kenya
  // from coordinates, county names, interface language, or country selection.
  return typeof region === 'string' && region.trim().toLowerCase() === 'central kenya';
}

/** An explicit preview choice, not automatic admission of handbook agronomy.
 * The grower's region description is unverified; downstream gates stay intact. */
export function worldvegKenyaCabbageCandidates(context: ProvisionalEvidenceContext, cropKey: string,
  recordedAt: string, useMethodReference: boolean): readonly ProvisionalFieldCandidate[] {
  if (!useMethodReference || !worldvegKenyaCabbageReference(context.countryCode, cropKey)
    || !worldvegKenyaCabbageRegionMatches(context.agriculturalRegionReference)) return [];
  return [{ id: 'worldveg-ke-24-1077-cabbage-transplant', field: 'establishment', cropKey: 'cabbage',
    tier: 'local-public-evidence', input: { state: 'provided', value: 'transplant', unit: 'method',
      provenance: { kind: 'external-reference', recordedAt, reference: 'Publication 24-1077, p35 (PDF page39), Transplanting',
        sourceUrl: WORLDVEG_KENYA_CABBAGE_SOURCE.url } },
    geography: { kind: 'region', countryCode: 'KE', regionReference: context.agriculturalRegionReference! },
    establishment: 'transplant', waterRegime: 'any', temporalScope: { kind: 'recurring-season' },
    source: WORLDVEG_KENYA_CABBAGE_SOURCE, reuseReview: 'reviewed', assumptions: [
      'Grower chose the WorldVeg method reference for this preview. The central Kenya region description is grower-supplied, not independently verified.',
      'The source describes field transplanting at 4–5 true leaves. This is a growth stage, not a number of nursery days.',
      'Spacing is variety-dependent and lacks named axes; no plant density is derived. Bed preparation lead time is not seedling age.',
      WORLDVEG_KENYA_CABBAGE_SOURCE.missingDataBehavior,
      WORLDVEG_KENYA_CABBAGE_SOURCE.limitations,
    ] }];
}
