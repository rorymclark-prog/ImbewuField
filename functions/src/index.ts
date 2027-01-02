import { correctionInstructions, validCorrectionNotes } from '../../lib/map-correction-pins';
// ImbewuField — background AI render worker (hardened after adversarial review, 2026-07-17).
//
// WHY THIS EXISTS: gpt-image renders take minutes; Vercel kills any request past 60s, and at
// thousands of users you can't hold a long HTTP request open per person. The browser writes a job
// to Firestore (`render_jobs/{jobId}`) with each sheet's input composite uploaded to Storage; THIS
// function calls OpenAI's image API directly per sheet, writes the raw styled image back to Storage
// and flips per-sheet status. The browser polls and does the fast deterministic composite-back.
//
// SECURITY MODEL: the job doc is an UNTRUSTED public API — any signed-in client can write one. So
// the worker is the enforcement boundary, NOT the UI/rules:
//   • KILL SWITCH   — app_config/renders.enabled must be true (console toggle stops all spend).
//   • TESTER ACCESS — current Firebase Auth record must explicitly grant aiRenderTester:true.
//   • QUOTA         — per-user daily sheet/job cap, counted transactionally (render_usage/{uid_day}).
//   • IDEMPOTENCY   — the job is claimed queued→running in a transaction; a redelivered event bails.
//   • PATH SCOPING  — inputPath is DERIVED server-side (never the client value); keys allow-listed.
//   • TERMINAL      — every job reaches a terminal status (complete/failed/error); nothing hangs.
//
// SETUP (functions/README.md): OpenAI org verified · Blaze plan · REGION matches Firestore ·
//   `firebase functions:secrets:set OPENAI_API_KEY` · create app_config/renders = { enabled: true }.

import { ConnectorStorage } from './connector/storage';
import { authorisedInput } from './connector/map-batches';
import { galleryPath, exactPath } from './connector/map-library';
import { hash } from './connector/policy';
import { assembleReviewMap, galleryMetadata } from './map-gallery';
import { randomUUID } from 'crypto';
import { readFile } from 'fs/promises';
import { resolve } from 'path';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret } from 'firebase-functions/params';
import { setGlobalOptions, logger } from 'firebase-functions/v2';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue, Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { PNG } from 'pngjs';
import { compareRenders } from '../../lib/render-difference';
import { reviewablePage, verifyArtwork, verifyIllustration, type ArtworkEvidence } from './artwork-verification';
import { decideManagedAiRenderAccess } from '../../lib/ai-render/access';
import { loadAiMapContext } from './ai-map-access';
import { GEMINI_IMAGE_MODELS, geminiImageSize, geminiModelForQuality, OPENAI_MAP_MODEL, openAiMapRequestedSize } from '../../lib/ai-render/model';
export { aiMapAccess } from './ai-map-access';
export { imbewuConnector } from './connector';
import { renderGeminiMap } from './gemini';
import { pngDims } from './image-dimensions';
import { friendlyProviderError } from './provider-errors';
import {
  RENDER_SHEET_KEYS,
  workerRenderJobContractError,
} from './render-job-contract';

initializeApp();
const db = getFirestore();
const OPENAI_API_KEY = defineSecret('OPENAI_API_KEY');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

// Firestore-trigger region MUST equal the database region, or deploy is rejected.
// fieldproof-sa's Firestore database is in europe-west1 (confirmed via firebase CLI 2026-07-18).
const REGION = 'europe-west1';
const CONCURRENCY = 3; // parallel sheets within ONE job (instance concurrency is pinned to 1 below)
// 'implementation' added for sheet 08 (Phasing) AI Hybrid + Full Treatment path. The worker
// allows it exactly like other exact-key sheets (sector, base) — the sheet composite and protect
// mask are built client-side; the model paints only the decorative map area; the schedule panel is
// structurally excluded via a protect mask that covers it entirely. See composePhasingSheet and
// buildPhasingRestylePrompt in DesignGlossy.tsx / lib/producer-prompt.ts.
const ALLOWED_KEYS = new Set<string>(RENDER_SHEET_KEYS);
// ── SPEND GOVERNORS ──────────────────────────────────────────────────────────────────────────
// Two independent ceilings, because a per-user cap alone bounds NOTHING: total spend was
// (per-user cap) x (however many people sign up), with no automatic brake. Thirty sheets/user/day
// at ~$0.50/sheet is ~$15/user/day; twenty curious users is ~$300 in a day, and the kill switch
// only helps if someone is watching. This app is self-funded, so the failure mode has to be
// "renders stop" and never "the bill grows".
//
// Per-user: one full plan set (5 sheets) plus a retry, rather than six sets.
import { MAX_SHEETS_PER_DAY, MAX_JOBS_PER_DAY, GLOBAL_SHEETS_PER_DAY_DEFAULT, OWNER_UIDS, OWNER_SHEETS_PER_DAY, OWNER_JOBS_PER_DAY } from './render-quotas';
// The real producer/showcase prompts are ~3.2–4.6k chars (STYLE line lives near the end); a 2 000
// clamp silently dropped the STYLE + brief, so the model just cleaned the photo. The 2026-07-18
// showcase rewrite runs ~1.4k, but the strict path's elementsText is unbounded and the design brief
// can push it close to 8000 on a rich design — raised to 12 000 so a silent tail-truncation (which
// would drop the master design brief, the worst place to lose text) can't recur. Worker-only, no
// firestore.rules coupling. OpenAI allows up to 32 000; text is ~$5/1M tokens.
const PROMPT_MAX = 16000; // our own guard, not an API limit — raised as the overlay prompt grew
// Per OpenAI attempt. Edge-to-edge illustrated sheets are the slow case and were aborting at 150s
// (observed on a full-frame showcase render), so a correct render was being thrown away as a
// timeout. 230s caps a single attempt; there is no automatic paid retry.
const ATTEMPT_TIMEOUT_MS = 230_000;
const JOB_DEADLINE_MS = 500_000; // < the 540s function budget, so the finally always runs
const STALE_JOB_MS = 20 * 60 * 1000;
const PRECISION_ATLAS_REFERENCE_PATH = resolve(__dirname, '../assets/precision-atlas-style-reference.jpg');

let precisionAtlasReferencePromise: Promise<Buffer | null> | null = null;

function loadPrecisionAtlasReference(): Promise<Buffer | null> {
  if (!precisionAtlasReferencePromise) {
    precisionAtlasReferencePromise = readFile(PRECISION_ATLAS_REFERENCE_PATH).catch((error) => {
      logger.warn('Precision Atlas style reference unavailable; using the normal single-image path.', error);
      return null;
    });
  }
  return precisionAtlasReferencePromise;
}

// concurrency:1 — a long, memory-heavy job per instance; the Cloud Run default of 80 would let one
// instance accept 80 nine-minute jobs (OOM) and make maxInstances meaningless. With 1, maxInstances
// IS the global job cap; size it to the OpenAI org's images-per-minute tier.
setGlobalOptions({ region: REGION, maxInstances: 20, concurrency: 1 });

interface RenderSheet {
  key: string;
  label: string;
  prompt: string;
  inputPath: string;
  correctionNotes?: unknown;
  protectMaskPath?: string;
  guidePath?: string;
  useProtectMaskForEdit?: boolean;
  status: 'queued' | 'running' | 'done' | 'error';
  outputPath?: string;
  flaggedPage?: { source: string; output: string };
  error?: string;
  showcase?: boolean;
  geometryLock?: boolean;
  resultKind?: 'hybrid' | 'ai-polished' | 'legacy-ai' | 'ai-page';
}
interface RenderJob {
  mapBatchId?: string;
  uid: string;
  siteId: string;
  style: string;
  /** Which image API this job is billed against — 'openai' or 'gemini'. The contract validates it
   *  (workerRenderJobContractError) before a single byte is sent anywhere. There used to be a
   *  second field, `provider`, which this worker branched on and NOTHING ever wrote; see the note
   *  on RENDER_ENGINES in render-job-contract.ts for why that had to go rather than be populated. */
  engine: string;
  /** Absent on jobs written before the quality dial existed — read as 'high', which is what every
   *  render used until then. Must stay optional: old docs in the queue have no such field. */
  quality?: 'high' | 'medium' | 'low';
  sheets: RenderSheet[];
  status: string;
}

const dayKey = () => new Date().toISOString().slice(0, 10); // yyyy-mm-dd

// Read a JPEG's pixel dimensions from its SOFn marker (no deps), so we can request an
// aspect-matched output size instead of 'auto' (which guarantees no particular detail).
function jpegDims(buf: Buffer): { w: number; h: number } | null {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}
// Aspect-matched gpt-image-2 output size at ~3.3 MP — the most stable detail (outputs above
// 2560×1440 are documented "experimental"). Both edges must be multiples of 16, aspect ≤ 3:1,
// 0.66–8.3 MP. Falls back to 'auto' if the input is unreadable or the target is out of range.
function pickSize(dims: { w: number; h: number } | null): string {
  return dims ? openAiMapRequestedSize(dims.w, dims.h) : 'auto';
}

// One paid OpenAI edit. A timeout or server error may have occurred after billing;
// never silently buy a second image. The farmer can review the outcome before a new request.
async function openaiEdit(
  key: string,
  imageB64: string,
  prompt: string,
  maskB64?: string,
  references?: {style?: Buffer | null; review?: Buffer} | null,
  _attempt = 0,
  // Keep the requested money dial; model upgrades do not raise the quality tier.
  // Defaulted here as well as at the call site so an old job doc written before the field existed
  // still renders exactly as it always did.
  quality: 'high' | 'medium' | 'low' = 'high',
 ): Promise<string> {
  const {style:styleReference,review} = references ?? {};
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ATTEMPT_TIMEOUT_MS);
  let res: Response;
  try {
    const buf = Buffer.from(imageB64, 'base64');
    const form = new FormData();
    form.append('model', OPENAI_MAP_MODEL);
    form.append('prompt', styleReference
      ? [
          'IMAGE ROLES:',
          'Image 1 is the only source of site content, geometry, framing and feature placement.',
          'Image 2 is an appearance-only style swatch. Apply Image 2\'s painterly palette, material rendering, ground texture and tonal separation to the editable pixels of Image 1.',
          'Copy no geometry, roof outline, object, planting, route, marker, writing, label, arrow or layout from Image 2.',
          prompt,
        ].join('\n\n')
      : prompt);
    form.append('n', '1');
    form.append('size', pickSize(pngDims(buf) ?? jpegDims(buf))); // PNG first — composites are always PNG; 'auto' guarantees no detail
    form.append('quality', quality); // Keep the existing tiers; do not opt into 2.5's xhigh/max spend.
    form.append('output_format', 'png'); // lossless — no JPEG ringing around fine legend lettering
    form.append('moderation', 'low'); // less-restrictive filter — fewer spurious refusals on aerial land photos
    // Storage path is historically named "composite.jpg"/input-*.jpg (harmless — GCS doesn't care about
    // extensions), but the actual bytes are PNG; label the Blob correctly for OpenAI.
    form.append('image[]', new Blob([buf as unknown as Uint8Array], { type: 'image/png' }), 'composite.png');
    if (styleReference) {
      form.append('image[]', new Blob([styleReference as unknown as Uint8Array], { type: 'image/jpeg' }), 'precision-atlas-style-reference.jpg');
    }
    if (review) form.append('image[]', new Blob([review as unknown as Uint8Array], { type: 'image/jpeg' }), 'previous-illustration-with-pins.jpg');
    if (maskB64) {
      const maskBuf = Buffer.from(maskB64, 'base64');
      form.append('mask', new Blob([maskBuf as unknown as Uint8Array], { type: 'image/png' }), 'mask.png');
    }
    res = await fetch('https://api.openai.com/v1/images/edits', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body: form,
      signal: ctrl.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    throw new Error(`network/abort: ${String(e)}. No automatic retry; check the provider outcome before a new request.`);
  }
  clearTimeout(timer);

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    // The payload goes to the function log where a developer can read it. The farmer gets a
    // sentence: this string lands in the sheet's `error` field and is printed, in red, under the
    // Design Studio's own controls. Rory hit the unmapped version — a whole 400 body reading
    // `{"error":{"message":"Billing hard limit has been reached",...,"code":"hard_limit_reached"}}`
    // on screen, which says nothing to someone standing in a field and does not even hint that the
    // free exact sheets still work perfectly.
    console.error('openai_error', JSON.stringify({ status: res.status, detail: detail.slice(0, 400) }));
    throw new Error(friendlyProviderError(res.status, detail));
  }
  const data = (await res.json()) as {
    data?: Array<{ b64_json?: string }>;
    usage?: { input_tokens?: number; output_tokens?: number; total_tokens?: number;
              input_tokens_details?: { image_tokens?: number; text_tokens?: number } };
  };
  // THE ONLY HONEST SOURCE OF COST. OpenAI publishes no dollar table above 1536x1024, and does not
  // document the input-image token count for this model at all, so every per-render figure we have
  // is an estimate. The API returns the real numbers on every response and this line used to
  // discard them. Logging is free, changes no behaviour, and turns the next pricing decision into
  // arithmetic on invoices instead of a guess.
  const b64 = data?.data?.[0]?.b64_json;
  if (data?.usage) {
    console.log('openai_image_usage', JSON.stringify({ model: OPENAI_MAP_MODEL, quality, ...data.usage }));
  }
  if (!b64) throw new Error('OpenAI returned no image');
  return b64;
}

// Patch one sheet in the job's `sheets` array. Transaction avoids lost updates across concurrent
// sheets. safePatch swallows its own failure so a patch error never aborts the batch.
async function patchSheet(ref: DocumentReference, key: string, patch: Partial<RenderSheet>, artwork?: ArtworkEvidence): Promise<void> {
  await db.runTransaction(async (tx) => {
    const doc = await tx.get(ref);
    const data = doc.data() as RenderJob | undefined;
    if (!data) return;
    const sheets = data.sheets.map((s) => (s.key === key ? { ...s, ...patch } : s));
    tx.update(ref, { sheets, updatedAt: FieldValue.serverTimestamp() });
    // A client can create an arbitrary queued job; only the worker may write this
    // subdocument. Keep the verdict and the sheet transition atomic.
    if (artwork) tx.set(ref.collection('internal').doc('artwork'), { jobCreatedAt: doc.createTime?.toMillis() ?? null, sheets: { [key]: artwork } }, { merge: true });
  });
}
async function safePatch(ref: DocumentReference, key: string, patch: Partial<RenderSheet>): Promise<void> {
  try {
    await patchSheet(ref, key, patch);
  } catch (e) {
    logger.error(`patchSheet failed for ${key}`, e);
  }
}

type ClaimResult = { proceed: true; sheetCount: number } | { proceed: false; reason: string };

// Atomic gate: kill switch + idempotency claim + per-user daily quota, all in one transaction, all
// reads before writes. Returns proceed:false (and writes a terminal status) when the job must stop.
async function claimJob(ref: DocumentReference, jobId: string): Promise<ClaimResult> {
  const cfgRef = db.doc('app_config/renders');
  return db.runTransaction(async (tx) => {
    const [cfgSnap, jobSnap] = await Promise.all([tx.get(cfgRef), tx.get(ref)]);
    const job = jobSnap.data() as RenderJob | undefined;
    if (!job) return { proceed: false, reason: 'missing' };

    // Idempotency — only the invocation that finds it 'queued' proceeds.
    if (job.status !== 'queued') return { proceed: false, reason: `already ${job.status}` };

    // Kill switch — default OFF (doc absent ⇒ disabled) so the pipeline can't spend until enabled.
    if (cfgSnap.data()?.enabled !== true) {
      tx.update(ref, { status: 'error', error: 'AI rendering is temporarily turned off.', updatedAt: FieldValue.serverTimestamp() });
      return { proceed: false, reason: 'kill-switch off' };
    }

    // Validate BEFORE touching either usage counter. Duplicate keys otherwise make
    // two workers edit the same input/output path and call OpenAI twice, while
    // unknown keys can consume the shared daily budget without rendering anything.
    const contractError = workerRenderJobContractError(job);
    if (contractError) {
      tx.update(ref, {
        status: 'error',
        error: `Invalid render job: ${contractError}.`,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { proceed: false, reason: `invalid: ${contractError}` };
    }

    // Re-read the account, tenant suspension and personal switch in this transaction.
    // Old tokens and previously queued jobs cannot retain a permission the owner revoked.
    const account = await getAuth().getUser(job.uid);
    const access = decideManagedAiRenderAccess((await loadAiMapContext(db, account, tx)).policy);
    if (!access.allowed) {
      tx.update(ref, { status: 'error', error: access.message, updatedAt: FieldValue.serverTimestamp() });
      return { proceed: false, reason: `tester-access: ${access.reason}` };
    }

    // Per-user daily quota — the enforceable spend cap (rules can't do cross-doc counters).
    // ALL READS FIRST: Firestore rejects a transaction that reads after it writes, and the global
    // counter below has to be read here rather than inside the branches.
    const usageRef = db.doc(`render_usage/${job.uid}_${dayKey()}`);
    const globalRef = db.doc(`render_usage/GLOBAL_${dayKey()}`);
    const [usageSnap, globalSnap] = await Promise.all([tx.get(usageRef), tx.get(globalRef)]);
    const usedSheets = (usageSnap.data()?.sheets as number) ?? 0;
    const usedJobs = (usageSnap.data()?.jobs as number) ?? 0;
    const n = Array.isArray(job.sheets) ? job.sheets.length : 0;
    const isOwner = OWNER_UIDS.has(job.uid);
    const sheetCap = isOwner ? OWNER_SHEETS_PER_DAY : MAX_SHEETS_PER_DAY;
    const jobCap = isOwner ? OWNER_JOBS_PER_DAY : MAX_JOBS_PER_DAY;
    if (usedJobs >= jobCap || usedSheets + n > sheetCap) {
      tx.update(ref, {
        status: 'error',
        error: `You've used today's AI maps (${sheetCap} sheets a day). The exact maps are free and unlimited — or try again tomorrow.`,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { proceed: false, reason: 'quota' };
    }

    // WHOLE-APP daily ceiling. Without this the per-user cap bounds nothing: total spend scales
    // with signups. Owners are counted but not blocked, so a busy day can't lock out testing.
    const globalUsed = (globalSnap.data()?.sheets as number) ?? 0;
    const globalCap = (cfgSnap.data()?.dailySheetBudget as number) ?? GLOBAL_SHEETS_PER_DAY_DEFAULT;
    if (!isOwner && globalUsed + n > globalCap) {
      logger.warn(JSON.stringify({ evt: 'global_budget_hit', jobId, uid: job.uid, globalUsed, globalCap, want: n }));
      tx.update(ref, {
        status: 'error',
        error: "AI maps have reached today's budget for everyone. The exact maps are free, instant and unlimited — or try the AI again tomorrow.",
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { proceed: false, reason: 'global-budget' };
    }

    tx.set(usageRef, { sheets: usedSheets + n, jobs: usedJobs + 1, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    tx.set(globalRef, { sheets: globalUsed + n, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    tx.update(ref, { status: 'running', updatedAt: FieldValue.serverTimestamp() });
    return { proceed: true, sheetCount: n };
  });
}

export const runRenderJob = onDocumentCreated(
  { document: 'render_jobs/{jobId}', secrets: [OPENAI_API_KEY, GEMINI_API_KEY], timeoutSeconds: 540, memory: '1GiB' },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const ref = snap.ref;
    const jobId = event.params.jobId as string;
    const started = Date.now();

    try {
      const job = snap.data() as RenderJob;

      const claim = await claimJob(ref, jobId);
      if (!claim.proceed) {
        logger.info(JSON.stringify({ evt: 'job_skipped', jobId, uid: job.uid, reason: claim.reason }));
        return;
      }

      // Stamp the server-selected model, never a model id supplied by the client. A finished job
      // can be reopened after the next model upgrade and must still name its original generator.
      const quality = job.quality === 'medium' || job.quality === 'low' ? job.quality : 'high';
      // Keep worker selection in step with the Studio label for every Gemini quality tier.
      const geminiModel = geminiModelForQuality(quality);
      if (job.engine === 'openai') await ref.update({ model: OPENAI_MAP_MODEL });
      if (job.engine === 'gemini') await ref.update({ model: GEMINI_IMAGE_MODELS[geminiModel] });
      const key = OPENAI_API_KEY.value();
      // A Gemini job with no Gemini secret must die HERE, named, before any sheet is attempted.
      // The branch below has never run in production, and its last bug (asking a text model for an
      // image) failed in a way indistinguishable from a bad key — so the one failure this worker
      // can identify with certainty is the one it must not let through as a generic render error.
      const geminiKey = job.engine === 'gemini' ? GEMINI_API_KEY.value() : '';
      if (job.engine === 'gemini' && !geminiKey) {
        await ref.update({ status: 'error', error: 'Gemini rendering is not configured on the server (GEMINI_API_KEY secret is missing).', updatedAt: FieldValue.serverTimestamp() });
        logger.error(JSON.stringify({ evt: 'job_failed', jobId, uid: job.uid, reason: 'missing_gemini_secret' }));
        return;
      }
      const bucket = getStorage().bucket();
      const deadline = started + JOB_DEADLINE_MS;

      // Reject sheets whose key isn't a known layer (path scoping + prompt clamp happen per sheet).
      for (const s of job.sheets) {
        if (!ALLOWED_KEYS.has(s.key)) await safePatch(ref, s.key, { status: 'error', error: 'unknown sheet' });
      }
      const work = job.sheets.filter((s) => ALLOWED_KEYS.has(s.key) && s.status !== 'done');

      // Each page decodes two full-resolution panels. Serialise just this
      // memory-heavy phase while the network requests still run in parallel.
      let assembly = Promise.resolve();
      async function worker(): Promise<void> {
        for (;;) {
          const sheet = work.shift();
          if (!sheet) return;
          if (Date.now() > deadline) {
            await safePatch(ref, sheet.key, { status: 'error', error: 'ran out of time — try again' });
            continue;
          }
          try {
            await safePatch(ref, sheet.key, { status: 'running' });
            // inputPath is DERIVED, never trusted from the client — closes the confused-deputy hole.
            const inputPath = `renders/${job.uid}/${jobId}/input-${sheet.key}.jpg`;
            const batch = job.mapBatchId
              ? await authorisedInput(new ConnectorStorage(db),job.uid,jobId,job.mapBatchId,sheet.key)
              : null;
            if (batch && (sheet.resultKind !== 'ai-page' || job.siteId !== batch.quote.siteId ||
              job.engine !== batch.quote.engine || quality !== batch.quote.quality || job.style !== batch.quote.style))
              throw Error('Job settings disagree with the approved page. No provider request.');
            const [buf] = batch ? [batch.bytes] : await bucket.file(inputPath).download();
            // Keep the approved exact plan for comparison only. Sending its finished
            // typography and bars caused the provider to trace them into the artwork.
            // Every overhead page now travels with its own guide. Oblique views build theirs
            // separately and keep their own brief.
            const page = sheet.resultKind === 'ai-page';
            if (page && !batch && !sheet.guidePath && !job.style.startsWith('oblique:'))
              throw Error('This Studio tab is out of date. Refresh Studio and prepare the sheet again. No AI charge.');
            const guide = batch?.guide ?? (page && sheet.guidePath
              ? (await bucket.file(`renders/${job.uid}/${jobId}/guide-${sheet.key}.png`).download())[0] : undefined);
            if (guide) {
              const exactSize = pngDims(buf), guideSize = pngDims(guide);
              if (!exactSize || guideSize?.w !== exactSize.w || guideSize.h !== exactSize.h || hash(guide) === hash(buf))
                throw Error('The illustration guide does not match this sheet. No provider request.');
            }
            const providerInput = guide ?? buf;
            if (batch && batch.prompt !== sheet.prompt) throw Error('Illustration guide changed.');
            let prompt = String(sheet.prompt ?? '').slice(0, PROMPT_MAX);
            if (!prompt) throw new Error('empty prompt');
            // All source material must exist before a paid dispatch. A missing mask cannot
            // turn a protected job into an unprotected one (nor waste a provider call).
            const protectMaskPath = `renders/${job.uid}/${jobId}/mask-${sheet.key}.png`;
            const scoreMask = sheet.protectMaskPath
              ? (await bucket.file(protectMaskPath).download())[0]
              : undefined;
            if (scoreMask) {
              const sourceDims = pngDims(buf), maskDims = pngDims(scoreMask);
              if (!sourceDims || !maskDims || sourceDims.w !== maskDims.w || sourceDims.h !== maskDims.h)
                throw new Error('Invalid protection mask; no image was requested.');
            }
            const maskB64 = scoreMask && sheet.useProtectMaskForEdit !== false ? scoreMask.toString('base64') : undefined;
            let review: Buffer | undefined;
            if (sheet.correctionNotes !== undefined) {
              if (!validCorrectionNotes(sheet.correctionNotes) || maskB64) throw new Error('Invalid correction guide.');
              const file = bucket.file(`renders/${job.uid}/${jobId}/review-${sheet.key}.jpg`);
              const [meta] = await file.getMetadata();
              if (Number(meta.size) > 2 * 1024 * 1024 || meta.contentType !== 'image/jpeg') throw new Error('Invalid correction image.');
              [review] = await file.download();
              if (!jpegDims(review)) throw new Error('Unreadable correction image.');
              prompt += '\n\n' + correctionInstructions(sheet.correctionNotes);
            }
            // Precision Atlas is the reversible, reference-guided path.
            //
            // NEVER send the style reference alongside a mask. Verified against the live API
            // (job …_verify_run1): with two entries in image[] AND a mask, gpt-image-2 filled the
            // entire editable region with solid black — 20.6% of the sheet, matching the mask's
            // 20.3% editable area exactly, while the protected surround painted normally. The
            // The second image evidently breaks the mask's meaning. Single-image jobs are unaffected
            // (every earlier render has 0% black), so gate the reference on there being no mask.
            let outB64: string;
            
            const currentAccount = await getAuth().getUser(job.uid);
            const currentAccess = decideManagedAiRenderAccess((await loadAiMapContext(db, currentAccount)).policy);
            if (!currentAccess.allowed) throw new Error(currentAccess.message);

            if (job.engine === 'gemini') {
              outB64 = await renderGeminiMap(geminiKey, providerInput, prompt, geminiModel, geminiImageSize(quality), review, sheet.resultKind === 'ai-page');

            } else {
              const styleReference = job.style === 'precision_atlas' && sheet.geometryLock === true && !maskB64
                ? await loadPrecisionAtlasReference()
                : null;
              outB64 = await openaiEdit(key, providerInput.toString('base64'), prompt, maskB64, {style:styleReference,review}, 0, quality);
            }
            
            const output = Buffer.from(outB64, 'base64');
            let artwork = guide ? await verifyIllustration(buf, guide, output, job.engine)
              : await verifyArtwork(buf, output, job.engine, scoreMask, page);
            // Legacy Gemini masked edits additionally require the original full-resolution
            // protected pixels. Keep that existing rule; a raw difference score doesn't certify it.
            if (job.engine === 'gemini' && maskB64 && artwork.status === 'redrawn') {
              try {
                const inputPng = PNG.sync.read(buf), outputPng = PNG.sync.read(output), maskPng = PNG.sync.read(scoreMask!);
                if (inputPng.width !== outputPng.width || inputPng.height !== outputPng.height)
                  throw new Error('Gemini masked edit did not preserve the exact source dimensions.');
                const diff = compareRenders(new Uint8ClampedArray(inputPng.data), new Uint8ClampedArray(outputPng.data),
                  { protectMask: new Uint8ClampedArray(maskPng.data) });
                if (diff.protectedMismatches > 0) throw new Error(`gemini_protected_region_drift: ${diff.protectedMismatches} changed protected pixels`);
              } catch (error) {
                artwork = { ...artwork, status: 'rejected', reason: String(error).slice(0, 250) };
              }
            }
            if (artwork.status !== 'redrawn') {
              let flaggedPage: RenderSheet['flaggedPage'];
              if (reviewablePage(sheet.resultKind, Boolean(batch), artwork)) {
                // A separate owner-only object with no public download token or gallery path.
                const file = bucket.file(`renders/${job.uid}/${jobId}/flagged-${sheet.key}.png`);
                try {
                  await file.save(output, { contentType: 'image/png', resumable: false,
                    metadata: { cacheControl: 'private, no-store' }, preconditionOpts: { ifGenerationMatch: 0 } });
                  const [stored] = await file.download();
                  if (hash(stored) === artwork.outputSha256) {
                    flaggedPage = { source: artwork.sourceSha256!, output: artwork.outputSha256 };
                    artwork = { ...artwork, reviewAvailable: true,
                      reason: 'Possible missing content. Review the flagged page privately in Studio against its exact reference.' };
                  }
                } catch {
                  logger.warn('Private review copy unavailable', { jobId, key: sheet.key });
                }
              }
              await patchSheet(ref, sheet.key, { status: 'error', error: artwork.reason ?? 'No usable new artwork.',
                ...(flaggedPage ? { flaggedPage } : {}) }, artwork);
              continue; // Never regenerate or publish a rejected provider output as a finished map.
            }
            if (batch) {
              // No Firebase bearer token on private review pages. Only publish
              // a gallery record after a byte-for-byte storage readback.
              const id = hash(JSON.stringify([job.uid,jobId,sheet.key]));
              const store = new ConnectorStorage(db);
              const previous = assembly;
              let release!: () => void;
              assembly = new Promise<void>(resolve => { release = resolve; });
              await previous;
              try {
                const result = await assembleReviewMap(buf,output,job.engine,guide);
                const metadata = galleryMetadata(batch.quote,jobId,sheet.key,buf,output,result,sheet.prompt);
                for (const [path, bytes, digest] of [
                  [galleryPath(job.uid,id), result.page, metadata.sha256],
                  [exactPath(job.uid,id), result.exact, metadata.sourceSha256],
                ] as const) {
                  const file = bucket.file(path);
                  await file.save(bytes,{contentType:'image/png',preconditionOpts:{ifGenerationMatch:0}});
                  const [stored] = await file.download();
                  if (hash(stored)!==digest) throw Error('Gallery readback failed.');
                }
                await store.ref('finished_maps',id).create({...metadata,uid:job.uid,id});
                await patchSheet(ref,sheet.key,{status:'done'},{...artwork,verifiedMapId:id});
              } catch {
                await patchSheet(ref,sheet.key,{status:'error',error:'Finishing or gallery confirmation failed. Do not retry generation.'},artwork);
              } finally { release(); }
              continue;
            }
            const outputPath = `renders/${job.uid}/${jobId}/output-${sheet.key}.png`; // output_format is png now
            // firebaseStorageDownloadTokens: without it, a client getDownloadURL() on an Admin-SDK
            // upload fails and the browser can never pull the finished sheet back (job says "done"
            // but the gallery stays empty). The token makes getDownloadURL return a usable URL.
            await bucket.file(outputPath).save(output, {
              contentType: 'image/png',
              metadata: { metadata: { firebaseStorageDownloadTokens: randomUUID() } },
            });
            await patchSheet(ref, sheet.key, { status: 'done', outputPath }, artwork);
          } catch (err) {
            logger.error(`render sheet failed: ${sheet.key}`, err);
            await safePatch(ref, sheet.key, { status: 'error', error: String(err).slice(0, 300) });
          }
        }
      }

      const pool = Array.from({ length: Math.min(CONCURRENCY, Math.max(1, work.length)) }, worker);
      const settled = await Promise.allSettled(pool);
      settled.forEach((r) => {
        if (r.status === 'rejected') logger.error('worker pool rejection', r.reason);
      });

      const fresh = (await ref.get()).data() as RenderJob;
      const doneCount = fresh.sheets.filter((s) => s.status === 'done').length;
      await ref.update({
        status: doneCount === 0 ? 'failed' : 'complete',
        updatedAt: FieldValue.serverTimestamp(),
      });
      logger.info(JSON.stringify({ evt: 'job_done', jobId, uid: job.uid, done: doneCount, total: fresh.sheets.length, ms: Date.now() - started }));
    } catch (err) {
      // Guaranteed terminal state — no job may hang in 'running' after an unexpected throw.
      logger.error(`runRenderJob fatal: ${jobId}`, err);
      try {
        await ref.update({ status: 'error', error: 'render worker failed', updatedAt: FieldValue.serverTimestamp() });
      } catch (e) {
        logger.error(`could not mark ${jobId} errored`, e);
      }
    }
  },
);

// Whole-job failure backstop: an OOM/crash/timeout kill leaves no terminal write, so a job could sit
// 'running' forever. Every 10 min, mark jobs stuck 'queued'/'running' past STALE_JOB_MS as 'failed'.
// Requires the (status, updatedAt) composite index in firestore.indexes.json.
export const sweepStaleRenderJobs = onSchedule({ schedule: 'every 10 minutes', region: REGION }, async () => {
  const cutoff = Timestamp.fromMillis(Date.now() - STALE_JOB_MS);
  let swept = 0;
  for (const status of ['queued', 'running']) {
    const q = await db
      .collection('render_jobs')
      .where('status', '==', status)
      .where('updatedAt', '<', cutoff)
      .limit(200)
      .get();
    for (const d of q.docs) {
      await d.ref.update({ status: 'failed', error: 'render timed out — please try again', updatedAt: FieldValue.serverTimestamp() });
      swept += 1;
    }
  }
  if (swept) logger.info(JSON.stringify({ evt: 'sweeper', swept }));
});
