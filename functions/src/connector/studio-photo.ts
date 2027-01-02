import { clampBaseNudge, clampBaseRotation, clampBaseScale, resolveBaseAlign } from '../../../lib/base-photo-align';
import type { StudioFrame } from '../../../lib/studio-projection';
import { fail, hash } from './policy';
import type { ConnectorStorage } from './storage';

export type StudioBase = { url: string; mPerPx: number; dx?: number; dy?: number; rotationDeg?: number; scale?: number };
type Matrix = [number, number, number, number, number, number];

/** Where Studio paints the grower's photo, from frame pixels to frame pixels. Same order as
 * bakeBaseAlignment in lib/design-canvas.ts: move, turn and resize about the frame centre. */
export function studioPhotoMatrix(base: StudioBase, frame: Pick<StudioFrame, 'imgW' | 'imgH'>): Matrix {
  const { tx, ty, rad, cx, cy, scale } = resolveBaseAlign({
    dx: clampBaseNudge(base.dx), dy: clampBaseNudge(base.dy),
    rotationDeg: clampBaseRotation(base.rotationDeg), scale: clampBaseScale(base.scale),
  }, frame.imgW, frame.imgH);
  const cos = scale * Math.cos(rad), sin = scale * Math.sin(rad);
  return [cos, sin, -sin, cos, cx + tx - cos * cx + sin * cy, cy + ty - sin * cx - cos * cy];
}
/** SVG order: the result of `inner` followed by `outer`. */
export function compose(outer: Matrix, inner: Matrix): Matrix {
  const [a, b, c, d, e, f] = outer, [g, h, i, j, k, l] = inner;
  return [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
}

/** The saved address is customer data. Never fetch it. Take only the object name, and only when
 * it sits in this account's own Studio photo folder of our own bucket. */
export function studioPhotoPath(url: unknown, uid: string, bucket: string): string | null {
  if (typeof url !== 'string' || url.length > 2000) return null;
  try {
    const match = /^\/v0\/b\/([^/]+)\/o\/([^/]+)$/.exec(new URL(url).pathname);
    if (!match || decodeURIComponent(match[1]) !== bucket) return null;
    const path = decodeURIComponent(match[2]);
    const folder = `photos/design-base/${uid}/`;
    return path.startsWith(folder) && /^[A-Za-z0-9._-]{1,300}$/.test(path.slice(folder.length)) ? path : null;
  } catch {
    return null;
  }
}

/** A photo uploaded straight into Studio, resized for a private map. */
export async function studioPhoto(store: ConnectorStorage, uid: string, base: StudioBase, frame: StudioFrame) {
  const bucket = store.bucket();
  const path = studioPhotoPath(base.url, uid, bucket.name);
  if (!path) fail('This background photo is not in the owner’s Studio storage. Add it again in Design Studio.', 409);
  let bytes: Buffer;
  try { [bytes] = await bucket.file(path).download(); }
  catch { return fail('The background photo could not be read. Open the design in Studio to check it.', 409); }
  // storage.rules caps these uploads at 8 MB. Limit decoded pixels as well.
  if (!bytes.length || bytes.length > 8 * 1024 * 1024) fail('The background photo is too large to show here.', 413);
  const { default: sharp } = await import('sharp');
  try {
    const source = sharp(bytes, { failOn: 'error', sequentialRead: true, limitInputPixels: 50_000_000 });
    const info = await source.metadata();
    if (!['jpeg', 'png', 'webp'].includes(info.format ?? '') || (info.pages ?? 1) !== 1) throw Error();
    const { data, info: size } = await source.autoOrient()
      .resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: 'white' }).jpeg({ quality: 80 }).toBuffer({ resolveWithObject: true });
    // The importer saves a photo already framed to the drawing, so it fills the frame exactly.
    return { data: data.toString('base64'), w: size.width, h: size.height, sha256: hash(bytes),
      matrix: compose(studioPhotoMatrix(base, frame), [frame.imgW / size.width, 0, 0, frame.imgH / size.height, 0, 0]) };
  } catch {
    return fail('The background photo could not be read. Open the design in Studio to check it.', 422);
  }
}
