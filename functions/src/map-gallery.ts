import { pageShapeChanged, planFacts } from '../../lib/ai-render/whole-page';
import { pngDims } from './image-dimensions';
import { verifyArtwork, verifyIllustration } from './artwork-verification';
import { hash } from './connector/policy';
import type { Quote } from './map-batch';

// The key and labels belong to the model's page. Preserve every byte, including
// margins at the native output size. The exact plan lives in a separate object.
export async function assembleReviewMap(input: Buffer, output: Buffer, engine: string, guide?: Buffer) {
  const check = guide ? await verifyIllustration(input, guide, output, engine)
    : await verifyArtwork(input, output, engine, undefined, true);
  const source = pngDims(input), art = pngDims(output);
  if (!source || !art || check.status !== 'redrawn') throw Error('A new illustration was not verified.');
  const exact = { width: source.w, height: source.h };
  const pageSize = { width: art.w, height: art.h };
  return {
    page: output, exact: input, ...pageSize, exactWidth: source.w, exactHeight: source.h,
    shapeChanged: pageShapeChanged(exact, pageSize),
    ...(check.guideSha256 ? { guideSha256: check.guideSha256 } : {}),
  };
}
export function galleryMetadata(
  q: Pick<Quote, 'siteId' | 'designRevision' | 'imagery' | 'imageDigest' | 'reference' |
    'style' | 'view' | 'engine' | 'model' | 'quality'> & { packId?: string },
  jobId: string,
  sheetKey: string,
  source: Buffer,
  output: Buffer,
  result: Awaited<ReturnType<typeof assembleReviewMap>>,
  prompt = '',
) {
  const facts = planFacts(prompt);
  const { siteId, designRevision, imagery, imageDigest, style, view, engine, model, quality, packId } = q;
  return {
    siteId,
    designRevision,
    imagery,
    imageDigest,
    ...(q.reference ? { reference: q.reference } : {}),
    style,
    view,
    engine,
    model,
    quality,
    ...(packId ? { packId } : { origin: 'studio' }),
    jobId,
    sheetKey,
    sourceSha256: hash(source),
    ...(result.guideSha256 ? { guideSha256: result.guideSha256 } : {}),
    outputSha256: hash(output),
    sha256: hash(result.page),
    size: result.page.length,
    resultKind: 'ai-page',
    exactWidth: result.exactWidth,
    exactHeight: result.exactHeight,
    shapeChanged: result.shapeChanged,
    width: result.width,
    height: result.height,
    mime: 'image/png',
    name: `map-${sheetKey}-${engine}-${jobId}.png`,
    status: 'verified',
    verification:
      'Visible redraw checked. The entire page including its legend is AI-generated. Check facts against the separate exact plan.',
    visualReview: 'required',
    // What the saved design holds. Nothing reads the painted page back, so a person counts against this.
    ...(facts.length ? { planFacts: facts } : {}),
    createdAt: Date.now(),
  };
}
