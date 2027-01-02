import { z } from 'zod';
import { assertPageContract } from '../../../lib/ai-render/whole-page';
import { RENDER_SHEET_KEYS } from '../render-job-contract';
import { assembleReviewMap, galleryMetadata } from '../map-gallery';
import { exactPath, galleryPath } from './map-library';
import { fail, hash, identifier } from './policy';
import type { ConnectorStorage } from './storage';

const digest = z.string().regex(/^[a-f0-9]{64}$/);
const request = z.object({
  jobId: z.string().max(128), sheetKey: z.enum(RENDER_SHEET_KEYS),
  siteId: z.string(), designRevision: digest,
}).strict();

// The device can identify a saved page, never supply its pixels, paths or verdict.
// A retry after a lost response must also work if the temporary originals have expired.
export async function syncStudioPage(store: ConnectorStorage, uid: string, raw: unknown) {
  const {jobId, sheetKey, siteId, designRevision} = request.parse(raw);
  const ref = store.db.collection('render_jobs').doc(identifier(jobId));
  const evidence = ref.collection('internal').doc('artwork');
  const id = hash(JSON.stringify([uid, jobId, sheetKey]));
  const gallery = store.ref('finished_maps', id);
  const snap = await ref.get();
  const job = snap.data();
  if (!job || job.uid !== uid || job.siteId !== siteId || !jobId.startsWith(uid + '_') ||
      !(await store.sites(uid)).some(s => s.id === siteId)) fail('Saved map unavailable.', 404);
  const sheet = Array.isArray(job.sheets) && job.sheets.find(s => s.key === sheetKey);
  const root = `renders/${uid}/${jobId}`;
  const source = `${root}/input-${sheetKey}.jpg`;
  const output = `${root}/output-${sheetKey}.png`;
  const guide = `${root}/guide-${sheetKey}.png`;
  if (job.mapBatchId || job.designRevision !== designRevision || !sheet ||
      sheet.status !== 'done' || sheet.resultKind !== 'ai-page' || sheet.inputPath !== source ||
      sheet.outputPath !== output || sheet.flaggedPage) fail('No completed Studio page.', 409);
  assertPageContract(sheet);
  const check = await evidence.get();
  const proof = check.data()?.sheets?.[sheetKey];
  if (!snap.createTime || check.data()?.jobCreatedAt !== snap.createTime.toMillis() ||
      proof?.status !== 'redrawn' || proof.reviewAvailable ||
      !digest.safeParse(proof.sourceSha256).success || !digest.safeParse(proof.outputSha256).success ||
      (proof.guideSha256 !== undefined && !digest.safeParse(proof.guideSha256).success) ||
      (proof.verifiedMapId && proof.verifiedMapId !== id)) fail('Artwork verification unavailable.', 409);

  function matches(record: Record<string, unknown> | undefined) {
    return record?.uid === uid && record.id === id && record.siteId === siteId &&
      record.designRevision === designRevision && record.jobId === jobId &&
      record.sheetKey === sheetKey && record.status === 'verified' &&
      record.sha256 === proof.outputSha256 && record.sourceSha256 === proof.sourceSha256;
  }
  const receipt = {mapId: id, status: 'verified', visualReview: 'required'};
  if (proof.verifiedMapId === id && matches((await gallery.get()).data())) return receipt;

  const scene = JSON.parse(job.sceneJson);
  const {step, updatedAt, rev, ...state} = scene.state;
  if (state.siteId !== siteId || hash(JSON.stringify({...scene, state})) !== designRevision)
    fail('The original drawing could not be verified.', 409);

  const bucket = store.bucket();
  async function read(path: string, expected: string) {
    const file = bucket.file(path);
    const [meta] = await file.getMetadata();
    const size = Number(meta.size);
    if (!Number.isSafeInteger(size) || size < 1 || size > 16 * 1024 * 1024) fail('Unsupported page size.', 422);
    const [bytes] = await file.download();
    if (bytes.length !== size || hash(bytes) !== expected) fail('Saved artwork changed.', 409);
    return bytes;
  }
  const input = await read(source, proof.sourceSha256);
  const png = await read(output, proof.outputSha256);
  const reference = proof.guideSha256 ? await read(guide, proof.guideSha256) : undefined;
  const result = await assembleReviewMap(input, png, job.engine, reference);
  const metadata = galleryMetadata({
    siteId, designRevision, imagery: scene.underlay, imageDigest: scene.sourceImageDigest,
    style: job.style, view: job.style.startsWith('oblique:') ? 'oblique' : 'overhead',
    engine: job.engine, model: job.model, quality: job.quality ?? 'high',
  }, jobId, sheetKey, input, png, result, sheet.prompt);

  // A device can close between these writes. Never overwrite another copy, even
  // on a concurrent retry. Read both private objects back before publishing.
  for (const [path, bytes, expected] of [
    [galleryPath(uid, id), result.page, metadata.sha256],
    [exactPath(uid, id), result.exact, metadata.sourceSha256],
  ] as const) {
    try {
      await bucket.file(path).save(bytes, {contentType: 'image/png', preconditionOpts: {ifGenerationMatch: 0}});
    } catch (err) {
      if (Number((err as {code?: unknown}).code) !== 412) throw err;
    }
    await read(path, expected);
  }
  await store.db.runTransaction(async tx => {
    const [current, checked, saved] = await tx.getAll(ref, evidence, gallery);
    const now = checked.data()?.sheets?.[sheetKey];
    if (!current.createTime?.isEqual(snap.createTime!) || checked.data()?.jobCreatedAt !== snap.createTime!.toMillis() ||
        now?.status !== 'redrawn' || now.reviewAvailable || now.sourceSha256 !== proof.sourceSha256 ||
        now.outputSha256 !== proof.outputSha256 || (now.verifiedMapId && now.verifiedMapId !== id) ||
        (saved.exists && !matches(saved.data()))) fail('The verified page changed.', 409);
    if (!saved.exists) tx.create(gallery, {...metadata, uid, id});
    if (!now.verifiedMapId) tx.update(evidence, {
      sheets: {...checked.data()?.sheets, [sheetKey]: {...now, verifiedMapId: id}},
    });
  });
  return receipt;
}
