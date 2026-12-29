import { z } from 'zod';
import { CROPS, cropByKey, FROST_FREE_CALENDAR_CITED, hasVerifiedSchedule, MONTHS_SHORT, type RainPattern } from '../../../lib/crop-catalog';
import { sowMarksForPattern } from '../../../lib/crop-calendar';
import { priceDateLabel, priceFor } from '../../../lib/crop-price-reference';
import { resolvePlanningSupport } from '../../../lib/international/planning-policy';
import { SOWING_CALENDAR_OPTIONS, SOWING_CALENDAR_LABEL } from '../../../lib/sowing-calendar-options';
import { selected, type Tool } from './authoring';
import { fail } from './policy';
import type { ConnectorStorage, Context } from './storage';

const cropKeys = z.array(z.string().min(1).max(80)).min(1).max(20).optional()
  .describe('Exact crop keys from this reference. Omit to discover crop keys and names.');
const calendarInput = {
  siteId: selected.siteId.optional(),
  reference: z.literal('south-african-reference').optional()
    .describe('Choose explicitly for a general South African reference without a saved site.'),
  calendar: z.enum(['summer', 'mild-frost', 'all-year', 'winter']).optional()
    .describe('Grower-selected sowing calendar. Omit to read the choices and evidence limits before selecting.'),
  month: z.number().int().min(1).max(12).optional().describe('Calendar month number, January=1.'),
  cropKeys,
};

type CalendarRequest = z.output<z.ZodObject<typeof calendarInput>>;

function selectedCrops(keys: string[] | undefined) {
  if (!keys) return CROPS;
  return [...new Set(keys)].map(key => {
    const crop = cropByKey(key);
    if (!crop) fail(`Unknown catalogue crop key: ${key}. Omit cropKeys to read the catalogue.`, 404);
    return crop;
  });
}

async function calendarContext(store: ConnectorStorage, c: Context, a: CalendarRequest) {
  if (a.siteId && a.reference) fail('Choose an authorised saved site or a general South African reference.');
  if (a.siteId) {
    await store.requireSite(c, a.siteId);
    const savedPlaces = (await store.map(c.grant.uid, 'places').get()).data()?.places;
    const places = Array.isArray(savedPlaces) ? savedPlaces.filter(p => p && typeof p === 'object') : [];
    const { allowCataloguePlanning, mode, reason, siteCountry } = resolvePlanningSupport({ places, siteId: a.siteId });
    // Free-text jurisdiction and region labels are unnecessary to establish this permission.
    return { allowCataloguePlanning, mode, reason, siteId: a.siteId,
      countryStatus: siteCountry.status, countryCode: siteCountry.context?.countryCode ?? null };
  }
  if (a.reference) return {
    allowCataloguePlanning: true, mode: 'south-african-reference',
    reason: 'Using the selected general South African reference. Confirm the calendar fits local growing conditions.',
  };
  return { allowCataloguePlanning: false, mode: 'unavailable',
    reason: 'Choose an authorised saved site or explicitly select the general South African reference.' };
}

function sowingWindow(crop: (typeof CROPS)[number], calendar: RainPattern, month?: number) {
  const sowingMonths = sowMarksForPattern(crop.key, calendar).flatMap((mark, i) => mark === 'B' ? [i + 1] : []);
  return {
    cropKey: crop.key,
    name: crop.name,
    sowingMonths,
    ...(month === undefined ? {} : { inCatalogueWindow: sowingMonths.includes(month) }),
    catalogueSchedulingAvailable: hasVerifiedSchedule(crop),
    ...(calendar === 'all-year' ? { frostFreeCalendarCited: FROST_FREE_CALENDAR_CITED.has(crop.key) } : {}),
  };
}

export function registerPlanningReference(tool: Tool, store: ConnectorStorage, origin: string) {
  tool('get_planting_calendar', 'Read South African catalogue sowing windows for a grower-selected calendar. A saved site requires grower-confirmed South African planning support. For a general lookup confirm the South African reference. No farm calendar, field suitability or harvest dates are inferred.', 'field:read', calendarInput, false,
    async (a: CalendarRequest, c) => {
      const context = await calendarContext(store, c, a);
      const planner = new URL('/facilitator/crops', origin);
      if (a.siteId) planner.searchParams.set('canvasSite', a.siteId);
      const base = { context, source: 'ImbewuField South African crop catalogue', appUrl: new URL('/calendar', origin).href,
        ...(a.siteId ? { plannerUrl: planner.href } : {}) };
      if (!context.allowCataloguePlanning || !a.calendar) return {
        ...base, status: context.allowCataloguePlanning ? 'choose-calendar' : 'choose-supported-context',
        calendarOptions: context.allowCataloguePlanning || !a.siteId ? SOWING_CALENDAR_OPTIONS : [],
        crops: [],
      };
      const calendar = a.calendar;
      const month = a.month;
      const crops = selectedCrops(a.cropKeys).map(crop => sowingWindow(crop, calendar, month));
      return {
        ...base,
        status: 'catalogue-reference',
        calendar: { key: calendar, label: SOWING_CALENDAR_LABEL[calendar], selection: 'explicit' },
        month: month === undefined ? null : { number: month, label: MONTHS_SHORT[month - 1] },
        crops: month === undefined || a.cropKeys ? crops : crops.filter(crop => crop.inCatalogueWindow === true),
        limits: [
          'Months are catalogue sowing windows numbered January=1 to December=12. Confirm local frost, water and cultivar before sowing.',
          'An empty window supplies no sowing month. Catalogue scheduling may be held where timing or spacing evidence is incomplete.',
          ...(calendar === 'all-year' ? ['For crops marked frostFreeCalendarCited=false, the hot-area window lacks a crop-specific citation in this calendar. Check locally before relying on it.'] : []),
          'The farm’s stored calendar choice and cached climate on its device are outside this lookup.',
        ],
      };
    });

  tool('get_crop_reference_prices', 'Look up ImbewuField’s dated South African reference retail and wholesale prices per kilogram, with confidence and research date. These are historical references. For current local prices or your own price edits use the app and confirm with buyers.', 'field:read', { cropKeys }, false,
    async ({ cropKeys: keys }: { cropKeys?: string[] }) => ({
      source: 'ImbewuField Farm gate prices', market: 'South Africa', currency: 'ZAR', unit: 'kg',
      status: 'historical-reference', appUrl: new URL('/prices', origin).href,
      crops: selectedCrops(keys).map(crop => {
          const price = priceFor(crop.key, {});
          return {
            cropKey: crop.key, name: crop.name,
            referencePrice: price ? { ...price, pricedAt: priceDateLabel(price) } : null,
          };
        }).filter(crop => keys || crop.referencePrice !== null).sort((a, b) => a.name.localeCompare(b.name)),
      confidence: {
        sourced: 'Both figures trace to dated sources.',
        estimated: 'At least one figure is derived or a rough estimate.',
        recommended: 'Reference average or estimate from the figures available. Confirm it locally.',
      },
      limit: 'Farm-gate receipts, buyer quotes, current market prices and device price overrides are outside this reference.',
    }));
}
