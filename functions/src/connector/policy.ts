import { createHash, randomBytes } from 'crypto';

export const CONNECTOR_VERSION = '1.12.0';
export const SCOPES = {
  'field:read': 'Read selected sites, designs, surveys, evidence, requested test results and render progress',
  'field:write': 'Edit garden names, pins and notes, and existing feature labels/status, attach original files and log requested test results',
  'field:design': 'Create editable designs, draw boundaries and features, move proposed trees and infrastructure, and delete features on selected sites',
  'field:survey': 'Prepare, discard and submit surveys on selected sites',
  'field:harvest': 'Add confirmed personal harvests to My records across your account',
  'field:create': 'Create private gardens. Your choice of garden access determines which ones the assistant can use.',
  'field:records': 'Read your synced expense, sales and harvest summaries across ALL sites and any financial copy you share with this connection',
  'field:costs': 'Add confirmed costs to your personal records. This does not make payments.',
  'field:ledger': 'See, add sales to, correct and delete your own single harvest, cost and sale records across ALL sites, including buyer and supplier names. Each change needs your approval.',
  'field:remove': 'Delete a garden or an attached file you select. Each deletion needs your approval.',
  'field:learning': 'Read your own learning progress and assignments',
  'field:network': 'Read consent and record coverage for my NGO portfolio in grouped counts, without grower details',
  'field:org': 'Read permitted organisation production observations and summaries',
  'field:programme': 'Read authorised programme training totals, indicator methods and dated progress, without registers, photos or evidence notes',
  'field:portfolio': 'Read combined harvest, sales, spending and course figures for the organisations I fund, only from growers who agreed to share them, without names or locations',
  'field:evidence': 'Read training summaries and photos that the organisations I fund have published and approved for sharing',
  'field:cohort': 'Read totals for the learners assigned to me as a mentor, without a list of names, answers or contact details',
  'field:questionnaires': 'Read questionnaire titles and submission counts for my organisation, without responses or participant details',
  'field:assessments': 'Read permitted programme assessment summaries without individual answers or participant details',
  'field:visit-write': 'Match a participant by name in my assigned team and record a new visit with my supplied observations and follow-up. No roster or photos',
  'field:visit-list': 'List my own visits to growers in my assigned team with dates, focus areas and follow-up status, without names, notes or action wording',
  'field:visit-edit': 'Correct my own visits to growers in my assigned team and close follow-up actions after I approve each change. Saved wording is never shown',
  'field:visits': 'Read visit and follow-up totals for my assigned team or the organisation I manage, without names, notes or photos',
  'field:operator': 'Read platform health and manage the AI map kill switch (platform owner only)',
} as const;
export type Scope = keyof typeof SCOPES;
// Hosts can request every advertised permission. In particular, selecting a
// garden does not by itself give a client access to the owner's whole ledger.
export const GARDEN_SCOPES = ['field:read','field:create','field:write','field:design','field:survey'];
// Full garden access must never carry the power to delete a whole garden, so
// removal is consented to by itself. The owner's pause still has to stop it.
export const PAUSED_SCOPES = [...GARDEN_SCOPES.filter(s => s !== 'field:read'), 'field:remove'];
export const OPTIONAL_SCOPES = Object.keys(SCOPES).filter(s=>s!=='field:read' && s!=='field:operator');
export function consentScopes(requested: string[], selected: unknown = []): string[] {
  if (!Array.isArray(selected) || selected.some(s => !OPTIONAL_SCOPES.includes(s) || !requested.includes(s))) {
    fail('Select only the optional permissions requested by this assistant.', 403);
  }
  return requested.filter(s => !OPTIONAL_SCOPES.includes(s) || selected.includes(s));
}
// Some hosts request every advertised scope. Owner controls need a separate,
// explicit request so ordinary accounts can complete their connection.
export const CUSTOMER_SCOPES = Object.keys(SCOPES).filter(scope => scope !== 'field:operator');
export const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
export const secret = () => randomBytes(32).toString('base64url');
export function fail(message: string, status = 400): never { throw Object.assign(new Error(message), { status }); }

export function connectorToolError(cause: unknown, write: boolean, hasRetryKey: boolean) {
  const details = cause as { status?: unknown; message?: unknown } | null | undefined;
  const status = typeof details?.status === 'number' ? details.status : 503;
  if (status !== 503) {
    return { status, error: typeof details?.message === 'string' ? details.message : 'ImbewuField could not complete this request.' };
  }
  if (!write) {
    return { status, error: 'ImbewuField could not complete this read. Try it again shortly.' };
  }
  const retry = hasRetryKey ? 'retrying with the same retry key' : 'retrying';
  return { status, error: `ImbewuField could not confirm this change. Check its current state before ${retry}.` };
}
export function record(v: unknown): Record<string, any> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) fail('Expected an object.');
  return v as Record<string, any>;
}
export function identifier(v: unknown): string {
  if (typeof v !== 'string' || !/^[a-zA-Z0-9:_.,-]{1,160}$/.test(v) || ['__proto__', 'constructor', 'prototype'].includes(v)) fail('Invalid identifier.');
  return v;
}
export function scopes(input?: string[]): Scope[] {
  const values = input?.length ? [...new Set(input)] : [...GARDEN_SCOPES];
  if (values.some(v => !Object.prototype.hasOwnProperty.call(SCOPES, v))) fail('Unsupported permission.');
  if (!values.includes('field:read')) values.unshift('field:read');
  return values as Scope[];
}
export function safeRedirect(raw: string): boolean {
  try {
    const u = new URL(raw);
    return !u.username && !u.password && !u.hash && (u.protocol === 'https:' || (u.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(u.hostname)));
  } catch { return false; }
}
export function siteId(place: { lat: number; lon: number }): string { return `site:${place.lat.toFixed(5)},${place.lon.toFixed(5)}`; }
export function parseStore(raw: unknown): Record<string, any> {
  if (typeof raw !== 'string') return {};
  try { return record(JSON.parse(raw)); } catch { return {}; }
}
export function assertSite(grant: { siteIds: string[] }, id: string): void {
  identifier(id);
  if (!grant.siteIds.includes(id)) fail('This site was not authorised for this connection.', 403);
}
export function originalType(bytes: Buffer, mime: string): boolean {
  if (!bytes.length || bytes.length > 25 * 1024 * 1024) return false;
  if (mime === 'application/pdf') return bytes.subarray(0, 5).toString() === '%PDF-';
  if (mime === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if (mime === 'image/webp') return bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP';
  return false;
}
export function provenance(value: unknown) {
  const p = record(value);
  if (!['local_file', 'authorised_connector', 'public_archive'].includes(p.kind) || typeof p.reference !== 'string' || !p.reference.trim() || p.reference.length > 1500 || typeof p.authorisation !== 'string' || !p.authorisation.trim() || p.authorisation.length > 1000) fail('Record the actual source reference and the user’s authorisation to import it.');
  if (p.sourceUrl !== undefined) {
    const u = new URL(p.sourceUrl);
    if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) fail('Source URL must be HTTPS without credentials, query tokens or a fragment.');
  }
  return { kind: p.kind as string, reference: p.reference as string, authorisation: p.authorisation as string, ...(p.sourceUrl ? { sourceUrl: p.sourceUrl as string } : {}) };
}
