import { compareRenders, differenceMessage, type DifferenceReport } from '../../lib/render-difference';
import { openAiMapRequestedSize } from '../../lib/ai-render/model';
import { pngDims } from './image-dimensions';
import sharp from 'sharp';
import { createHash } from 'node:crypto';

// This is an artwork gate, not a feature/geometry or final-sheet certification. The
// Studio compositor still has to restore the authoritative overlays and check the result.
export type ArtworkStatus = 'redrawn' | 'unchanged' | 'filtered-only' | 'rejected';
export interface ArtworkEvidence {
  status: ArtworkStatus;
  reason: string | null;
  difference?: DifferenceReport;
  sourceSha256?: string;
  outputSha256?: string;
  maskSha256?: string;
}
const MAX_PIXELS = 16 * 1024 * 1024;
const CHECK_EDGE = 1024; // same bounded comparison edge as Studio

function dimensions(bytes: Buffer) {
  const d = pngDims(bytes);
  if (!d || d.w < 1 || d.h < 1 || d.w * d.h > MAX_PIXELS) throw Error('Unsupported map PNG dimensions.');
  return d;
}

/** Compare both images on the same bounded grid, not raw buffers with different strides.
 * Gemini can return a different resolution even for an identical drawing. A change in the
 * number of bytes, or encoding metadata, is not evidence that artwork changed. */
export async function verifyArtwork(source: Buffer, output: Buffer, engine: string, mask?: Buffer): Promise<ArtworkEvidence> {
  const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
  const provenance = { sourceSha256: digest(source), outputSha256: digest(output), ...(mask ? {maskSha256: digest(mask)} : {}) };
  try {
    const a = dimensions(source), b = dimensions(output);
    const aspectA = a.w / a.h, aspectB = b.w / b.h;
    const drift = Math.abs(aspectA - aspectB) / Math.max(aspectA, aspectB);
    const tolerance = Math.min(0.005, 1 / Math.min(a.w, a.h, b.w, b.h));
    // Same exact 16-pixel request-grid exception as Studio's OpenAI registration.
    if (drift > tolerance && !(engine === 'openai' && openAiMapRequestedSize(a.w, a.h) === `${b.w}x${b.h}`))
      throw Error('Provider image aspect does not match the submitted map.');
    if (mask) {
      const m = dimensions(mask);
      if (m.w !== a.w || m.h !== a.h) throw Error('Protection mask does not match the submitted map.');
    }
    const scale = Math.min(1, CHECK_EDGE / Math.max(a.w, a.h), b.w / a.w, b.h / a.h);
    const width = Math.max(1, Math.round(a.w * scale));
    const height = Math.max(1, Math.round(a.h * scale));
    const raster = async (bytes: Buffer, isMask = false) => {
      const image = sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: 'error' });
      const resized = image.resize(width, height, { fit: 'fill', kernel: isMask ? 'nearest' : 'lanczos3' });
      const rgba = isMask ? resized.ensureAlpha() : resized.flatten({ background: 'white' }).ensureAlpha();
      return new Uint8ClampedArray(await rgba.toColourspace('srgb').raw().toBuffer());
    };
    const before = await raster(source);
    const after = await raster(output);
    const protectMask = mask ? await raster(mask, true) : undefined;
    const difference = compareRenders(before, after, { protectMask });
    return {
      status: difference.verdict === 'content-erased' ? 'rejected' : difference.verdict,
      reason: differenceMessage(difference, 'hybrid'), difference, ...provenance,
    };
  } catch (error) {
    return { status: 'rejected', reason: error instanceof Error ? error.message.slice(0, 250) : 'Artwork comparison failed.', ...provenance };
  }
}
