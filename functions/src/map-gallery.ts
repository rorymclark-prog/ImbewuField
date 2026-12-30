import sharp from 'sharp';
import { verifyArtwork } from './artwork-verification';
import { hash } from './connector/policy';
import type { Quote } from './map-batch';

const settings = { limitInputPixels: 16 * 1024 * 1024 };
// Keep the complete measured sheet visible. A model can invent a convincing
// symbol, crop a label or move a fence even after a genuine redraw.
export async function assembleReviewMap(input: Buffer, output: Buffer, engine: string, wholePage = false) {
  const check = await verifyArtwork(input, output, engine, undefined, wholePage);
  if (check.status !== 'redrawn') throw Error('A new illustration was not verified.');
  const { width: w, height: h } = await sharp(input, settings).metadata();
  if (!w || !h) throw Error('Missing source dimensions.');
  const art = await sharp(output, settings)
    .resize(w, h, { fit: 'contain', background: 'white' })
    .flatten({ background: 'white' })
    .png()
    .toBuffer();
  const retained = await verifyArtwork(input, art, engine);
  if (retained.status !== 'redrawn') throw Error('The finished illustration lost the visible change.');
  const band = Math.max(32, Math.ceil(w * 0.06));
  const size = Math.max(8, Math.floor(w / 32));
  const header = Buffer.from(
    `<svg width="${w * 2}" height="${band}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#123d32"/><g fill="white" font-size="${size}" font-family="sans-serif" font-weight="bold"><text x="${size}" y="${band * 0.68}">STUDIO · EXACT DESIGN</text><text x="${w + size}" y="${band * 0.68}">AI · ILLUSTRATION ONLY</text></g></svg>`,
  );
  const page = await sharp({ create: { width: w * 2, height: h + band, channels: 4, background: 'white' } })
    .composite([
      { input: header, left: 0, top: 0 },
      { input, left: 0, top: band },
      { input: art, left: w, top: band },
    ])
    .png()
    .toBuffer();
  // Check the encoded page, not just the intermediate buffer. Reject a blank
  // or misplaced panel and never certify that a redraw is geometrically true.
  const pixels = (bytes: Buffer, left: number) =>
    sharp(bytes, { limitInputPixels: 40 * 1024 * 1024 })
      .extract({ left, top: band, width: w, height: h })
      .removeAlpha()
      .raw()
      .toBuffer();
  const exact = await sharp(input, settings).flatten({ background: 'white' }).removeAlpha().raw().toBuffer();
  const right = await sharp(art, settings).removeAlpha().raw().toBuffer();
  if (!(await pixels(page, 0)).equals(exact) || !(await pixels(page, w)).equals(right))
    throw Error('Assembled panel verification failed.');
  return { page, width: w * 2, height: h + band, retained };
}
export function galleryMetadata(
  q: Quote,
  jobId: string,
  sheetKey: string,
  source: Buffer,
  output: Buffer,
  result: Awaited<ReturnType<typeof assembleReviewMap>>,
) {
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
    packId,
    jobId,
    sheetKey,
    sourceSha256: hash(source),
    outputSha256: hash(output),
    sha256: hash(result.page),
    size: result.page.length,
    width: result.width,
    height: result.height,
    mime: 'image/png',
    name: `map-${sheetKey}-${engine}-${jobId}.png`,
    status: 'verified',
    verification:
      'Visible redraw and both encoded panels checked. Only the exact Studio panel is authoritative.',
    visualReview: 'required',
    createdAt: Date.now(),
  };
}
