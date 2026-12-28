import { activeAccountLocalStorageKey } from './account-local-storage';
import type { CropPrice } from './crop-price-reference';
export { DEFAULT_CROP_PRICES, UNPRICED_CROPS, priceFor, type CropPrice } from './crop-price-reference';

const PRICE_OVERRIDES_KEY = 'imbewu_crop_price_overrides_v1';

export function loadCropPriceOverrides(): Record<string, CropPrice> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(
      activeAccountLocalStorageKey(PRICE_OVERRIDES_KEY),
    );
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return {};
    // A ZERO OR NEGATIVE OVERRIDE IS NOT AN OPINION ABOUT PRICE, IT IS A BROKEN FIELD.
    //
    // Both editor inputs coerced with `Number(value) || 0` and wrote through on every keystroke, so
    // clearing a field to retype it persisted `0`. priceFor() falls back with `??`, which only
    // treats null/undefined as missing, so a stored 0 permanently shadowed the researched default —
    // and there is no reset control on the page, so it could not be undone. Every month of that crop
    // then contributed R0 to the income chart and to the year estimate, with no per-crop tooltip to
    // show which crop had gone silent.
    //
    // Dropped on READ as well as on write, because the bad values already in farmers' browsers have
    // to heal themselves; a write-side guard alone would only protect people who had not hit it yet.
    return Object.fromEntries(
      Object.entries(parsed as Record<string, unknown>).filter(([, v]) => isUsablePrice(v)),
    ) as Record<string, CropPrice>;
  } catch {
    return {};
  }
}

/** A price a farmer could actually sell at: both figures present, finite and above zero. */
export function isUsablePrice(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const p = value as { retailPerKg?: unknown; wholesalePerKg?: unknown };
  const ok = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n > 0;
  return ok(p.retailPerKg) && ok(p.wholesalePerKg);
}

/**
 * A farmer's own edited price, stripped of the price book's research provenance.
 *
 * THE EDITOR BUILDS AN OVERRIDE BY SPREADING THE RESEARCHED DEFAULT — `{ ...price,
 * retailPerKg: Number(...) }` in app/facilitator/crops/page.tsx. Without this, a farmer who
 * corrects turnip today keeps the book's `pricedAt`, and the farm-gate card then prints
 * "Priced 19 August 2026" directly under a number the farmer typed this morning: a freshness
 * claim about a figure that has nothing to do with that date. The editor already downgrades
 * `confidence` to 'estimated' at the input for the same reason; this is the other half of the
 * same provenance reset, kept here so it holds for every caller and not just that one handler.
 */
export function asFarmerOwnPrice(price: CropPrice): CropPrice {
  const { pricedAt: _researchDate, ...own } = price;
  return own;
}

export function saveCropPriceOverrides(overrides: Record<string, CropPrice>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  // Never persist an unusable override — see isUsablePrice. Dropping the key restores the
  // researched default, which is the only "reset" the editor has. Stored overrides are the
  // farmer's own numbers by definition, so none of them keeps the book's research date.
  overrides = Object.fromEntries(
    Object.entries(overrides ?? {})
      .filter(([, v]) => isUsablePrice(v))
      .map(([k, v]) => [k, asFarmerOwnPrice(v as CropPrice)]),
  ) as Record<string, CropPrice>;
  try {
    window.localStorage.setItem(
      activeAccountLocalStorageKey(PRICE_OVERRIDES_KEY),
      JSON.stringify(overrides),
    );
  } catch {
    // Quota exceeded or storage unavailable — fail silently, same as saveCropPlan.
  }
}
