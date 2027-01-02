import { pageTitle, wholePageSettings } from '../../../lib/ai-render/whole-page';
import { rawArtworkPreview } from '../artwork-verification';
import { PNG } from 'pngjs';
import { assertBatchCapacity } from '../render-quotas';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, Timestamp, type Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { decideManagedAiRenderAccess } from '../../../lib/ai-render/access';
import { loadAiMapContext } from '../ai-map-access';
import { pngDims } from '../image-dimensions';
import { RENDER_SHEET_KEYS } from '../render-job-contract';
import {
  approvalDigest,
  checkApproval,
  guideFor,
  quoteMaps,
  renderJobs,
  type MapPack,
  type StoredQuote,
  type MapInput,
} from '../map-batch';
import { checkGarden, activeScopes } from './garden-access';
import { fail, hash, identifier } from './policy';
import { ConnectorStorage, type Context, type Grant } from './storage';
import { revision, selected, type Tool } from './authoring';

const sheet = z.enum(RENDER_SHEET_KEYS);
const packSchema = z
  .object({
    packId: z.uuid(),
    designRevision: revision,
    guides: z.array(z.object({key:sheet, sha256:revision, features:z.array(z.string().min(1).max(13000)).max(500)}).strict())
      .min(1).max(RENDER_SHEET_KEYS.length),
    reference: z
      .object({ sha256: revision, width: z.int().positive(), height: z.int().positive() })
      .strict()
      .optional(),
    sceneJson: z.string().max(500 * 1024),
    sheets: z
      .array(z.object({ key: sheet, sha256: revision }).strict())
      .min(1)
      .max(RENDER_SHEET_KEYS.length),
    style: z.string().regex(/^[a-z_]{1,60}$/),
    view: z.enum(['overhead', 'oblique']),
  })
  .strict();
const sceneSchema = z.object({
  schemaVersion: z.literal(1),
  underlay: z.enum(['photo', 'satellite', 'plain']),
  sourceImageDigest: revision.nullable(),
  state: z.object({ siteId: z.string(), rev: z.int().optional() }),
});
const batchInput = {
  ...selected,
  packId: z.uuid(),
  designRevision: revision,
  sheets: z.array(sheet).min(1).max(RENDER_SHEET_KEYS.length),
  engine: z.enum(['openai', 'gemini']),
  quality: z.enum(['low', 'medium', 'high']),
  retryKey: z.string().regex(/^[\w-]{8,128}$/),
};
type Receipt = {
  uid: string;
  grantId: string;
  digest: string;
  quote: StoredQuote;
  expiresAt: number;
  limitMicros?: number;
  jobIds?: string[];
  approvedAt?: number;
  submittedAt?: number;
};
const root = (store: ConnectorStorage, uid: string, siteId: string) =>
  store.ref('map_libraries', JSON.stringify([uid, siteId]));
const register = (store: ConnectorStorage, uid: string, siteId: string) =>
  root(store, uid, siteId).collection('packs');

export async function savePack(store: ConnectorStorage, uid: string, raw: unknown) {
  const p = packSchema.parse(raw);
  const scene = JSON.parse(p.sceneJson);
  if (
    !scene ||
    !scene.state ||
    !Array.isArray(scene.state.items) ||
    !Array.isArray(scene.state.lines) ||
    !Array.isArray(scene.state.zones) ||
    !scene.state.frame
  )
    fail('Studio geometry unavailable.', 422);
  const info = sceneSchema.parse(scene);
  const siteId = identifier(info.state.siteId);
  if (!(await store.sites(uid)).some((s) => s.id === siteId)) fail('Synchronise the garden first.', 409);
  const { step, updatedAt, rev, ...state } = scene.state;
  if (
    hash(JSON.stringify({ ...scene, state })) !== p.designRevision ||
    new Set(p.sheets.map((s) => s.key)).size !== p.sheets.length
  )
    fail('The Studio revision or sheet set changed.', 409);
  if (p.reference) {
    if (info.underlay !== 'photo' || !info.sourceImageDigest) fail('No registered source photo.', 422);
    const png = await readPrepared(store, uid, p.packId, 'reference', p.reference.sha256);
    const dims = pngDims(png);
    if (dims?.w !== p.reference.width || dims.h !== p.reference.height)
      fail('Photo dimensions have changed.', 422);
  }
  if (info.underlay !== 'plain' && !info.sourceImageDigest) fail('No source image for this set.', 422);
  // Every sheet travels with its own guide. Both are checked against the stored
  // bytes, one sheet at a time, so nine full pages are never decoded together.
  if (p.guides.length !== p.sheets.length || p.sheets.some((s) => p.guides.filter((g) => g.key === s.key).length !== 1))
    fail('Each sheet needs one illustration guide.', 422);
  for (const g of p.guides) {
    const exact = p.sheets.find((s) => s.key === g.key)!;
    wholePageSettings(pageTitle(g.key), p.style.replace(/_/g, ' '), info.underlay, g.features, p.view, g.key);
    await loadGuide(store, uid, p.packId, 'guide-' + g.key, g.sha256, await preparedPng(store, uid, p.packId, exact));
  }
  const { sceneJson, ...pack } = p;
  const doc = register(store, uid, siteId).doc(pack.packId);
  await doc.create({
    ...pack,
    siteId,
    imagery: info.underlay,
    imageDigest: info.sourceImageDigest,
    revisionNumber: info.state.rev ?? null,
    createdAt: Date.now(),
  });
  return { packId: pack.packId, count: pack.sheets.length };
}

// An owner can replace their own temporary uploads. Verify the actual buffer
// used by the provider against the digest shown before approval.
export async function preparedPng(store: ConnectorStorage, uid: string, packId: string, item: MapInput) {
  return readPrepared(store, uid, packId, sheet.parse(item.key), item.sha256);
}

async function readPrepared(
  store: ConnectorStorage,
  uid: string,
  packId: string,
  key: string,
  digest: string,
) {
  const path = `renders/${identifier(uid)}/prepared-${z.uuid().parse(packId)}/${key}.png`;
  const [buf] = await store
    .bucket()
    .file(path)
    .download({ decompress: false, start: 0, end: 12 * 1024 * 1024 - 1 });
  const dims = pngDims(buf);
  if (
    !dims ||
    !dims.w ||
    !dims.h ||
    dims.w * dims.h > 16 * 1024 * 1024 ||
    buf.length >= 12 * 1024 * 1024 ||
    hash(buf) !== digest
  )
    fail('Prepared sheet changed or unavailable. No provider request.', 409);
  const image = PNG.sync.read(buf);
  if (
    image.width !== dims.w ||
    image.height !== dims.h ||
    (key !== 'reference' && (dims.w > dims.h * 3 || dims.h > dims.w * 3))
  )
    fail('Invalid prepared sheet proportions.', 422);
  return buf;
}

async function loadGuide(store: ConnectorStorage, uid:string, packId:string, file:string, digest:string, exact:Buffer) {
  const guide = await readPrepared(store,uid,packId,file,digest);
  const a = pngDims(exact), b = pngDims(guide);
  if (!a || !b || a.w !== b.w || a.h !== b.h || hash(exact) === digest)
    fail('The illustration guide must be separate and match the exact page frame.',409);
  return guide;
}

async function permit(
  store: ConnectorStorage,
  tx: Transaction,
  uid: string,
  grantId: string,
  siteId: string,
) {
  const g = (await tx.get(store.ref('grants', grantId))).data() as Grant | undefined;
  const profile = (await tx.get(store.db.doc(`profiles/${uid}`))).data();
  const account = await getAuth().getUser(uid);
  if (
    !g ||
    g.uid !== uid ||
    g.revoked !== false ||
    !(g.expiresAt > Date.now()) ||
    !profile ||
    g.orgId !== (profile.org_id ?? null) ||
    Date.parse(account.tokensValidAfterTime ?? '') > g.createdAt ||
    !activeScopes(g).includes('field:design') ||
    !activeScopes(g).includes('field:read')
  )
    fail('The connection no longer permits this batch.', 403);
  await checkGarden(store, g, siteId, tx);
  if (!(await store.sites(uid, tx)).some((s) => s.id === siteId)) fail('Garden unavailable.', 404);
  const context = await loadAiMapContext(store.db, account, tx);
  const decision = decideManagedAiRenderAccess(context.policy);
  if (!decision.allowed) fail(decision.message, 403);
  return { mapRates: context.mapRates };
}

async function capacity(store: ConnectorStorage, tx: Transaction, uid: string, q: StoredQuote) {
  const day = new Date().toISOString().slice(0, 10);
  const usage = await tx.get(store.db.doc('render_usage/' + uid + '_' + day));
  const global = await tx.get(store.db.doc('render_usage/GLOBAL_' + day));
  const config = await tx.get(store.db.doc('app_config/renders'));
  assertBatchCapacity(
    uid,
    q.count,
    renderJobs(q.sheets).length,
    usage.data() ?? {},
    global.data()?.sheets ?? 0,
    config.data()?.dailySheetBudget,
  );
}

async function validate(store: ConnectorStorage, tx: Transaction, r: Receipt, uid: string, grantId: string) {
  if (!r || r.uid !== uid || r.grantId !== grantId) fail('Batch unavailable.', 404);
  const q = r.quote;
  const config = await permit(store, tx, uid, grantId, q.siteId);
  const pack = (await tx.get(register(store, uid, q.siteId).doc(q.packId))).data() as MapPack | undefined;
  if (!pack) fail('Prepared set unavailable.', 409);
  const fresh = quoteMaps(
    pack,
    q.sheets.map((s) => s.key),
    q.engine,
    q.quality,
    config?.mapRates?.[q.engine]?.[q.quality],
    Date.now(),
  );
  checkApproval(
    fresh,
    r.digest,
    approvalDigest(uid, grantId, fresh, r.expiresAt),
    r.limitMicros ?? fresh.ceilingMicros,
    r.expiresAt,
    Date.now(),
  );
}

export async function reviewBatch(store: ConnectorStorage, uid: string, raw: unknown) {
  const a = z
    .object({ id: revision, digest: revision.optional(), limitMicros: z.int().positive().optional() })
    .strict()
    .parse(raw);
  const ref = store.ref('map_batches', a.id);
  return store.db.runTransaction(async (tx) => {
    const r = (await tx.get(ref)).data() as Receipt | undefined;
    if (!r || r.uid !== uid) fail('Batch unavailable.', 404);
    await validate(store, tx, r, uid, r.grantId);
    if (a.digest) {
      if (r.jobIds || r.approvedAt || a.limitMicros !== r.quote.ceilingMicros || a.digest !== r.digest)
        fail('Batch changed or already approved.', 409);
      tx.update(ref, { limitMicros: a.limitMicros, approvedAt: Date.now() });
    }
    return {
      quote: r.quote,
      digest: r.digest,
      expiresAt: r.expiresAt,
      approved: Boolean(r.approvedAt || a.digest),
      submitted: Boolean(r.jobIds),
    };
  });
}

// The approved guide for one quoted sheet. Older sets stored the only one they had as guide.png.
async function quotedGuide(store: ConnectorStorage, uid: string, q: StoredQuote, key: string, exact: Buffer) {
  const guide = guideFor(q, key) ?? fail('Illustration guide unavailable. No provider request.', 409);
  const pack = (await register(store, uid, q.siteId).doc(q.packId).get()).data() as MapPack | undefined;
  const file = pack?.guides?.some((g) => g.key === key) ? 'guide-' + sheet.parse(key) : 'guide';
  return loadGuide(store, uid, q.packId, file, guide.sha256, exact);
}

// Show the owner the exact bytes that are covered by this approval. A site
// label or revision number alone cannot reveal an accidentally selected photo.
export async function sheetProof(store: ConnectorStorage, uid: string, raw: unknown) {
  const { id, key } = z.object({ id: revision, key: sheet }).strict().parse(raw);
  const { quote } = await reviewBatch(store, uid, { id });
  const item = quote.sheets.find((s) => s.key === key);
  if (!item) fail('That sheet is outside this quote.', 404);
  const bytes = await preparedPng(store, uid, quote.packId, item);
  const guide = await quotedGuide(store, uid, quote, key, bytes);
  const preview = (png:Buffer) => 'data:image/png;base64,' + rawArtworkPreview(png).toString('base64');
  return { image:preview(bytes), guide:preview(guide) };
}

function mapSheet(q: StoredQuote, key: string) {
  const { features } = guideFor(q, key) ?? fail('Illustration guide unavailable. No provider request.', 409);
  return {
    key, status: 'queued',
    ...wholePageSettings(pageTitle(key), q.style.replace(/_/g, ' '), q.imagery, features, q.view, key),
  };
}

async function submit(store: ConnectorStorage, c: Context, id: string, digest: string) {
  const ref = store.ref('map_batches', id);
  return store.db.runTransaction(async (tx) => {
    const r = (await tx.get(ref)).data() as Receipt | undefined;
    if (!r || r.uid !== c.grant.uid || r.grantId !== c.grantId || r.digest !== digest)
      fail('Batch unavailable.', 404);
    await checkGarden(store, c.grant, r.quote.siteId, tx);
    if (r.jobIds) return { jobIds: r.jobIds, replayed: true };
    await validate(store, tx, r, c.grant.uid, c.grantId);
    if (!r.approvedAt || !r.limitMicros)
      fail('The account owner must approve this exact batch in ImbewuField.', 403);
    const q = r.quote;
    await capacity(store, tx, r.uid, q);
    const jobs = renderJobs(q.sheets);
    const jobIds = jobs.map(() => store.db.collection('render_jobs').doc().id);
    // Different assistant retry keys must not buy the same sheet twice.
    for (const item of q.sheets)
      tx.create(
        store.ref('map_intents', JSON.stringify([r.uid, q.siteId, q.packId, q.engine, q.quality, item.key])),
        { batchId: id },
      );
    jobs.forEach((items, i) => {
      const job = store.db.collection('render_jobs').doc(jobIds[i]);
      tx.create(job, {
        uid: r.uid,
        siteId: q.siteId,
        style: q.style,
        engine: q.engine,
        quality: q.quality,
        designRevision: q.designRevision,
        mapBatchId: id,
        status: 'queued',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        expireAt: Timestamp.fromMillis(Date.now() + 24 * 3600_000),
        sheets: items.map((s) => mapSheet(q, s.key)),
      });
    });
    tx.update(ref, { jobIds, submittedAt: Date.now() });
    return { jobIds, replayed: false };
  });
}

export async function authorisedInput(
  store: ConnectorStorage,
  uid: string,
  jobId: string,
  id: string,
  key: string,
) {
  const ref = store.ref('map_batches', revision.parse(id));
  const r = (await ref.get()).data() as Receipt | undefined;
  const index = r?.jobIds?.indexOf(jobId) ?? -1;
  const item = r && renderJobs(r.quote.sheets)[index]?.find((s) => s.key === key);
  if (!r || r.uid !== uid || !item || !r.approvedAt || !r.limitMicros) fail('Unapproved sheet.', 403);
  const bytes = await preparedPng(store, uid, r.quote.packId, item);
  const guide = await quotedGuide(store, uid, r.quote, key, bytes);
  await store.db.runTransaction(async (tx) => {
    const current = (await tx.get(ref)).data() as Receipt;
    if (
      current.digest !== r.digest ||
      current.jobIds?.[index] !== jobId ||
      !current.approvedAt ||
      !current.limitMicros
    )
      fail('Approval no longer valid.', 403);
    await validate(store, tx, current, uid, r.grantId);
    tx.create(ref.collection('dispatches').doc(sheet.parse(key)), { jobId, at: Date.now() });
  });
  return { bytes, guide, quote: r.quote, prompt:mapSheet(r.quote,key).prompt };
}

export function registerMapBatches(tool: Tool, store: ConnectorStorage, origin: string) {
  tool(
    'list_map_packs',
    'List frozen Studio sheet sets, revisions and imagery. Only sheets in readyToIllustrate can be quoted. To prepare another, choose Prepare exact sheets for ChatGPT in Studio.',
    'field:read',
    selected,
    false,
    async ({ siteId }, c) => {
      await store.requireSite(c, siteId);
      const rows = await register(store, c.grant.uid, siteId).orderBy('createdAt', 'desc').limit(20).get();
      return { packs: rows.docs.map((d) => {
        const {guide,guides,...pack} = d.data() as MapPack;
        const ready = pack.sheets.map((s) => s.key).filter((key) => guideFor({guide,guides},key));
        return {...pack, illustrationGuide: ready.length === pack.sheets.length, readyToIllustrate: ready};
      }) };
    },
  );
  tool(
    'preview_map_batch',
    'Quote complete AI pages including the legend and labels in USD. Does not spend. Show the exact count, price ceiling, imagery, revision and approval link.',
    'field:design',
    batchInput,
    true,
    async (a, c) => {
      await store.requireSite(c, a.siteId);
      const uid = c.grant.uid;
      const id = hash(JSON.stringify([uid, c.grantId, a.retryKey]));
      const ref = store.ref('map_batches', id);
      return store.db.runTransaction(async (tx) => {
        const old = (await tx.get(ref)).data() as Receipt | undefined;
        const config = await permit(store, tx, uid, c.grantId, a.siteId);
        const pack = (await tx.get(register(store, uid, a.siteId).doc(a.packId))).data() as
          | MapPack
          | undefined;
        if (!pack || pack.designRevision !== a.designRevision || pack.siteId !== a.siteId)
          fail('Choose the exact prepared revision.', 409);
        const quote = quoteMaps(
          pack,
          a.sheets,
          a.engine,
          a.quality,
          config?.mapRates?.[a.engine]?.[a.quality],
          Date.now(),
        );
        const expiresAt = old?.expiresAt ?? Math.min(quote.priceExpiry, Date.now() + 30 * 60_000);
        const digest = approvalDigest(uid, c.grantId, quote, expiresAt);
        if (old && (old.digest !== digest || old.expiresAt <= Date.now()))
          fail('Retry key expired or used for another quote.', 409);
        if (!old) await capacity(store, tx, uid, quote);
        const { jobs: _jobs, ...stored } = quote;
        if (!old) tx.create(ref, { uid, grantId: c.grantId, digest, quote: stored, expiresAt });
        return {
          batchId: id,
          digest,
          quote,
          expiresAt,
          estimateUSD: quote.estimateMicros / 1e6,
          maximumUSD: quote.ceilingMicros / 1e6,
          approvalUrl: origin + '/map-review?batch=' + id,
          approved: Boolean(old?.approvedAt),
          jobIds: old?.jobIds ?? [],
        };
      });
    },
  );
  tool(
    'submit_map_batch',
    'Submit one signed-in owner-approved batch of complete AI pages once. May spend money. Never retry a failed image. Replaying a receipt returns its original job IDs.',
    'field:design',
    { batchId: revision, digest: revision },
    true,
    async ({ batchId, digest }, c) => submit(store, c, batchId, digest),
  );
}
