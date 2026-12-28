import type { Transaction } from 'firebase-admin/firestore';
import { runInBatches } from '../../../lib/batch';
import { hasConsent, type ConsentScope, type FarmerConsent } from '../../../lib/farmer-consent-fields';
import { southAfricanTodayISODate, validFieldId } from '../../../lib/field-teams';
import { canSeeOrg, decideNetworkAccess } from '../../../lib/network-access';
import type { Tool } from './authoring';
import { fail } from './policy';
import type { ConnectorStorage, Context } from './storage';

const farmerLimit = 500;
const batchSize = 30;
// Match the app's published MEL minimum, and suppress both sides of each
// partition when one side is small. Using the same width for consent and
// evidence bands limits what subtracting aggregate measures can reveal.
const privacyMinimum = 5;
const sources = {
  production: 'production_logs', sales: 'sales_logs', expenses: 'expense_logs',
  training: 'course_progress', surveys: 'survey_responses',
} satisfies Record<Exclude<ConsentScope, 'location'>, string>;
type Scope = keyof typeof sources;
type ConsentProjection = Pick<FarmerConsent, 'uid' | 'org_id' | 'scopes' | 'revoked_at'>;
const scopes = Object.keys(sources) as Scope[];

type Band = { lower: number; upper: number };
function countBand(count: number): Band | null {
  if (count < privacyMinimum) return null;
  const lower = Math.floor(count / privacyMinimum) * privacyMinimum;
  return { lower, upper: lower + privacyMinimum - 1 };
}

function splitBand(count: number, population: number): Band | null {
  return population - count < privacyMinimum ? null : countBand(count);
}

async function networkSummary(store: ConnectorStorage, context: Context) {
  const { uid, orgId } = context.grant;
  if (!validFieldId(orgId) || context.profile.role !== 'ngo' || !context.grant.scopes.includes('field:network'))
    fail('An authorised NGO portfolio connection is required.', 403);
  return store.db.runTransaction(tx => readNetwork(store, tx, context, uid, orgId), { readOnly: true });
}

async function readNetwork(store: ConnectorStorage, tx: Transaction, context: Context, uid: string, orgId: string) {
  const db = store.db;
  const profile = await store.reportProfile(tx, context, 'field:network');
  const role = profile.role;
  if (role !== 'ngo' || profile.org_id !== orgId) fail('Only the current NGO can read its portfolio coverage.', 403);
  const access = decideNetworkAccess({ id: uid, role, org_id: orgId });
  if (!canSeeOrg(access, orgId)) fail('This organisation is outside your portfolio.', 403);

  // The app checks funderAccess only on its separate funder route branch.
  const farmers = await tx.get(db.collection('profiles').where('role', '==', 'farmer').where('org_id', '==', orgId)
    .select('org_id').limit(farmerLimit + 1));
  if (farmers.size > farmerLimit) fail('This portfolio is too large for a complete summary here.', 422);
  const consentByScope = new Map(scopes.map(scope => [scope, [] as string[]]));
  if (farmers.size >= privacyMinimum * 2) {
    await runInBatches(farmers.docs, batchSize, async farmer => {
      const [snapshot] = await tx.getAll(db.collection('farmer_consents').doc(farmer.id),
        { fieldMask: ['uid', 'org_id', 'scopes', 'revoked_at'] });
      const consent = snapshot.data() as ConsentProjection | undefined;
      if (consent?.uid !== farmer.id || consent.org_id !== orgId) return;
      for (const scope of scopes) {
        if (hasConsent(consent, scope)) consentByScope.get(scope)!.push(farmer.id);
      }
    });
  }
  const coverage = [];
  for (const scope of scopes) {
    const eligible = consentByScope.get(scope)!;
    const scopeConsent = splitBand(eligible.length, farmers.size);
    // Both the consent bucket and its evidence partition need sufficient size.
    // Evidence existence is all we need, and no query runs for a withheld book.
    let evidence: Band | null = null;
    if (scopeConsent && eligible.length >= privacyMinimum * 2) {
      const exists = await runInBatches(eligible, batchSize, async farmerId => {
        const row = await tx.get(db.collection(sources[scope]).where('profile_id', '==', farmerId).where('org_id', '==', orgId)
          .select('org_id').limit(1));
        return !row.empty;
      });
      evidence = splitBand(exists.filter(Boolean).length, eligible.length);
    }
    coverage.push({ scope, currentConsent: scopeConsent, hasSavedRecord: evidence });
  }
  return {
    asOf: southAfricanTodayISODate(), currentGrowers: countBand(farmers.size), coverage,
    basis: 'Current grower profiles in your NGO and active consent granted to this NGO. Saved-record coverage counts consented growers with at least one synced record attributed to this NGO. It does not measure activity or outcomes.',
    disclosure: 'Count bands use groups of five. A null count means the connector withheld the figure because a group was too small to report safely. This view reports consent and the presence of records.',
  };
}

export function registerNetworkSummary(tool: Tool, store: ConnectorStorage) {
  tool('get_network_summary', 'Read privacy-protected count bands for current portfolio consent and saved-record coverage in your NGO.',
    'field:network', {}, false, async (_, context) => networkSummary(store, context));
}
