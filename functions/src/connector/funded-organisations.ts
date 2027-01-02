import type { Transaction } from 'firebase-admin/firestore';
import { canSeeOrg, decideNetworkAccess } from '../../../lib/network-access';
import { fail, identifier } from './policy';
import type { ConnectorStorage, Context } from './storage';

export type FundedOrganisation = { organizationId: string; name: string; open: boolean };
const portfolioLimit = 50;

/** The one answer to "which organisations does this funder fund, and which are
 * sharing right now". Read inside the caller's transaction, so a grant withdrawn
 * or a dashboard paused halfway through cannot slip into the same report. */
export async function fundedOrganisations(store: ConnectorStorage, tx: Transaction, c: Context, scope: string) {
  const funderId = c.grant.orgId;
  if (c.profile.role !== 'funder' || !funderId) fail('A connected funder organisation is required.', 403);
  const live = await store.reportProfile(tx, c, scope);
  if (live.role !== 'funder') fail('A current funder role is required.', 403);
  const grants = await tx.get(store.db.collection('grants').where('funder_org_id', '==', funderId).limit(portfolioLimit + 1));
  if (grants.size > portfolioLimit) fail('This portfolio is too large to read in one request. Open it in the app.', 422);
  const ids = grants.docs.flatMap(doc => {
    const row = doc.data();
    const id = row.ngo_org_id;
    return typeof id === 'string' && id && row.funder_org_id === funderId && doc.id === funderId + '_' + id ? [id] : [];
  });
  const access = decideNetworkAccess({ id: c.grant.uid, role: 'funder', org_id: funderId, fundedOrgIds: ids });
  if (!access.ok) fail('No current funder view.', 403);
  const organisations: FundedOrganisation[] = [];
  for (const id of ids) {
    identifier(id);
    if (!canSeeOrg(access, id)) continue;
    const controls = (await tx.get(store.db.doc('organization_controls/' + id))).data();
    const name = (await tx.get(store.db.doc('organizations/' + id))).data()?.name;
    organisations.push({
      organizationId: id,
      // The app uses the same words when an organisation has no saved name.
      name: typeof name === 'string' && name.trim() ? name.trim().slice(0, 160) : 'Unnamed organisation',
      open: controls?.funderAccess !== false,
    });
  }
  return { organisations };
}

/** One organisation the funder may read now. The same answer for "not funded" and
 * "paused" would hide a useful fact the funder already sees in the app. */
export async function fundedOrganisation(store: ConnectorStorage, tx: Transaction, c: Context, scope: string, organizationId: string) {
  const { organisations } = await fundedOrganisations(store, tx, c, scope);
  const found = organisations.find(organisation => organisation.organizationId === organizationId);
  if (!found) fail('That organisation is not in your portfolio.', 403);
  if (!found.open) fail('The organisation has paused funder access.', 403);
  return found;
}
