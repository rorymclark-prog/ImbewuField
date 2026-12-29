import { z } from 'zod';
import { COUNTRY_PROFILES } from '../../../lib/international/countries/registry';
import { evaluateCountryReadiness, sourceEvidenceState, sourcePublicationText } from '../../../lib/international/countries/readiness';
import { EVIDENCE_CATEGORIES, type EvidenceCategory } from '../../../lib/international/countries/types';
import { PROJECT_TEMPLATES, projectTemplate } from '../../../lib/international/projects/templates';
import { resolveSiteCountryContext } from '../../../lib/international/site-context';
import { selected, type Tool } from './authoring';
import { fail } from './policy';
import type { ConnectorStorage, Context } from './storage';

const countryInput = {
  countryCode: z.string().regex(/^[A-Z]{2}$/).optional().describe('Explicit two-letter country reference code, such as KE. Omit to discover dossier codes.'),
  siteId: selected.siteId.optional().describe('Use the confirmed country of this authorised saved site. Supply siteId or countryCode.'),
  category: z.enum(EVIDENCE_CATEGORIES).optional().describe('Limit returned sources to this category. Readiness gaps still cover the whole dossier.'),
};

type CountryRequest = { countryCode?: string; siteId?: string; category?: EvidenceCategory };
const countryOptions = COUNTRY_PROFILES.map(({ code, name, stage }) => ({ code, name, stage }));
const templateOptions = PROJECT_TEMPLATES.map(({ id, title, owner, readiness }) => ({ id, title, owner, readiness }));

async function countrySelection(store: ConnectorStorage, c: Context, a: CountryRequest) {
  if (a.countryCode && a.siteId) fail('Choose an explicit country reference or an authorised saved site.');
  if (!a.siteId) return { countryCode: a.countryCode ?? null, basis: a.countryCode ? 'explicit-reference' : 'unselected' };
  await store.requireSite(c, a.siteId);
  const savedPlaces = (await store.map(c.grant.uid, 'places').get()).data()?.places;
  const places = Array.isArray(savedPlaces) ? savedPlaces.filter(p => p && typeof p === 'object') : [];
  const country = resolveSiteCountryContext(places, a.siteId);
  // Free-text site descriptions cannot select a reviewed agricultural region.
  return { countryCode: country.context?.countryCode ?? null, basis: 'saved-site',
    siteId: a.siteId, countryStatus: country.status };
}

export function registerCountryReference(tool: Tool, store: ConnectorStorage, origin: string) {
  tool('get_country_reference', 'Read an ImbewuField International country evidence dossier, or list the available dossiers. Use an explicit country code or the grower-confirmed country of an authorised site. Includes recorded sources, dates, readiness gaps and limits. These references do not provide site measurements, farming approval or live forecasts.', 'field:read', countryInput, false,
    async (a: CountryRequest, c) => {
      const selection = await countrySelection(store, c, a);
      const appLink = new URL('/international', origin);
      const base = { selection, source: 'ImbewuField International country evidence' };
      if (!selection.countryCode) return {
        ...base, status: a.siteId ? 'site-country-unconfirmed' : 'choose-country', appUrl: appLink.href,
        countryOptions, evidence: [], productionPlanSupported: false, southAfricanFallbackAllowed: false,
      };
      appLink.searchParams.set('country', selection.countryCode);
      // Match the International page's assessment date and its existing evidence decision.
      const asOf = new Date().toISOString().slice(0, 10);
      const { country, evidence, status, ...readiness } = evaluateCountryReadiness({ countryCode: selection.countryCode }, asOf);
      return {
        ...base, status, asOf, appUrl: appLink.href, ...readiness,
        country: country ? {
          code: country.code, name: country.name, stage: country.stage, jurisdictionNote: country.jurisdictionNote,
        } : null,
        evidence: evidence.filter(entry => !a.category || entry.category === a.category).map(entry => ({
          category: entry.category, availableCount: entry.availableCount,
          sources: entry.sources.map(source => ({ ...source,
            evidenceState: sourceEvidenceState(source, asOf),
            publicationLabel: sourcePublicationText(source),
          })),
        })),
      };
    });

  tool('get_project_workflow', 'List or read the published grower-led workflow templates from ImbewuField’s International project review. Includes the steps, indicator definitions, source record requirements and limits. This reference does not read or publish farm or programme records.', 'field:read', {
    templateId: z.string().min(1).max(80).optional().describe('Exact template ID. Omit to list the published templates.'),
  }, false, async ({ templateId }: { templateId?: string }) => {
    const base = { source: 'ImbewuField International project workflows', appUrl: new URL('/international/projects', origin).href };
    if (!templateId) return { ...base, status: 'choose-template', templateOptions };
    const template = projectTemplate(templateId);
    if (!template) fail('Choose a project template ID from the published workflow list.', 404);
    return { ...base, status: template.readiness, template };
  });
}
