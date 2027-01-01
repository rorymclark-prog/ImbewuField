import { AttachmentPreview } from './image-response';
import { verifyArtwork, verifyIllustration, rawArtworkPreview } from '../artwork-verification';
import { RENDER_SHEET_KEYS } from '../render-job-contract';
import { fail, identifier } from './policy';
// The art reader needs only these capabilities, not the connector's auth/tenant
// implementation or its dependencies. Production supplies the real storage and
// requireSite gate; root CI exercises the same reader with synthetic fixtures.
type ArtworkContext = { grant: { uid: string } };
type ArtworkStore<C extends ArtworkContext> = {
  db: { collection(name: string): { doc(id: string): { get(): Promise<{ data(): Record<string, any> | undefined }> } } };
  requireSite(c: C, siteId: string): Promise<unknown>;
  bucket(): { file(path: string): {
    getMetadata(): Promise<[{ size?: string | number }, ...unknown[]]>;
    download(): Promise<[Buffer, ...unknown[]]>;
  } };
};

// Only the protected worker subdocument supplies a new verdict. Historical jobs have
// no proof: their raw provider output is not a finished or verified gallery map.
export function jobSummary(id: string, j: Record<string, any>, evidence: Record<string, any> = {}) {
  const sheets = (Array.isArray(j.sheets) ? j.sheets : []).map((s: any) => {
    const proof = Object.hasOwn(evidence, s.key) ? evidence[s.key] : undefined;
    const verified = Boolean(proof?.status==='redrawn' && s.status==='done' && /^[a-f0-9]{64}$/.test(proof.verifiedMapId));
    const outcome = verified ? 'verified' : proof?.status === 'redrawn' && s.status === 'done' ? 'awaiting-finishing'
      : ['unchanged', 'filtered-only', 'rejected'].includes(proof?.status) ? proof.status
      : s.status === 'done' ? 'unverified' : s.status === 'error' ? 'failed' : s.status;
    return { key: s.key, label: s.label, status: outcome, workerStatus: s.status,
      providerCompleted: Boolean(proof) || s.status === 'done', artwork: proof ?? null,
      error: s.error ?? null, rawOutputAvailable: s.status === 'done' &&
        [`renders/${j.uid}/${id}/output-${s.key}.png`, `renders/${j.uid}/${id}/output-${s.key}.jpg`].includes(s.outputPath),
      resultKind: s.resultKind ?? null, finalAssembly: verified ? 'assembled' : 'not-confirmed',
      galleryPersistence: verified ? 'read-back' : 'not-confirmed', finalMapVerified: verified,
      mapId: verified ? proof.verifiedMapId : null };
  });
  const states = new Set(sheets.map(s => s.status));
  const terminal = ['complete', 'failed', 'error'].includes(j.status);
  const finalStates = new Set(['verified', 'awaiting-finishing', 'unverified', 'unchanged', 'filtered-only', 'rejected', 'failed']);
  const status = !terminal ? j.status : states.size === 1 && finalStates.has([...states][0])
    ? [...states][0] : j.status === 'complete' ? 'partial-or-unverified' : 'failed';
  return { id, siteId: j.siteId, status, workerStatus: j.status, engine: j.engine ?? null,
    model: j.model ?? null, quality: j.quality ?? null, style: j.style ?? null,
    designRevision: j.designRevision ?? null, outputMode: j.outputMode ?? null, error: j.error ?? null,
    sheets, finalMapVerified: status === 'verified', finalAssembly: status === 'verified' ? 'assembled' : 'not-confirmed',
    galleryPersistence: status === 'verified' ? 'read-back' : 'not-confirmed',
    next: sheets.some((s: { artwork?: { reviewAvailable?: boolean } }) => s.artwork?.reviewAvailable)
      ? 'Open the flagged page in Studio on the submitting device. It is not a finished map. No new generation is needed.'
      : j.mapBatchId || status === 'verified' ? 'Use get_finished_map for each verified map ID. Verify factual details against the exact panel. Do not retry paid calls.' : 'Raw artwork and provider completion are not a finished map. Use inspect_render_artwork for a historical raw PNG comparison; For a completed Studio AI page, open Saved maps and choose Sync to ChatGPT. Do not retry a paid render automatically.' };
}

/** Read-only legacy audit: never dispatch a provider or write anything to the garden. */
export async function inspectRenderArtwork<C extends ArtworkContext>(store: ArtworkStore<C>, c: C, jobId: string, sheetKey: string, preview?: 'source' | 'output') {
  identifier(jobId);
  if (!(RENDER_SHEET_KEYS as readonly string[]).includes(sheetKey)) fail('Unknown render sheet.', 422);
  const job = (await store.db.collection('render_jobs').doc(jobId).get()).data();
  if (!job || job.uid !== c.grant.uid) fail('Job not found.', 404);
  await store.requireSite(c, job.siteId);
  const sheet = Array.isArray(job.sheets) && job.sheets.find((s: any) => s.key === sheetKey);
  if (!sheet || sheet.status !== 'done') fail('No retained provider output for this sheet.', 404);
  const root = `renders/${c.grant.uid}/${jobId}`;
  // Derive every storage path; the job was originally supplied by an untrusted client.
  if (sheet.outputPath !== `${root}/output-${sheetKey}.png`) fail('Only retained PNG artwork is supported by this comparison.', 422);
  async function read(path: string) {
    const file = store.bucket().file(path);
    const [meta] = await file.getMetadata();
    const size = Number(meta.size);
    if (!Number.isSafeInteger(size) || size < 1 || size > 16 * 1024 * 1024) fail('Artwork exceeds the comparison limit.', 422);
    const [bytes] = await file.download();
    if (bytes.length !== size) fail('Artwork changed while reading.', 409);
    return bytes;
  }
  const source = await read(`${root}/input-${sheetKey}.jpg`);
  const output = await read(`${root}/output-${sheetKey}.png`);
  const mask = sheet.protectMaskPath ? await read(`${root}/mask-${sheetKey}.png`) : undefined;
  const guide = sheet.guidePath ? await read(`${root}/guide-${sheetKey}.png`) : undefined;
  const details = { jobId, siteId: job.siteId, sheetKey, engine: job.engine ?? null, model: job.model ?? null,
    designRevision: job.designRevision ?? null, artwork: guide ? await verifyIllustration(source, guide, output, job.engine)
      : await verifyArtwork(source, output, job.engine, mask, sheet.resultKind === 'ai-page'),
    finalMapVerified: false, galleryPersistence: 'not-confirmed',
    limits: 'No paid generation. Compares the stored provider PNG to its submitted source; neither cartographic accuracy nor final assembly is certified.' };
  if (!preview) return details;
  try {
    const image = rawArtworkPreview(preview === 'source' ? source : output);
    if (image.length > 1024 * 1024) throw Error();
    return new AttachmentPreview({...details, preview, previewKind: 'raw-artwork-not-final-map'}, image.toString('base64'), 'image/png');
  } catch {
    fail('Could not preview the raw artwork within the size limits.', 422);
  }
}
