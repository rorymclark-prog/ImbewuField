import { z } from 'zod';
import { koppenFrom } from '../../../lib/atlas';
import { matchesReportPin } from '../../../lib/assistant-report-record';
import { completeMonthlyRainfallMm, completeMonthlyTemperatures } from '../../../lib/climate-temperature';
import { resolveSiteCountryContext } from '../../../lib/international/site-context';
import { rainfallSeasonFromMonthly } from '../../../lib/rainfall-season';
import { canonicalCoordinateSiteId } from '../../../lib/site-id';
import type { Tool } from './authoring';
import { sharedReport } from './shared-report';
import type { ConnectorStorage } from './storage';

const siteInput = { siteId: z.string().max(64).refine(id => canonicalCoordinateSiteId(id) !== null)
  .describe('Exact saved site ID returned by list_sites.') };

type Report = Awaited<ReturnType<typeof sharedReport>>;

function atlasEvidence(lat: number, report: Report) {
  const climate = report?.evidence.climate;
  const temperature = climate?.monthlyTemperatureC;
  const rain = climate?.monthlyRainfallMm;
  const temperatures = temperature?.kind === 'modelled' && temperature.source === 'nasa-power'
    && completeMonthlyTemperatures(temperature.value) ? temperature.value : null;
  const rainProvider = rain?.kind === 'modelled' && (rain.source === 'nasa-power' || rain.source === 'open-meteo')
    ? rain.source : null;
  const rainfall = rain && rainProvider && completeMonthlyRainfallMm(rain.value) ? rain.value : null;
  const total = rainfall?.reduce((sum, mm) => sum + mm, 0) ?? null;
  const annualFromMonthly = total !== null && Number.isFinite(total) ? total : null;
  const start = climate?.temperaturePeriodStart;
  const end = climate?.temperaturePeriodEnd;
  const periodSource = 'nasa-power retained temperature receipt';
  const temperaturePeriod = temperatures && start?.kind === 'modelled' && end?.kind === 'modelled'
    && start.source === periodSource && end.source === periodSource && start.value <= end.value
    ? { start: start.value, end: end.value } : null;

  // A grower's monthly totals can be useful observations. Without a climatology
  // period they cannot silently replace the provider normals in the Atlas model.
  const climateClass = temperatures && rainfall && annualFromMonthly !== null
    ? koppenFrom({ lat, climate: { monthlyTemp: temperatures }, rainfall: { monthly: rainfall } }) : null;
  return {
    status: climateClass && climateClass.code !== '?' ? 'classified' : 'unavailable',
    classification: climateClass && climateClass.code !== '?' ? { code: climateClass.code, description: climateClass.description } : null,
    sharedReportDate: report?.savedAt ?? null,
    temperatures: temperatures ? { source: 'nasa-power', monthlyC: temperatures, period: temperaturePeriod } : null,
    rainfall: rainfall && annualFromMonthly !== null ? {
      source: rainProvider, monthlyMm: rainfall, annualTotalMm: annualFromMonthly,
      timing: annualFromMonthly > 0 ? rainfallSeasonFromMonthly(rainfall, lat).pattern : null,
    } : null,
    missing: [
      ...(!temperatures ? ['Complete NASA POWER monthly mean temperatures'] : []),
      ...(!rainfall || annualFromMonthly === null ? ['Complete NASA POWER or Open-Meteo monthly rainfall normals'] : []),
    ],
    provenance: report?.origin === 'map' ? report.provenance
      : 'January to December values come from the owner-shared historical report. Gridded climate classification describes a regional pattern. Check conditions on the ground.',
  };
}

export function registerSiteAtlas(tool: Tool, store: ConnectorStorage) {
  tool('get_site_atlas', 'Recompute the Atlas climate class from both complete, sourced monthly series in an owner-shared report or map snapshot for an authorised saved garden. Read historical evidence and its gaps. No live lookup, forecasts or crop recommendations.',
    'field:read', siteInput, false, async ({ siteId }, context) => {
      const site = await store.requireSite(context, siteId);
      const places = (await store.map(context.grant.uid, 'places').get()).data()?.places;
      const uniquePin = !!site.placeId && matchesReportPin(places, site.placeId, siteId);
      const report = await sharedReport(store, context, { ...site, uniquePin });
      const country = resolveSiteCountryContext(Array.isArray(places) ? places : [], siteId);
      return { siteId, country: { status: country.status, code: country.context?.countryCode ?? null }, ...atlasEvidence(site.lat, report) };
    });
}
