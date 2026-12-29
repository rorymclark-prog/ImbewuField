import { randomBytes } from 'node:crypto';
import type { Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { cropByKey, FROST_FREE_CALENDAR_CITED, hasVerifiedSchedule } from '../../../lib/crop-catalog';
import { sowMarksForPattern } from '../../../lib/crop-calendar';
import { BED_DEF_IDS, ringMetrics } from '../../../lib/design-bed-footprint';
import { resolvePlanningSupport } from '../../../lib/international/planning-policy';
import { revision, savedPlace, selected, type Tool } from './authoring';
import { activeScopes, checkGarden } from './garden-access';
import { fail, hash } from './policy';
import { currentDesign, studioMapGeometryHash } from './studio-maps';
import type { ConnectorStorage, Grant } from './storage';

const collection = 'crop_proposals';
const lifetime = 30 * 60_000;
const identity = { ...selected, requestId: revision };
const name = z.string().trim().min(1).max(160);
const row = z.object({
  bedId: name.describe('Exact item or staple plot ID from the selected drawing.'),
  cropKey: name.describe('Exact verified key returned by get_planting_calendar for this site.'),
  sowMonth: z.int().min(1).max(12).describe('User-selected annual sowing month. January is 1.'),
  areaFraction: z.number().positive().max(1).describe('Confirmed share of this bed, 1 for the whole bed or plot.'),
}).strict();
const proposal = {
  calendar: z.enum(['summer', 'mild-frost', 'all-year', 'winter']),
  rows: z.array(row).min(1).max(50),
};
const terminal = z.enum(['saved', 'failed']);
const appInput = z.discriminatedUnion('action', [
  z.object({ ...identity, action: z.literal('review') }).strict(),
  z.object({ ...identity, action: z.literal('claim') }).strict(),
  z.object({ ...identity, action: z.literal('finish'), claimId: revision, status: terminal }).strict(),
]);
const base = {
  ...identity, ...proposal, uid: name, grantId: name, binding: revision, geometryHash: revision,
  createdAt: z.int().nonnegative(), expiresAt: z.int().nonnegative(),
};
const record = z.discriminatedUnion('status', [
  z.object({ ...base, status: z.literal('pending') }).strict(),
  z.object({ ...base, status: z.literal('claimed'), claimDigest: revision }).strict(),
  z.object({ ...base, status: terminal }).strict(),
]);
type Proposal = z.infer<typeof record>;
type Rows = Pick<Proposal, 'calendar' | 'rows'>;

// A proposal never reads the local crop book. The planner checks current occupancy,
// local calendar and write admission again when its owner chooses to save.
function validateRows(input: Rows, state: Record<string, unknown>) {
  const ids = new Set<string>();
  const items = state.items as Record<string, unknown>[];
  const zones = state.zones as Record<string, unknown>[];
  for (const { bedId, cropKey, sowMonth, areaFraction } of input.rows) {
    if (ids.has(bedId)) fail('Review only one sowing per bed in each proposal.');
    ids.add(bedId);
    const matches = [...items, ...zones].filter(b => b?.id === bedId);
    if (matches.length !== 1) fail('Choose a unique saved bed or staple plot.', 409);
    const bed = matches[0];
    if (items.includes(bed)) {
      if (!(BED_DEF_IDS as readonly unknown[]).includes(bed.defId) ||
          [bed.wM, bed.hM].some(v => v !== undefined && (typeof v !== 'number' || !Number.isFinite(v) || v <= 0)))
        fail('Choose a plantable bed in this drawing.');
    } else {
      const points = z.array(z.tuple([z.number(), z.number()])).min(3).safeParse(bed.points);
      if (bed.feature !== 'staple_garden' || (bed.fieldBlock as {mode?:string} | undefined)?.mode === 'beds' ||
          areaFraction !== 1 || !points.success || !(ringMetrics(points.data, 1, 1).areaM2 > 0))
        fail('Choose a whole plantable plot or one of its individual beds.');
    }
    const crop = cropByKey(cropKey);
    if (!crop || crop.key !== cropKey || !hasVerifiedSchedule(crop) ||
        (input.calendar === 'all-year' && !FROST_FREE_CALENDAR_CITED.has(crop.key)) ||
        sowMarksForPattern(crop.key, input.calendar)[sowMonth - 1] !== 'B')
      fail('Use a verified crop and month from the selected planting calendar.');
  }
}

async function access(store: ConnectorStorage, tx: Transaction, uid: string, grantId: string, siteId: string, design: boolean) {
  const [g, p] = await tx.getAll(store.ref('grants', grantId), store.db.doc('profiles/' + uid));
  const grant = g.data() as Grant | undefined;
  const profile = p.data();
  if (!grant || grant.uid !== uid || !grant.clientId || grant.revoked !== false || !Number.isSafeInteger(grant.expiresAt) ||
      grant.expiresAt <= Date.now() || !profile?.role || profile.role === 'funder' || (profile.org_id ?? null) !== grant.orgId ||
      !Array.isArray(grant.scopes) || !activeScopes(grant).includes('field:read') ||
      (design && !activeScopes(grant).includes('field:design'))) fail('Check this garden connection.', 403);
  await checkGarden(store, grant, siteId, tx);
  const place = await savedPlace(store, tx, uid, siteId);
  const binding = hash(JSON.stringify([uid, grantId, grant.clientId, grant.orgId, profile.role,
    grant.accessRevision ?? 0, grant.projectId ?? null, siteId, place.id, (place as {savedAt?:string}).savedAt]));
  return { grant, binding, place };
}

async function checkDrawing(store: ConnectorStorage, tx: Transaction, uid: string, siteId: string, place: {id:string;lat:number;lon:number}, input: Rows) {
  const policy = resolvePlanningSupport({ places: [place], siteId });
  if (!policy.allowCataloguePlanning) fail('Confirm a supported country for this saved garden before planning crops.', 409);
  const state = await currentDesign(store, tx, uid, siteId);
  validateRows(input, state);
  return state;
}

async function read(store: ConnectorStorage, tx: Transaction, uid: string, input: {siteId:string;requestId:string}, grantId?: string) {
  const ref = store.ref(collection, input.requestId);
  const parsed = record.safeParse((await tx.get(ref)).data());
  if (!parsed.success || parsed.data.uid !== uid || parsed.data.requestId !== input.requestId ||
      parsed.data.siteId !== input.siteId || (grantId !== undefined && grantId !== parsed.data.grantId) ||
      parsed.data.expiresAt <= parsed.data.createdAt || parsed.data.expiresAt - parsed.data.createdAt > lifetime)
    fail('Crop proposal unavailable for this account and garden.', 404);
  const value = parsed.data;
  const { binding, place } = await access(store, tx, uid, value.grantId, input.siteId, grantId === undefined);
  if (binding !== value.binding) fail('This garden or connection changed. Request a fresh proposal.', 403);
  return { ref, value, place };
}

function status(value: Proposal) {
  const { requestId, siteId, expiresAt } = value;
  const finished = value.status === 'saved' || value.status === 'failed';
  return { requestId, siteId, expiresAt, source: 'device-reported',
    status: !finished && expiresAt <= Date.now() ? 'expired' : value.status,
    savedRows: value.status === 'saved' ? value.rows.length : 0 };
}

export function registerCropProposals(tool: Tool, store: ConnectorStorage, origin: string) {
  tool('prepare_crop_proposal',
    'Send a proposed annual sowing schedule for owner review in Crop Planner. Use the confirmed site calendar and drawing revision, one crop per bed per request. Never saves the crop book. The grower must review and save on their device.',
    'field:design', { ...selected, expectedRevision: revision, retryKey: z.string().regex(/^[\w-]{8,128}$/), ...proposal }, true, async (input, c) => {
      const { grantId, grant: { uid } } = c;
      const { siteId, expectedRevision, rows, calendar } = input;
      if (!activeScopes(c.grant).includes('field:design')) fail('Design access required.', 403);
      const receipt = await store.once(c, input.retryKey, 'prepare_crop_proposal', { siteId, expectedRevision, grantId, rows, calendar }, async tx => {
        const { grant, binding, place } = await access(store, tx, uid, grantId, siteId, true);
        const state = await checkDrawing(store, tx, uid, siteId, place, input);
        if (hash(JSON.stringify(state)) !== expectedRevision) fail('Read the current drawing and review the beds again.', 409);
        const requestId = randomBytes(32).toString('hex');
        const createdAt = Date.now();
        const expiresAt = Math.min(grant.expiresAt, createdAt + lifetime);
        tx.create(store.ref(collection, requestId), {
          uid, grantId, siteId, requestId, binding, createdAt, expiresAt, calendar, rows,
          geometryHash: studioMapGeometryHash(state), status: 'pending',
        } satisfies Proposal);
        return { requestId };
      }) as {requestId:string};
      return store.db.runTransaction(async tx => {
        const { value } = await read(store, tx, uid, {siteId, requestId: receipt.requestId}, grantId);
        const url = new URL('/facilitator/crops', origin);
        url.searchParams.set('canvasSite', siteId);
        url.hash = 'cropProposal=' + value.requestId;
        return { ...status(value), plannerUrl: url.href };
      });
    });
  tool('get_crop_proposal_status', 'Check the outcome of an annual sowing proposal. Saved means the owner’s device confirmed the crop book write. This does not share the book.',
    'field:read', identity, false, async (input, c) => {
      if (!c.grant.scopes.includes('field:read')) fail('Read access required.', 403);
      return store.db.runTransaction(async tx => status((await read(store, tx, c.grant.uid, input, c.grantId)).value));
    });
}

export async function handleCropProposals(store: ConnectorStorage, uid: string, body: unknown) {
  const parsed = appInput.safeParse(body);
  if (!parsed.success) fail('Check the crop proposal request.');
  const input = parsed.data;
  return store.db.runTransaction(async tx => {
    const { ref, value, place } = await read(store, tx, uid, input);
    if (value.expiresAt <= Date.now()) fail('This proposal expired. Ask for a new review.', 410);
    if (input.action === 'finish') {
      if (value.status !== 'claimed' || value.claimDigest !== hash(input.claimId)) fail('No matching active review.', 409);
      const { claimDigest: _used, ...data } = value;
      const finished = { ...data, status: input.status };
      tx.set(ref, finished);
      return status(finished);
    }
    if (value.status !== 'pending') fail('This proposal has already been used.', 409);
    const { requestId, siteId, calendar, rows, expiresAt, geometryHash } = value;
    const state = await checkDrawing(store, tx, uid, siteId, place, value);
    if (geometryHash !== studioMapGeometryHash(state)) fail('The drawing changed. Review the current beds again.', 409);
    const siteName = (place as {name?:unknown}).name;
    const result = { requestId, siteId, calendar, rows, expiresAt, geometryHash, siteName: typeof siteName === 'string' ? siteName : siteId };
    if (input.action === 'review') return result;
    const claimId = randomBytes(32).toString('hex');
    tx.update(ref, { status: 'claimed', claimDigest: hash(claimId) });
    return { ...result, claimId };
  });
}
