import { z } from 'zod';
import { southAfricanTodayISODate } from '../../../lib/field-teams';
import { productionAreaSummary, type ProductionSite } from '../../../lib/production-sites';
import { fail } from './policy';

const date = z.iso.date();
const period = z.object({ from: date, through: date }).strict();
export const productionCoveragePeriods = z.object({ earlier: period, later: period }).strict();
export type ProductionCoveragePeriods = z.infer<typeof productionCoveragePeriods>;

/** Scope and validate rows through productionRows before calling. The register
 * holds one current observation per garden, which may replace an older one. */
export function programmeProductionCoverage(
  rows: readonly ProductionSite[],
  periods: ProductionCoveragePeriods,
  publishedOnly: boolean,
  today = southAfricanTodayISODate(),
) {
  const parsed = productionCoveragePeriods.safeParse(periods);
  if (!parsed.success) fail('Enter valid production coverage dates as YYYY-MM-DD.');
  const { earlier, later } = parsed.data;
  if (earlier.from > earlier.through || later.from > later.through || earlier.through >= later.from)
    fail('Choose two ordered, non-overlapping production coverage periods.');
  if (later.through > today) fail('Production coverage periods must end today or earlier.');

  const eligible = publishedOnly ? rows.filter(row => row.published) : rows;
  const summarise = (window: z.infer<typeof period>) => {
    const summary = productionAreaSummary(eligible.filter(row =>
      row.observedOn >= window.from && row.observedOn <= window.through));
    const { sites, firstObserved, lastObserved, vegetableM2, stapleM2, combinedM2, hectares } = summary;
    return {
      ...window,
      sites,
      // Publication authorises inclusion in the whole-organisation funder total.
      // Date slicing that total could isolate one garden's measurement.
      ...(publishedOnly ? {} : {
        firstObserved,
        lastObserved,
        recordedArea: sites ? { vegetableM2, stapleM2, combinedM2, hectares } : null,
      }),
    };
  };
  const earlierCoverage = summarise(earlier);
  const laterCoverage = summarise(later);
  return {
    basis: 'Current production-area register. Each garden appears once, by its observation date. The windows describe evidence coverage and cannot measure production change or impact.',
    visibility: publishedOnly ? 'published' as const : 'organisation' as const,
    asOf: today,
    earlier: earlierCoverage,
    later: laterCoverage,
    sitesOutsidePeriods: eligible.length - earlierCoverage.sites - laterCoverage.sites,
  };
}
