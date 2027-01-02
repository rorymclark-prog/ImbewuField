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

export const indicatorPeriods = ['month', 'quarter', 'year'] as const;
export type IndicatorPeriod = typeof indicatorPeriods[number];
export type IndicatorTrendPeriod = {
  period: string; from: string; through: string;
  /** The reporting window cuts this calendar period short, so a reading may still be due. */
  partial: boolean;
  missing: boolean;
  readings: { date: string; actual: number }[];
};
const periodMonths = { month: 1, quarter: 3, year: 12 } as const;
const maxTrendPeriods = 120;

/** Every recorded reading, in its calendar period. Periods without one stay in the
 * list, because a skipped quarter that disappears reads as steady progress. Nothing
 * is carried forward, averaged or interpolated. */
export function indicatorTrend(
  observations: readonly { date: string; actual: number }[],
  every: IndicatorPeriod,
  asOf: string,
  from?: string,
): IndicatorTrendPeriod[] {
  const readings = observations
    .filter(reading => reading.date <= asOf && (!from || reading.date >= from))
    // Rebuild each row so an evidence note can never travel with its reading.
    .map(({ date, actual }) => ({ date, actual }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const start = from ?? readings[0]?.date;
  // Without a start date or a reading, no period is known to have been expected.
  if (!start) return [];
  const months = periodMonths[every];
  const index = (day: string) => Math.floor((Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1) / months);
  const first = index(start);
  const count = index(asOf) - first + 1;
  if (count > maxTrendPeriods)
    fail('This trend covers too many periods. Choose a later start date or a longer trend period.', 422);
  return Array.from({ length: count }, (_, offset) => {
    const month = (first + offset) * months;
    const year = Math.floor(month / 12);
    const opens = `${String(year).padStart(4, '0')}-${String(month % 12 + 1).padStart(2, '0')}-01`;
    const end = new Date(opens + 'T00:00:00Z');
    end.setUTCMonth(end.getUTCMonth() + months, 0);
    const closes = end.toISOString().slice(0, 10);
    const inPeriod = readings.filter(reading => reading.date >= opens && reading.date <= closes);
    return {
      period: every === 'year' ? opens.slice(0, 4)
        : every === 'month' ? opens.slice(0, 7) : `${opens.slice(0, 4)}-Q${month % 12 / 3 + 1}`,
      from: from && from > opens ? from : opens,
      through: asOf < closes ? asOf : closes,
      partial: asOf < closes || Boolean(from && from > opens),
      missing: inPeriod.length === 0,
      readings: inPeriod,
    };
  });
}
