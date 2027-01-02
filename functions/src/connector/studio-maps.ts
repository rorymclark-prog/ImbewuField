import { randomBytes } from 'node:crypto';
import type { Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { rawJsonIsLossless } from '../../../lib/lossless-json';
import { revision, selected, type Tool } from './authoring';
import { activeScopes, checkGarden } from './garden-access';
import { fail, hash } from './policy';
import type { ConnectorStorage, Grant } from './storage';

const kind = 'studio_maps';
const durationMs = 30 * 60_000;
const retryKey = z.string().regex(/^[\w-]{8,128}$/);
const nowValue = z.int().nonnegative();
const count = z.int().min(0).max(9);
const finalStatus = z.enum(['saved', 'partial', 'failed']);
const fields = { ...selected, requestId: revision };
const baseRequest = {
  ...fields,
  uid: z.string().min(1).max(128),
  grantId: z.string().min(1).max(160),
  expectedRevision: revision,
  nonStepRevision: revision,
  geometryHash: revision,
  createdAt: nowValue,
  expiresAt: nowValue,
};
const claimProof = { claimedAt: nowValue, claimDigest: revision };
const outcome = { status: finalStatus, saved: count, rendered: count };
const storedRequest = z.union([
  z.object({ ...baseRequest, status: z.literal('pending') }).strict(),
  z.object({ ...baseRequest, ...claimProof, status: z.literal('claimed') }).strict(),
  z.object({ ...baseRequest, ...outcome, claimedAt: nowValue, finishedAt: nowValue }).strict(),
]);
const appRequest = z.discriminatedUnion('action', [
  z.object({ ...fields, action: z.literal('claim'), geometryHash: revision }).strict(),
  z.object({ ...fields, ...outcome, action: z.literal('finish'), claimId: revision }).strict(),
]);
type StudioRequest = z.infer<typeof storedRequest>;
type Entry = Record<string, unknown>;

function isEntry(value: unknown): value is Entry {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function ordered(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(ordered);
  if (isEntry(value)) return Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])]));
  return value;
}

/** The device hashes the synced canvas state, including the selected/calibrated base. */
export function studioMapGeometryHash(state: Entry): string {
  const { frame, items, lines, zones, baseMode, customBase, useCustomBase, scaleFactor, blankMPerPx, satelliteShift } = state;
  return hash(JSON.stringify(ordered([frame, items, lines, zones, {
    baseMode, customBase, useCustomBase, scaleFactor, blankMPerPx, satelliteShift,
  }])));
}

function nonStepRevision(state: Entry) {
  const { step: _navigation, ...content } = state;
  return hash(JSON.stringify(content));
}

export async function currentDesign(store: ConnectorStorage, tx: Transaction, uid: string, siteId: string) {
  const raw = (await tx.get(store.map(uid, 'design_canvas'))).data()?.designCanvasJson;
  if (!rawJsonIsLossless(raw)) fail('Synchronise the saved design in Studio before continuing.', 409);
  const designs: unknown = JSON.parse(raw);
  const state = isEntry(designs) && Object.hasOwn(designs, siteId) ? designs[siteId] : undefined;
  if (!isEntry(state) || state.siteId !== siteId || !isEntry(state.frame) ||
      ![state.items, state.lines, state.zones].every(Array.isArray))
    fail('Synchronise the saved design in Studio before continuing.', 409);
  return state;
}

async function permit(store: ConnectorStorage, tx: Transaction, uid: string, grantId: string, siteId: string, design: boolean) {
  const [grantSnap, profileSnap] = await Promise.all([
    tx.get(store.ref('grants', grantId)), tx.get(store.db.doc(`profiles/${uid}`)),
  ]);
  const grant = grantSnap.data() as Grant | undefined;
  const profile = profileSnap.data();
  if (!grant || grant.uid !== uid || grant.revoked !== false || !Number.isSafeInteger(grant.expiresAt) ||
      grant.expiresAt <= Date.now() || !profile || (profile.org_id ?? null) !== grant.orgId || !Array.isArray(grant.scopes))
    fail('Reconnect and select this garden in ImbewuField.', 403);
  const scopes = activeScopes(grant);
  if (!scopes.includes('field:read') || (design && (grant.gardenEditingPaused || !scopes.includes('field:design'))))
    fail('Reconnect and select this garden in ImbewuField.', 403);
  await checkGarden(store, grant, siteId, tx);
  return grant;
}

function validOutcome(result: z.infer<typeof finalStatus>, saved: number, rendered: number) {
  return saved <= rendered && (result === 'failed' ? saved === 0 : saved > 0) &&
    (result !== 'saved' || saved === rendered);
}

function readRequest(raw: unknown, owner: string, siteId: string, requestId: string, grantId?: string): StudioRequest {
  const parsed = storedRequest.safeParse(raw);
  if (!parsed.success || parsed.data.uid !== owner || parsed.data.siteId !== siteId ||
      parsed.data.requestId !== requestId || (grantId !== undefined && parsed.data.grantId !== grantId))
    fail('Studio request unavailable for this account and garden.', 404);
  const value = parsed.data;
  if (value.expiresAt <= value.createdAt || value.expiresAt - value.createdAt > durationMs ||
      ('claimedAt' in value && (value.claimedAt < value.createdAt || value.claimedAt >= value.expiresAt)) ||
      ('finishedAt' in value && (value.finishedAt < value.claimedAt || value.finishedAt >= value.expiresAt ||
        !validOutcome(value.status, value.saved, value.rendered))))
    fail('Studio request unavailable for this account and garden.', 404);
  return value;
}

function view(request: StudioRequest) {
  const { requestId, siteId, expiresAt } = request;
  const statuses = 'finishedAt' in request ? { status: request.status, saved: request.saved, rendered: request.rendered }
    : { status: expiresAt <= Date.now() ? 'expired' : request.status };
  return { requestId, siteId, expiresAt, source: 'device-reported', ...statuses };
}

async function readStatus(store: ConnectorStorage, uid: string, grantId: string, siteId: string, requestId: string, design: boolean) {
  return store.db.runTransaction(async tx => {
    const data = (await tx.get(store.ref(kind, requestId))).data();
    const request = readRequest(data, uid, siteId, requestId, grantId);
    await permit(store, tx, uid, grantId, siteId, design);
    return view(request);
  });
}

export function registerStudioMaps(tool: Tool, store: ConnectorStorage, origin: string) {
  tool('request_studio_maps',
    'Prepare a one-time link. Opening it on the grower’s signed-in ImbewuField device with the matching synchronised design starts native deterministic sheet generation. No AI or paid render is started.',
    'field:design', { ...selected, expectedRevision: revision, retryKey }, true, async (input, c) => {
      const { siteId, expectedRevision, retryKey } = input;
      if (c.grant.gardenEditingPaused || !c.grant.scopes.includes('field:design'))
        fail('This connection has no design access.', 403);
      const site = await store.requireSite(c, siteId);
      const uid = c.grant.uid;
      const receipt = await store.once(c, retryKey, 'request_studio_maps', { siteId, expectedRevision, grantId: c.grantId }, async tx => {
        const grant = await permit(store, tx, uid, c.grantId, siteId, true);
        const state = await currentDesign(store, tx, uid, siteId);
        if (hash(JSON.stringify(state)) !== expectedRevision)
          fail('The saved design changed. Read the current revision before requesting sheets.', 409);
        const createdAt = Date.now();
        const expiresAt = Math.min(createdAt + durationMs, grant.expiresAt);
        if (expiresAt <= createdAt) fail('Reconnect before requesting Studio sheets.', 403);
        const requestId = randomBytes(32).toString('hex');
        tx.create(store.ref(kind, requestId), {
          uid, grantId: c.grantId, siteId, requestId, expectedRevision, status: 'pending', createdAt, expiresAt,
          nonStepRevision: nonStepRevision(state), geometryHash: studioMapGeometryHash(state),
        } satisfies StudioRequest);
        return { requestId };
      }) as { requestId: string };
      const status = await readStatus(store, uid, c.grantId, siteId, receipt.requestId, true);
      const link = new URL('/design', origin);
      link.searchParams.set('lat', String(site.lat));
      link.searchParams.set('lon', String(site.lon));
      link.searchParams.set('reportStep', 'glossy');
      link.hash = `studioMaps=${receipt.requestId}`;
      return { ...status, expectedRevision, studioUrl: link.href };
    });

  tool('get_studio_map_status',
    'Check the same connection’s native Studio request. Any completion and counts are reported by the grower’s device.',
    'field:read', fields, false, async ({ siteId, requestId }, c) => {
      if (!c.grant.scopes.includes('field:read')) fail('This connection has no garden read access.', 403);
      return readStatus(store, c.grant.uid, c.grantId, siteId, requestId, false);
    });
}

export async function handleStudioMaps(store: ConnectorStorage, uid: string, raw: unknown) {
  const parsed = appRequest.safeParse(raw);
  if (!parsed.success) fail('Check this Studio request and try again.');
  const input = parsed.data;
  if (input.action === 'finish' && !validOutcome(input.status, input.saved, input.rendered))
    fail('The Studio sheet counts do not match the reported outcome.', 422);
  const { requestId, siteId } = input;
  const ref = store.ref(kind, requestId);
  return store.db.runTransaction(async tx => {
    const request = readRequest((await tx.get(ref)).data(), uid, siteId, requestId);
    await permit(store, tx, uid, request.grantId, siteId, true);
    if (request.expiresAt <= Date.now()) fail('Studio request expired. Prepare a new request.', 410);

    if (input.action === 'claim') {
      if (request.status !== 'pending') fail('This Studio request has already been used.', 409);
      const state = await currentDesign(store, tx, uid, siteId);
      // Selecting the Glossy step changes navigation without changing the saved design content.
      if ((hash(JSON.stringify(state)) !== request.expectedRevision && nonStepRevision(state) !== request.nonStepRevision) ||
          input.geometryHash !== request.geometryHash || studioMapGeometryHash(state) !== request.geometryHash)
        fail('The saved design and this device no longer match the request. Synchronise Studio and prepare a new request.', 409);
      const claimedAt = Date.now();
      if (claimedAt >= request.expiresAt) fail('Studio request expired. Prepare a new request.', 410);
      const claimId = randomBytes(32).toString('hex');
      tx.update(ref, { status: 'claimed', claimedAt, claimDigest: hash(claimId) });
      return { claimId };
    }

    if (request.status !== 'claimed' || request.claimDigest !== hash(input.claimId))
      fail('This Studio request does not match an active claim.', 409);
    const finishedAt = Date.now();
    if (finishedAt >= request.expiresAt) fail('Studio request expired. Prepare a new request.', 410);
    const { claimDigest: _usedClaim, ...completed } = request;
    const terminal = { ...completed, finishedAt, status: input.status, saved: input.saved, rendered: input.rendered };
    tx.set(ref, terminal);
    return view(terminal);
  });
}
