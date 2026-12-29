import { makeMercatorUnprojector, type StudioFrame } from '../../../lib/studio-projection';
import { AttachmentPreview } from './attachment-preview';
import { longitudeOnFrame } from './geography';
import { label } from './map-text';
import { fail } from './policy';

// ESA's RGBNIR annual mosaic is an open, one-degree geographic grid.
// Request only TIFF blocks from that grid. No account, garden ID, exact pin,
// site text, map token or caller-supplied URL goes to the imagery provider.
const grid = 12000;
const credit = '© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium';
type Window = [number, number, number, number];
type Tile = { west: number; south: number; window: Window };
type Reader = (tile: Tile, signal: AbortSignal) => Promise<Uint16Array | null>;
const unavailable = () => ({
  status: 'unavailable', source: 'ESA WorldCover 2021', year: 2021,
  guidance: 'No usable landscape image returned here. Use an authorised aerial photo or verified site observations.',
});

async function readTile({ west, south, window }: Tile, signal: AbortSignal) {
  const row = (south < 0 ? 'S' : 'N') + String(Math.abs(south)).padStart(2, '0');
  const key = row + (west < 0 ? 'W' : 'E') + String(Math.abs(west)).padStart(3, '0');
  const url = 'https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021/' + row +
    '/ESA_WorldCover_10m_2021_v200_' + key + '_S2RGBNIR.tif';
  const { fromCustomClient, BaseClient, BaseResponse } = await import('geotiff');
  class Ranges extends BaseClient {
    async request(options: RequestInit = {}) {
      const range = new Headers(options.headers).get('range');
      if (!range || !/^bytes=\d+-\d+$/.test(range)) throw Error('A single byte range is required.');
      const r = await fetch(url, { signal, redirect: 'error', headers: { range } });
      if (r.status !== 206 || !(Number(r.headers.get('content-length')) > 0) ||
          Number(r.headers.get('content-length')) > 16 * 1024 * 1024) {
        await r.body?.cancel();
        throw Error('No bounded imagery response.');
      }
      return new class extends BaseResponse {
        get status() { return r.status; }
        getHeader(name: string) { return r.headers.get(name) ?? undefined; }
        getData() { return r.arrayBuffer(); }
      }();
    }
  }
  const file = await fromCustomClient(new Ranges(url), { allowFullFile: false, maxRanges: 0 }, signal);
  try {
    const image = await file.getImage();
    if (image.getWidth() !== grid || image.getHeight() !== grid || image.getSamplesPerPixel() !== 4 ||
      image.getGeoKeys()?.GeographicTypeGeoKey !== 4326 || image.getTileWidth() > 1024 || image.getTileHeight() > 1024 ||
      image.getBoundingBox().some((v, i) => Math.abs(v - [west, south, west + 1, south + 1][i]) > 1e-8))
      return null;
    const pixels = await image.readRasters({ window, samples: [0, 1, 2], interleave: true, signal });
    return pixels instanceof Uint16Array ? pixels : null;
  } finally { await file.close(); }
}

export async function landscape(frame: StudioFrame, revision: string, reader: Reader = readTile) {
  const { centerLng, centerLat, zoom, imgW, imgH } = frame;
  if (!Number.isFinite(centerLat) || !Number.isFinite(centerLng) || Math.abs(centerLat) > 85 ||
      Math.abs(centerLng) > 180) fail('Check this site location before requesting satellite context.', 409);
  const cos = Math.cos(centerLat * Math.PI / 180);
  const width = Math.min(640, Math.round(256 / cos));
  const height = Math.round(width * cos * 0.75);
  const left = Math.round(centerLng * grid - width / 2);
  const top = Math.round(centerLat * grid + height / 2);
  const data = Buffer.alloc(width * height * 3);
  const signal = AbortSignal.timeout(24000);
  let count = 0;
  // At a tile edge, retain missing pixels as grey rather than stretching one
  // side of the image across the missing ground. Wrap at the antimeridian.
  for (let x = 0; x < width;) {
    const col = Math.floor((left + x) / grid);
    const sx = left + x - col * grid;
    const w = Math.min(width - x, grid - sx);
    for (let y = 0; y < height;) {
      const row = Math.ceil((top - y) / grid);
      const sy = row * grid - (top - y);
      const h = Math.min(height - y, grid - sy);
      const tile: Tile = { west: longitudeOnFrame(col, -0.5), south: row - 1, window: [sx, sy, sx + w, sy + h] };
      const rgb = signal.aborted ? null : await reader(tile, signal).catch(() => null);
      if (rgb && rgb.length === w * h * 3) {
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
          const k = (j * w + i) * 3;
          if (!rgb[k] || !rgb[k + 1] || !rgb[k + 2]) continue;
          count++;
          const p = ((y + j) * width + x + i) * 3;
          for (let band = 0; band < 3; band++)
            data[p + band] = Math.max(1, Math.round(255 * Math.min(1, rgb[k + band] / 3500) ** 0.65));
        }
      }
      y += h;
    }
    x += w;
  }
  // North-up raster rows run south. A point on a horizontal tile edge
  // belongs to the row starting at that edge, matching floor on columns.
  const center = (Math.floor(top - centerLat * grid) * width + Math.floor(centerLng * grid - left)) * 3;
  if (!count || !data[center]) return unavailable();
  for (let i = 0; i < data.length; i += 3) if (!data[i]) data.fill(154, i, i + 3);
  const back = makeMercatorUnprojector(centerLng, centerLat, zoom, imgW, imgH);
  const project = (point: [number, number]) => {
    const [lon, lat] = back(point);
    return [(lon * grid - left) / width * 768, (top - lat * grid) / height * 576];
  };
  const [x0, y0] = project([0, 0]), [x1, y1] = project([1, 1]);
  const [cx, cy] = project([0.5, 0.5]);
  const fits = x0 >= 0 && y0 >= 0 && x1 <= 768 && y1 <= 576 && x1 - x0 >= 8 && y1 - y0 >= 8;
  const marker = fits ? `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}"/>`
    : `<circle cx="${cx}" cy="${cy}" r="8"/>`;
  const legend = fits ? 'Yellow box shows the Studio view' : 'Yellow ring marks the centre of the Studio view';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="700">
    <g fill="none"><g stroke="#183126" stroke-width="5">${marker}</g><g stroke="#ffe46e" stroke-width="2.5">${marker}</g></g>
    <rect width="768" height="124" y="576" fill="#faf8ef"/>
    ${label(18,607,'Satellite context  ·  2021 annual composite',23,'#193d32',true)}
    ${label(750,607,'North ↑',18,'#193d32',true,'end')}
    ${label(18,633,legend+'  ·  10 m data  ·  Grey = no data',16)}
    ${label(18,660,credit,11)}
    ${label(18,681,'Sentinel-2 median RGB  ·  Cropped and contrast adjusted  ·  CC BY 4.0  ·  Landscape use only',13)}
  </svg>`;
  const { default: sharp } = await import('sharp');
  const output = await sharp(data, { raw: { width, height, channels: 3 } })
    .resize(768, 576, { fit: 'fill', kernel: 'nearest' })
    .extend({ bottom: 124 }).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 91 }).toBuffer();
  return new AttachmentPreview({
    status: 'available', source: 'ESA WorldCover Sentinel-2 median RGB', year: 2021,
    attribution: credit, licence: 'https://creativecommons.org/licenses/by/4.0/',
    reference: 'https://esa-worldcover.org/en/data-access', nominalResolutionMetres: 10,
    revision, frame: { centerLng, centerLat, zoom, imgW, imgH, mPerPx: frame.mPerPx }, imageWindow: { width: 768, height: 576, north: top / grid, south: (top - height) / grid,
      west: longitudeOnFrame(left / grid, 0), east: longitudeOnFrame((left + width) / grid, 0) },
    coverageFraction: count / (width * height), marker: legend,
    guidance: 'Historical landscape only. Never infer present conditions, plot boundaries, contours, beds, dimensions or feature positions from these pixels.',
  }, output.toString('base64'));
}
