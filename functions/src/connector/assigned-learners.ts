import type { Transaction } from 'firebase-admin/firestore';
import { validFieldId } from '../../../lib/field-teams';
import { activeScopes } from './garden-access';
import { fail } from './policy';
import type { ConnectorStorage, Context, Grant } from './storage';

const teamLimit = 250;

// Never hand the participant directory to an assistant. Cohort calculations
// need only member IDs. A visit lookup matches the exact name, and a visit
// list derives the same private reference from it. Neither returns the name.
export async function assignedLearners(store: ConnectorStorage, context: Context, tx: Transaction,
  scope: 'field:cohort' | 'field:visit-write' | 'field:visit-list' | 'field:visit-edit') {
  const {uid, orgId} = context.grant;
  if (!validFieldId(orgId) || !context.grant.scopes.includes(scope))
    fail('The connected mentor needs an authorised team.', 403);
  const db = store.db;
  const [grant, profile, permission] = await tx.getAll(store.ref('grants', context.grantId),
    db.collection('profiles').doc(uid), db.collection('org_permissions').doc(uid));
  const current = grant.data() as Grant | undefined;
  if (!current || current.revoked || !(current.expiresAt > Date.now()) || current.uid !== uid ||
      current.orgId !== orgId || current.clientId !== context.grant.clientId || !activeScopes(current).includes(scope))
    fail('The connection changed. Reconnect before creating a report.', 401);
  if (profile.data()?.role !== 'mentor' || profile.data()?.org_id !== orgId)
    fail('Your organisation role changed. Reconnect before creating a report.', 403);
  const [team] = await tx.getAll(db.collection('field_teams').doc(orgId).collection('mentors').doc(uid), { fieldMask: ['farmerIds'] });
  const members: unknown = team.data()?.farmerIds;
  if (!team.exists) fail('No current field team is assigned to this mentor.', 403);
  if (!Array.isArray(members) || members.length > teamLimit || !members.every(validFieldId))
    fail('The field team assignment needs review before reporting.', 422);

  // Mentor dashboard scope is the intersection of this exact team with the
  // current same-organisation farmer and student directory.
  const candidates = [...new Set(members)];
  const learnerDocs = candidates.length ? await tx.getAll(...candidates.map(id => db.collection('profiles').doc(id)),
    { fieldMask: scope === 'field:visit-write' || scope === 'field:visit-list' ? ['role','org_id','full_name'] : ['role','org_id'] }) : [];
  const assigned = learnerDocs.filter(doc => doc.data()?.org_id === orgId &&
    ['farmer','student'].includes(doc.data()!.role));
  return {assigned,permission,grant,profile,team};
}
