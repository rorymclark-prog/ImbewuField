/**
 * Pure crop/price lookup for CropPriceGuide.tsx.
 *
 * WHY THIS IS A SEPARATE .ts FILE, NOT PART OF THE .tsx COMPONENT
 * ───────────────────────────────────────────────────────────────
 * Node's built-in type stripping cannot load `.tsx` (it does not parse JSX), so anything that
 * needs a `node --test` unit test has to live in a plain `.ts` module — same split as
 * components/network/FarmerPanel.format.ts. Everything here is pure — no React, no I/O — which
 * keeps tests/farm-gate-prices.test.ts a millisecond-scale test with no DOM.
 */
import { CROPS, type CropDef } from '@/lib/crop-catalog';
import { priceFor, type CropPrice } from '@/lib/crop-prices';
import { produceLabel } from '@/lib/produce-label';

export { PRICE_SNAPSHOT_DATE, PRICE_SNAPSHOT_MONTHS, priceDateLabel } from '@/lib/crop-price-reference';

export interface PricedCrop {
  key: string;
  name: string;
  icon: string;
  price: CropPrice;
}

/**
 * Every catalog crop that actually has a usable price right now — a farmer's own edit
 * (priceFor checks overrides first, same source of truth as the rest of the app) or the
 * researched default. Herbs like coriander are deliberately unpriced (see UNPRICED_CROPS in
 * lib/crop-prices.ts) and a few catalog crops (e.g. oats) simply have no researched default
 * either; both are left out here rather than shown as a crop a farmer can tap into a dead end.
 * Sorted by name so a farmer can find a crop by scanning, not by remembering catalog planting
 * order — same reasoning as components/exchange/NewListingForm.tsx's cropOptions.
 */
// zu-11 / ux-18: `name` now comes from the shared produceLabel() helper (lib/produce-label.ts)
// rather than the catalog's own English-only `crop.name`, so /prices spells a crop the same way
// Home, /calendar and Records do, once an isiZulu name is known. `lang` defaults to 'en' so the
// existing (English-only) callers — tests/farm-gate-prices.test.ts among them — are unaffected.
export function pricedCropList(overrides: Record<string, CropPrice>, lang: string = 'en'): PricedCrop[] {
  return CROPS.map((crop) => ({ crop, price: priceFor(crop.key, overrides) }))
    .filter((entry): entry is { crop: CropDef; price: CropPrice } => entry.price !== null)
    .map(({ crop, price }) => ({ key: crop.key, name: produceLabel(crop.key, lang), icon: crop.icon, price }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** "5.5" not "5.50", "61" not "61.00" — the price book's own values (see lib/crop-prices.ts)
 *  are already clean to at most two decimals (most to one; turnip's 5.12 is the traded figure to
 *  the cent); this just avoids a trailing ".00" on the common case without reaching for a locale
 *  formatter this screen doesn't otherwise need. */
export function formatPrice(n: number): string {
  return String(Math.round(n * 100) / 100);
}
