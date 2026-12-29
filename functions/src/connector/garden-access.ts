import type { Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { fail, GARDEN_SCOPES, identifier, secret } from './policy';
import type { ConnectorStorage, Grant } from './storage';

const id = z.string().regex(/^[A-Za-z0-9_-]{1,160}$/);
const revision = z
  .number()
  .int()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER - 1);
const membership = z.array(z.string().min(1).max(160)).max(250);
const choice = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('selected') }).strict(),
  z.object({ mode: z.literal('all') }).strict(),
  z.object({ mode: z.literal('project'), projectId: id, projectRevision: revision }).strict(),
]);
const projectForm = z
  .object({
    name: z.string().trim().min(1).max(100),
    siteIds: membership,
    projectId: id.optional(),
    expectedRevision: revision,
  })
  .strict();
const accessForm = z
  .object({
    id: z.string().regex(/^[a-f0-9]{64}$/),
    expectedRevision: revision,
    siteIds: membership,
    access: choice,
  })
  .strict();
const connectionRevision = accessForm.pick({ id: true, expectedRevision: true });
const switchForm = connectionRevision
  .extend({
    action: z.enum(['enable', 'pause', 'cancel', 'direct-on', 'direct-off', 'survey']),
  })
  .strict();
type Selection = { accessMode: 'selected' | 'project'; projectId: string | null; siteIds: string[] };
export type GardenAccess = {
  gardenEditingPaused?: boolean;
  directDesignEdits?: boolean;
  previousSelection?: Selection | null;
  upgradeUntil?: number;
  upgradeKind?: 'survey' | null;
  challengeRequested?: boolean;
  accessMode?: 'selected' | 'all' | 'project';
  projectId?: string | null;
  accessRevision?: number;
  siteIds: string[];
};
type Owner = { uid: string; orgId: string | null };
type Reader = Owner & GardenAccess;
type Project = Owner & { id: string; name: string; revision: number; siteIds: string[] };

const finishApproval = (accessRevision: number) => ({
  accessRevision,
  upgradeUntil: 0,
  upgradeKind: null,
  challengeRequested: false,
});

const projectView = (p: Project) => ({ id: p.id, name: p.name, revision: p.revision, siteIds: p.siteIds });
async function project(store: ConnectorStorage, owner: Owner, key: string, tx?: Transaction) {
  const ref = store.ref('projects', identifier(key));
  const p = (await (tx ? tx.get(ref) : ref.get())).data() as Project | undefined;
  if (!p || p.uid !== owner.uid || p.orgId !== owner.orgId || p.id !== key || !Array.isArray(p.siteIds))
    fail('Choose a garden project from this account.', 403);
  return p;
}

// A site list is resolved against the owner's current saved places and designs on every call.
// A missing mode is the original explicit allow-list. A damaged mode can never imply all.
export async function allowedIds(
  store: ConnectorStorage,
  g: Reader,
  tx?: Transaction
): Promise<Set<string> | 'all'> {
  if (g.accessMode === 'all') return 'all';
  if (g.accessMode === 'project' && g.projectId)
    return new Set((await project(store, g, g.projectId, tx)).siteIds);
  if (g.accessMode === undefined || g.accessMode === 'selected') return new Set(g.siteIds);
  fail('Review this connection’s garden access.', 403);
}
export async function visibleGardens(store: ConnectorStorage, g: Reader) {
  const [sites, ids] = await Promise.all([store.sites(g.uid), allowedIds(store, g)]);
  return ids === 'all' ? sites : sites.filter((s) => ids.has(s.id));
}
export async function checkGarden(store: ConnectorStorage, g: Reader, site: string, tx?: Transaction) {
  identifier(site);
  const ids = await allowedIds(store, g, tx);
  if (ids !== 'all' && !ids.has(site)) fail('This site was not authorised for this connection.', 403);
}
async function validateMembers(store: ConnectorStorage, uid: string, ids: string[], tx: Transaction) {
  if (!membership.safeParse(ids).success || new Set(ids).size !== ids.length)
    fail('Check the selected gardens.');
  if (!ids.length) return;
  const actual = new Set((await store.sites(uid, tx)).map((s) => s.id));
  if (ids.some((id) => !actual.has(id))) fail('Select gardens in your account.', 403);
}
export async function chooseGardens(
  store: ConnectorStorage,
  tx: Transaction,
  owner: Owner,
  siteIds: string[],
  input: unknown
) {
  const result = choice.safeParse(input === undefined ? { mode: 'selected' } : input);
  if (!result.success) fail('Choose which gardens to share.');
  const pick = result.data;
  if (pick.mode !== 'selected' && siteIds.length) fail('Use only one garden selection.');
  if (pick.mode === 'project') {
    const p = await project(store, owner, pick.projectId, tx);
    if (p.revision !== pick.projectRevision) fail('The project changed. Review it again.', 409);
  }
  await validateMembers(store, owner.uid, siteIds, tx);
  return { accessMode: pick.mode, projectId: pick.mode === 'project' ? pick.projectId : null, siteIds };
}
async function ownerIn(store: ConnectorStorage, uid: string, tx: Transaction): Promise<Owner> {
  const profile = (await tx.get(store.db.doc('profiles/' + uid))).data();
  if (!profile) fail('Complete your account profile first.', 403);
  return { uid, orgId: profile.org_id ?? null };
}

// Project membership is managed on the signed-in account page. An assistant
// with create permission cannot add an unrelated garden to its own project.
export async function listProjects(store: ConnectorStorage, owner: Owner) {
  const rows = await store.db.collection('assistant_projects').where('uid', '==', owner.uid).limit(251).get();
  if (rows.size > 250) fail('Too many garden projects to list safely.', 422);
  return rows.docs
    .map((d) => d.data() as Project)
    .filter((p) => p.orgId === owner.orgId && p.uid === owner.uid)
    .map(projectView)
    .sort((a, b) => a.name.localeCompare(b.name));
}
export async function saveProject(store: ConnectorStorage, uid: string, body: unknown) {
  const result = projectForm.safeParse(body);
  if (!result.success) fail('Enter a project name and check the selected gardens.');
  const { name, siteIds, projectId, expectedRevision } = result.data;
  const key = projectId ?? secret();
  return store.db.runTransaction(async (tx) => {
    const owner = await ownerIn(store, uid, tx);
    const previous = projectId ? await project(store, owner, key, tx) : null;
    if (!previous) {
      const owned = await tx.get(
        store.db.collection('assistant_projects').where('uid', '==', uid).limit(250)
      );
      if (owned.size >= 250)
        fail('You have reached the limit of 250 garden projects. Use an existing project.', 422);
    }
    if ((previous?.revision ?? 0) !== expectedRevision)
      fail('Project membership changed. Reload and review it.', 409);
    await validateMembers(store, uid, siteIds, tx);
    const next = { ...owner, id: key, name, siteIds, revision: expectedRevision + 1 };
    const ref = store.ref('projects', key);
    if (previous) tx.set(ref, next);
    else tx.create(ref, next);
    return projectView(next);
  });
}
export async function changeGardens(store: ConnectorStorage, uid: string, body: unknown) {
  const result = accessForm.safeParse(body);
  if (!result.success) fail('Check the connection and gardens.');
  const input = result.data;
  return store.db.runTransaction(async (tx) => {
    const { owner, ref } = await currentConnection(store, tx, uid, input);
    const gardens = await chooseGardens(store, tx, owner, input.siteIds, input.access);
    // Changing the list never changes the OAuth scopes or extends the connection.
    const update = {
      ...finishApproval(input.expectedRevision + 1),
      ...gardens,
      directDesignEdits: false,
      previousSelection: null,
    };
    tx.update(ref, update);
    return update;
  });
}

// A local pause can restrict existing credentials. Only the OAuth client can
// obtain credentials for permissions the grower has never consented to.
export function activeScopes(grant: Pick<Grant, 'scopes' | 'gardenEditingPaused'>) {
  return grant.gardenEditingPaused
    ? grant.scopes.filter((s) => s === 'field:read' || !GARDEN_SCOPES.includes(s))
    : grant.scopes;
}

async function currentConnection(
  store: ConnectorStorage,
  tx: Transaction,
  uid: string,
  input: { id: string; expectedRevision: number }
) {
  const owner = await ownerIn(store, uid, tx);
  const ref = store.db.collection('assistant_grants').doc(input.id);
  const grant = (await tx.get(ref)).data() as Grant | undefined;
  if (
    !grant ||
    grant.uid !== uid ||
    grant.orgId !== owner.orgId ||
    grant.revoked ||
    grant.expiresAt <= Date.now()
  )
    fail('This connection is unavailable.', 403);
  if ((grant.accessRevision ?? 0) !== input.expectedRevision)
    fail('Garden access changed. Reload before saving.', 409);
  return { owner, ref, grant };
}

export async function switchGardenAccess(store: ConnectorStorage, uid: string, body: unknown) {
  const result = switchForm.safeParse(body);
  if (!result.success) fail('Check this garden access request.');
  const input = result.data;
  return store.db.runTransaction(async (tx) => {
    const { grant, ref } = await currentConnection(store, tx, uid, input);
    const accessRevision = input.expectedRevision + 1;
    if (input.action === 'direct-on' || input.action === 'direct-off') {
      const directDesignEdits = input.action === 'direct-on';
      if (directDesignEdits && !activeScopes(grant).includes('field:design'))
        fail('Enable garden editing for this connection before allowing direct design edits.', 403);
      tx.update(ref, { accessRevision, directDesignEdits });
      return { status: input.action };
    }
    const change = finishApproval(accessRevision);
    const approved = GARDEN_SCOPES.every((s) => grant.scopes.includes(s));
    if (input.action === 'cancel') {
      tx.update(ref, change);
      return { status: 'cancelled' };
    }
    if (input.action === 'survey') {
      if (!hasSelectedGardens(grant))
        fail('Choose at least one garden using Selected gardens before requesting survey access.', 403);
      if (activeScopes(grant).includes('field:survey'))
        fail('This connection already has survey permission.', 409);
      if ((grant.upgradeUntil ?? 0) > Date.now())
        fail('An approval is already pending for this connection.', 409);
      tx.update(ref, {
        ...change,
        upgradeKind: 'survey',
        upgradeUntil: Date.now() + 10 * 60_000,
        challengeRequested: true,
      });
      return { status: 'survey-approval' };
    }
    if (input.action === 'enable' && grant.upgradeKind === 'survey' && (grant.upgradeUntil ?? 0) > Date.now())
      fail('Cancel the survey access request before requesting full garden access.', 409);
    if (input.action === 'enable' && !approved) {
      // One challenge on the next assistant request, never a repeated login loop.
      tx.update(ref, {
        ...change,
        directDesignEdits: false,
        upgradeUntil: Date.now() + 10 * 60_000,
        challengeRequested: true,
      });
      return { status: 'approval' };
    }
    if (input.action === 'pause') {
      if (!approved || grant.accessMode !== 'all' || grant.gardenEditingPaused)
        fail('Reload to check the current garden permissions.', 409);
      tx.update(ref, {
        ...change,
        ...grant.previousSelection,
        previousSelection: null,
        gardenEditingPaused: true,
        directDesignEdits: false,
      });
      return { status: 'paused' };
    }
    const previousSelection =
      grant.accessMode === 'all'
        ? (grant.previousSelection ?? null)
        : {
            accessMode: grant.accessMode ?? 'selected',
            siteIds: grant.siteIds,
            projectId: grant.projectId ?? null,
          };
    tx.update(ref, {
      ...change,
      previousSelection,
      gardenEditingPaused: false,
      directDesignEdits: false,
      accessMode: 'all',
      siteIds: [],
      projectId: null,
    });
    return { status: 'enabled' };
  });
}

function hasSelectedGardens(grant: Grant) {
  return (grant.accessMode === undefined || grant.accessMode === 'selected') && grant.siteIds.length > 0;
}

function surveyRenewalScopes(grant: Grant, requested: string[]) {
  const consented = activeScopes(grant);
  return requested.filter((s) => s === 'field:survey' || consented.includes(s));
}

function canRenewSurvey(grant: Grant, owner: Owner, clientId: string, requested: string[]) {
  return grant.uid === owner.uid && grant.orgId === owner.orgId && grant.clientId === clientId &&
    !grant.revoked && grant.expiresAt > Date.now() && grant.upgradeKind === 'survey' &&
    (grant.upgradeUntil ?? 0) > Date.now() && hasSelectedGardens(grant) &&
    supportsSelectedSurvey(requested);
}

function supportsSelectedSurvey(requested: string[]) {
  return requested.includes('field:survey') && !requested.includes('field:operator');
}

export async function listSurveyRenewals(store: ConnectorStorage, uid: string, clientId: string, requested: string[]) {
  if (!supportsSelectedSurvey(requested)) return [];
  const profile = (await store.db.doc('profiles/' + uid).get()).data();
  if (!profile) return [];
  const owner = { uid, orgId: profile.org_id ?? null };
  const history = await store.db.collection('assistant_grants').where('uid', '==', uid).limit(251).get();
  if (history.size > 250) fail('This account needs a filtered connection history. Contact the platform owner.', 422);
  return history.docs.flatMap((doc) => {
    const grant = doc.data() as Grant;
    return canRenewSurvey(grant, owner, clientId, requested) ? [{
      id: doc.id,
      expectedRevision: grant.accessRevision ?? 0,
      siteIds: grant.siteIds,
      scopes: surveyRenewalScopes(grant, requested),
    }] : [];
  });
}

export async function consentToSurveyRenewal(
  store: ConnectorStorage,
  tx: Transaction,
  uid: string,
  clientId: string,
  requested: string[],
  selection: unknown
) {
  const input = connectionRevision.safeParse(selection);
  if (!input.success) fail('Check this survey access request.');
  const { grant, owner, ref } = await currentConnection(store, tx, uid, input.data);
  if (!canRenewSurvey(grant, owner, clientId, requested))
    fail('Survey approval expired or this assistant needs a new garden selection.', 409);
  const gardens = await chooseGardens(store, tx, owner, grant.siteIds, { mode: 'selected' });
  tx.update(ref, finishApproval(input.data.expectedRevision + 1));
  return { ...gardens, scopes: surveyRenewalScopes(grant, requested) };
}

// Read the flag again in a transaction in case another tab cancelled, or
// another request already asked this host to renew the connection.
export async function takeGardenChallenge(store: ConnectorStorage, grantId: string, grant: Grant) {
  if (!grant.challengeRequested || !(Number(grant.upgradeUntil) > Date.now())) return false;
  return store.db.runTransaction(async (tx) => {
    const ref = store.ref('grants', grantId);
    const current = (await tx.get(ref)).data() as Grant | undefined;
    if (
      !current?.challengeRequested ||
      current.revoked ||
      current.expiresAt <= Date.now() ||
      current.uid !== grant.uid ||
      current.clientId !== grant.clientId ||
      current.orgId !== grant.orgId ||
      current.accessRevision !== grant.accessRevision ||
      current.upgradeKind !== grant.upgradeKind ||
      !(Number(current.upgradeUntil) > Date.now())
    )
      return false;
    tx.update(ref, { challengeRequested: false });
    return current.upgradeKind === 'survey' ? 'survey' : 'full';
  });
}
