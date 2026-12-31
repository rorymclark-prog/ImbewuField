import type { StudioFrame } from './studio-projection';
import type { AffineRegistration } from './assistant-registration';

export interface OriginalPhoto {
  id: string;
  siteId: string;
  name: string;
  size: number;
  mime: string;
  sha256: string;
}

export type PhotoDraft = AffineRegistration & {
  id: string;
  assetId: string;
  siteId: string;
  sourceWidth: number;
  sourceHeight: number;
  sourceSha256: string;
  targetFrame: StudioFrame;
  status: string;
  purpose: string;
  note: string;
};

export type HistoricalPhoto = { draft: PhotoDraft; original: OriginalPhoto };

export type PhotoView = { id: string; visible: boolean; opacity: number; top: boolean; open: boolean };

// Keep only presentation choices. A restored ID still has to pass the signed-in
// site, frame, original and checksum checks before a pixel can be displayed.
export function photoViewKey(uid: string, siteId: string, requested: string) {
  return 'studio-photo-view:' + JSON.stringify([uid, siteId, requested]);
}

export function readPhotoView(raw: string | null, requested: string): PhotoView {
  const initial = { id: requested, visible: true, opacity: 100, top: true, open: Boolean(requested) };
  if (!raw) return initial;
  try {
    const value = JSON.parse(raw);
    if ((requested && value?.id !== requested) || typeof value?.id !== 'string' || value.id.length > 160 ||
        typeof value.visible !== 'boolean' || typeof value.top !== 'boolean' || typeof value.open !== 'boolean' ||
        !Number.isInteger(value.opacity) || value.opacity < 0 || value.opacity > 100) return initial;
    return { id: value.id, visible: value.visible, opacity: value.opacity, top: value.top, open: value.open };
  } catch { return initial; }
}

// A flight date is a label from the uploaded filename. Never substitute the
// upload time or silently roll an impossible date into the following month.
function flightDay(name: string) {
  const match = /(?:^|[^0-9])(\d{4}-\d{2}-\d{2})(?!\d)/.exec(name);
  if (!match) return null;
  const date = new Date(match[1] + 'T00:00:00Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().startsWith(match[1]) ? date : null;
}

export function compareFlightNames(a: string, b: string) {
  const x = flightDay(a), y = flightDay(b);
  return (x && y ? x.valueOf() - y.valueOf() : Number(!!y) - Number(!!x)) || a.localeCompare(b);
}

export function flightLabel(name: string) {
  const date = flightDay(name);
  if (!date) return name;
  return date.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
}

const frameKeys = ['centerLat', 'centerLng', 'zoom', 'imgW', 'imgH', 'mPerPx'] as const;
export function frameKey(frame: StudioFrame) {
  return frameKeys.map(key => frame[key]).join('/');
}

// The matrix belongs to one original and one saved projection. A similar-looking
// site or a new scale is not interchangeable, even if the image dimensions match.
export function studioPhotos(siteId: string, frame: StudioFrame, drafts: PhotoDraft[], originals: OriginalPhoto[]) {
  const valid: HistoricalPhoto[] = [];
  for (const draft of drafts) {
    if (!draft || draft.siteId !== siteId || draft.status !== 'needs-visual-review'
      || draft.purpose !== 'historical-site-evidence' || !draft.targetFrame
      || !frameKeys.every(k => Number.isFinite(frame[k]) && frame[k] === draft.targetFrame[k])
      || !Array.isArray(draft.controls) || draft.controls.length < 3
      || !/^[a-f0-9]{64}$/.test(draft.id) || !Array.isArray(draft.matrix)
      || draft.matrix.length !== 6 || !draft.matrix.every(Number.isFinite)
      || ![draft.sourceWidth, draft.sourceHeight].every(n => Number.isInteger(n) && n > 0 && n <= 30000)) continue;
    const [a,b,c,d] = draft.matrix;
    if (Math.abs(a*d-b*c) < 1e-12) continue;
    const original = originals.find(o => o.siteId === siteId && o.id === draft.assetId
      && /^[a-f0-9]{64}$/.test(o.sha256) && o.sha256 === draft.sourceSha256
      && ['image/jpeg', 'image/png', 'image/webp'].includes(o.mime));
    if (original) valid.push({ draft, original });
  }
  return valid.sort((a,b) => compareFlightNames(a.original.name, b.original.name));
}

export function originalService() {
  return process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR === '1'
    ? (process.env.NEXT_PUBLIC_ASSISTANT_EMULATOR_ORIGIN ?? 'http://127.0.0.1:5001/fieldproof-sa/europe-west1/imbewuConnector')
    : 'https://europe-west1-fieldproof-sa.cloudfunctions.net/imbewuConnector';
}

export async function originalChecksum(file: Blob) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))]
    .map(n => n.toString(16).padStart(2, '0')).join('');
}

// Use the same signed-in download and byte verification for the account and
// Studio viewers. The downloaded file is never a saved base or an export input.
export async function verifiedOriginal(asset: Pick<OriginalPhoto,'id'|'size'|'sha256'>, token: string, signal?: AbortSignal) {
  const base = originalService();
  const r = await fetch(`${base}/account-attachment?asset=${encodeURIComponent(asset.id)}`, {
    headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal,
  });
  if (!r.ok) throw Error('The original could not be opened. Try again after signing in.');
  return verifyOriginalBytes(asset, await r.blob());
}

// Synthetic visual review and authenticated downloads must pass the same byte check.
export async function verifyOriginalBytes(asset: Pick<OriginalPhoto,'size'|'sha256'>, blob: Blob) {
  const checksum = await originalChecksum(blob);
  if (checksum !== asset.sha256 || blob.size !== asset.size) throw Error('Original file verification failed.');
  return blob;
}

// A year in a saved map title cannot resolve competing alignments or flights.
export function uniqueAnnualFlight(rows: HistoricalPhoto[], year: string) {
  const matches = rows.filter(row => flightDay(row.original.name)?.getUTCFullYear().toString() === year);
  return matches.length === 1 ? matches[0].draft.id : '';
}

// Some rotated drone exports fill the unphotographed corner with solid grey.
// Require a straight diagonal between two edges, a flat interior and a different
// exterior. A roof, a shadow or just a dark photograph must not become a hole.
export function photoFootprint({ data, width, height }: ImageData): string | undefined {
  if (width < 64 || height < 64) return;
  const points: number[][] = [];
  for (const [x, y, dx, dy] of [[0, 0, 1, 1], [1, 0, -1, 1], [1, 1, -1, -1], [0, 1, 1, -1]]) {
    const index = (u: number, v: number) => 4 * ((y * (height - 1) + dy * v) * width + x * (width - 1) + dx * u);
    const start = index(0, 0);
    const grey = data[start];
    const blank = (u: number, v: number) => {
      const i = index(u, v);
      return data[i + 3] === 255 && Math.abs(data[i] - grey) <= 4
        && Math.abs(data[i + 1] - grey) <= 4 && Math.abs(data[i + 2] - grey) <= 4;
    };
    let w = 0, h = 0;
    if (grey <= 72 && blank(0, 0)) {
      while (w < width && blank(w, 0)) w++;
      while (h < height && blank(0, h)) h++;
    }
    let wedge = w >= 12 && h >= 12 && w < width - 6 && h < height - 6;
    let extent = 1;
    if (wedge) {
      for (let v = 0; v < h; v++) {
        const edge = Math.round(w * (1 - v / h));
        for (let u = 0; u < edge - 5; u++) {
          if (!blank(u, v)) { wedge = false; break; }
        }
        // A JPEG edge may start a few pixels early on the first scanline.
        // Measure the diagonal across all rows rather than amplifying that error.
        for (let u = Math.max(0, edge - 5); u < edge + 5; u++) {
          if (blank(u, v)) extent = Math.max(extent, (u + 1) / w + (v + 1) / h);
        }
        if (!wedge || blank(edge + 5, v)) { wedge = false; break; }
      }
    }
    if (!wedge) points.push([x, y]);
    else {
      // Allow for the compressed edge pixels. Coordinates are fractions of
      // the original image, before its existing registration transform.
      const alongX = [x + dx * Math.min(1, (w * extent + 1) / width), y];
      const alongY = [x, y + dy * Math.min(1, (h * extent + 1) / height)];
      points.push(...(dx === dy ? [alongY, alongX] : [alongX, alongY]));
    }
  }
  return points.length > 4 ? points.map(point => point.join(',')).join(' ') : undefined;
}
