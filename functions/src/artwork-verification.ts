import { compareRenders, differenceMessage, type DifferenceReport } from '../../lib/render-difference';
import { openAiMapRequestedSize } from '../../lib/ai-render/model';
import { pngDims } from './image-dimensions';
import { PNG } from 'pngjs';
import { createHash } from 'node:crypto';

// This is an artwork gate, not a feature/geometry or final-sheet certification. The
// Whole pages retain the native frame. Only legacy edits require pixel registration.
export type ArtworkStatus = 'redrawn' | 'unchanged' | 'filtered-only' | 'rejected';
export interface ArtworkEvidence {
  verifiedMapId?: string;
  reviewAvailable?: boolean;
  status: ArtworkStatus;
  reason: string | null;
  difference?: DifferenceReport;
  /** The exact drawing the owner compares against. */
  sourceSha256?: string;
  /** The clean reference the model actually received, when the sheet has one. */
  guideSha256?: string;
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

// Both the Functions bundle and the root CI suite already depend on pngjs. Keep
// this decoder/resampler independent of the Functions-only image libraries.
// Box resampling averages the same physical area of each frame. A resized copy
// must not look like new artwork just because thin lines have different edges.
function raster(bytes: Buffer, width: number, height: number, mask = false): Uint8ClampedArray {
  const size = dimensions(bytes);
  const png = PNG.sync.read(bytes);
  if (png.width !== size.w || png.height !== size.h) throw Error('PNG frame changed during decoding.');
  const result = new Uint8ClampedArray(width * height * 4);
  const scaleX = size.w / width, scaleY = size.h / height;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (mask) {
        const sx = Math.min(size.w - 1, Math.floor((x + 0.5) * scaleX));
        const sy = Math.min(size.h - 1, Math.floor((y + 0.5) * scaleY));
        const p = (sy * size.w + sx) * 4;
        result[i + 3] = png.data[p + 3];
        continue;
      }
      const left = x * scaleX, right = Math.min(size.w, (x + 1) * scaleX);
      const top = y * scaleY, bottom = Math.min(size.h, (y + 1) * scaleY);
      let r = 0, g = 0, b = 0, weight = 0;
      for (let sy = Math.floor(top); sy < Math.ceil(bottom); sy++) {
        const wy = Math.min(bottom, sy + 1) - Math.max(top, sy);
        for (let sx = Math.floor(left); sx < Math.ceil(right); sx++) {
          const w = wy * (Math.min(right, sx + 1) - Math.max(left, sx));
          const p = (sy * size.w + sx) * 4;
          const alpha = png.data[p + 3] / 255;
          r += w * (png.data[p] * alpha + 255 * (1 - alpha));
          g += w * (png.data[p + 1] * alpha + 255 * (1 - alpha));
          b += w * (png.data[p + 2] * alpha + 255 * (1 - alpha));
          weight += w;
        }
      }
      result[i] = r / weight;
      result[i + 1] = g / weight;
      result[i + 2] = b / weight;
      result[i + 3] = 255;
    }
  }
  return result;
}

/** Bounded, clearly labelled raw preview, not a finished or full-resolution map. */
export function rawArtworkPreview(bytes: Buffer): Buffer {
  const size = dimensions(bytes);
  // 512 x 512 RGB remains comfortably within the connector image response limit.
  const scale = Math.min(1, 512 / Math.max(size.w, size.h));
  const width = Math.max(1, Math.round(size.w * scale));
  const height = Math.max(1, Math.round(size.h * scale));
  const data = Buffer.from(raster(bytes, width, height));
  const png = new PNG({ width, height });
  png.data = data;
  return PNG.sync.write(png, {colorType: 2, inputColorType: 6});
}

/** Compare both images on the same bounded grid, not raw buffers with different strides.
 * Gemini can return a different resolution even for an identical drawing. A change in the
 * number of bytes, or encoding metadata, is not evidence that artwork changed. */
export async function verifyArtwork(source: Buffer, output: Buffer, engine: string, mask?: Buffer, wholePage = false): Promise<ArtworkEvidence> {
  const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
  const provenance = { sourceSha256: digest(source), outputSha256: digest(output), ...(mask ? {maskSha256: digest(mask)} : {}) };
  try {
    const a = dimensions(source), b = dimensions(output);
    const aspectA = a.w / a.h, aspectB = b.w / b.h;
    const drift = Math.abs(aspectA - aspectB) / Math.max(aspectA, aspectB);
    const tolerance = Math.min(0.005, 1 / Math.min(a.w, a.h, b.w, b.h));
    // Same exact 16-pixel request-grid exception as Studio's OpenAI registration.
    if (wholePage && mask) throw Error('A complete page cannot use a protection mask.');
    if (!wholePage && drift > tolerance && !(engine === 'openai' && openAiMapRequestedSize(a.w, a.h) === `${b.w}x${b.h}`))
      throw Error('Provider image aspect does not match the submitted map.');
    if (mask) {
      const m = dimensions(mask);
      if (m.w !== a.w || m.h !== a.h) throw Error('Protection mask does not match the submitted map.');
    }
    const scale = Math.min(1, CHECK_EDGE / Math.max(a.w, a.h), b.w / a.w, b.h / a.h);
    const width = Math.max(1, Math.round(a.w * scale));
    const height = Math.max(1, Math.round(a.h * scale));
    const before = raster(source, width, height);
    const after = raster(output, width, height);
    const protectMask = mask ? raster(mask, width, height, true) : undefined;
    const difference = compareRenders(before, after, { protectMask, ignorePaper: wholePage });
    return {
      status: difference.verdict === 'content-erased' ? 'rejected' : difference.verdict,
      reason: differenceMessage(difference, 'hybrid'), difference, ...provenance,
    };
  } catch (error) {
    return { status: 'rejected', reason: error instanceof Error ? error.message.slice(0, 250) : 'Artwork comparison failed.', ...provenance };
  }
}

// A page sent back nearly empty is not a sheet, however different it looks.
const INKED_FLOOR = 0.02;
// Only an aerial guide has enough picture on it for lost content to mean anything. The thin
// construction lines on a plain-paper guide are meant to disappear.
const AERIAL_FLOOR = 0.2;

function inked(bytes: Buffer) {
  const size = dimensions(bytes);
  const scale = Math.min(1, CHECK_EDGE / Math.max(size.w, size.h));
  const data = raster(bytes, Math.max(1, Math.round(size.w * scale)), Math.max(1, Math.round(size.h * scale)));
  let marks = 0;
  for (let i = 0; i < data.length; i += 4) if (Math.min(data[i], data[i + 1], data[i + 2]) < 205) marks++;
  return marks / (data.length / 4);
}

/** Judge a whole illustrated page against both references. It must be new work, not the technical
 * drawing traced back and not the construction guide returned. The exact sheet's white panels and
 * lettering are expected to go, so lost content is measured only against an aerial guide. */
export async function verifyIllustration(exact: Buffer, guide: Buffer, output: Buffer, engine: string): Promise<ArtworkEvidence> {
  const plan = await verifyArtwork(exact, output, engine, undefined, true);
  const proof = await verifyArtwork(guide, output, engine, undefined, true);
  const provenance = { sourceSha256: plan.sourceSha256, guideSha256: proof.sourceSha256, outputSha256: plan.outputSha256 };
  if (!plan.difference || !proof.difference) return { ...(plan.difference ? proof : plan), ...provenance };
  if (plan.sourceSha256 === proof.sourceSha256)
    return { ...plan, ...provenance, status: 'rejected', reason: 'The illustration guide is the exact sheet.' };
  if (plan.status === 'unchanged' || plan.status === 'filtered-only')
    return { ...plan, ...provenance, reason: 'The AI page is a near copy of the technical map, so it was not kept. Your exact map is unchanged.' };
  if (proof.status === 'unchanged' || proof.status === 'filtered-only')
    return { ...proof, ...provenance, reason: 'The AI page is a near copy of its construction guide, so it was not kept. Your exact map is unchanged.' };
  if (inked(output) < INKED_FLOOR)
    return { ...plan, ...provenance, status: 'rejected', reason: 'The AI page came back almost empty, so it was not kept. Your exact map is unchanged.' };
  if (proof.difference.verdict === 'content-erased' && inked(guide) >= AERIAL_FLOOR)
    return { ...proof, ...provenance };
  return { ...plan, ...provenance, status: 'redrawn', reason: null };
}

// A model can move a label or a whole legend, leaving its former position white.
// Keep the rejected PNG for the owner to inspect, never as a finished sheet.
export function reviewablePage(kind: unknown, batch: boolean, proof: ArtworkEvidence) {
  return !batch && kind === 'ai-page' && proof.status === 'rejected'
    && proof.difference?.verdict === 'content-erased'
    && /^[a-f0-9]{64}$/.test(proof.outputSha256 ?? '')
    && /^[a-f0-9]{64}$/.test(proof.sourceSha256 ?? '');
}
