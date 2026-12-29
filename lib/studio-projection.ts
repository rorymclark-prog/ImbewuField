// Both Studio and the MCP worker must project a field corner to the same pixel.
// This module deliberately has no browser, image or storage dependencies.
type Position = number[];
interface MapBounds { minX: number; minY: number; maxX: number; maxY: number }

export interface StudioFrame {
  centerLng: number;
  centerLat: number;
  zoom: number;
  imgW: number;
  imgH: number; // logical px of the satellite image (e.g. 960x640)
  mPerPx: number; // metres per logical pixel at this zoom+lat
}

// Exported so a custom-photo base (components/design/BasePhotoImport.tsx) can bake/calibrate at
// the exact same logical canvas size every satellite-fitted frame already uses — the two base
// image sources must never disagree about the CanvasFrame's imgW/imgH.
export const DEFAULT_IMG_W = 960;
export const DEFAULT_IMG_H = 640;

const METRES_PER_DEGREE_LAT = 111.32;

// ── Web-Mercator helpers (adapted from components/GeometryDesignStudio.tsx) ──────
// Same maths as the Mapbox Static Images API tile grid — do NOT swap in the
// hardcoded 156543/2^z formula, tile size assumptions differ.

const TILE = 512;

export function lngLatToWorld(lng: number, lat: number, zoom: number): [number, number] {
  const worldSize = TILE * Math.pow(2, zoom);
  const x = ((lng + 180) / 360) * worldSize;
  const sinLat = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * worldSize;
  return [x, y];
}

// Fractional zoom so the bbox fits inside (imgW x imgH) logical px, with breathing room.
export function fitZoom(
  bounds: MapBounds,
  imgW: number,
  imgH: number,
  padFrac = 0.76,
): { zoom: number; centerLng: number; centerLat: number } {
  const centerLng = (bounds.minX + bounds.maxX) / 2;
  const centerLat = (bounds.minY + bounds.maxY) / 2;
  const [x1, y1] = lngLatToWorld(bounds.minX, bounds.maxY, 0); // top-left
  const [x2, y2] = lngLatToWorld(bounds.maxX, bounds.minY, 0); // bottom-right
  const spanX = Math.max(Math.abs(x2 - x1), 1e-9);
  const spanY = Math.max(Math.abs(y2 - y1), 1e-9);
  const zoomX = Math.log2((imgW * padFrac) / spanX);
  const zoomY = Math.log2((imgH * padFrac) / spanY);
  let zoom = Math.min(zoomX, zoomY);
  // THE CEILING IS THE API'S, NOT A GUESS. It used to be 19.5, which is nearly a full zoom level
  // below what Mapbox actually serves — so any site small enough to need more simply did not get
  // it, and the design sat in a corner of a frame far wider than it asked for. Measured on the
  // Ubhejane crèche: `padFrac` asks for the design to fill 76% of the frame, and it filled 41.8%,
  // because fitZoom wanted ~20.4 and was handed 19.5. That is what Rory saw: "its half the size
  // it should be too small!" — not a scale error (mPerPx matches the Web Mercator ground
  // resolution at this latitude to 1 part in 100,000), a framing one.
  //
  // 22 is verified, not assumed: the Static Images API returns 200 at 22 and 422 at 22.5.
  // Sites small enough to reach the top of that range get upsampled, softer imagery — a coverage
  // limit of the satellite source, not of this projection, and a plainly better trade than a plan
  // whose subject occupies two fifths of the page. Geometry is unaffected either way: the frame is
  // stored with the design and migrateStateToFrame re-projects saved points through lng/lat, so a
  // recomputed frame moves nothing on the ground.
  zoom = Math.max(1, Math.min(zoom, 22));
  return { zoom, centerLng, centerLat };
}

// Projector that lines up exactly with the static tile (center-relative Mercator).
export function makeMercatorProjector(
  centerLng: number,
  centerLat: number,
  zoom: number,
  imgW: number,
  imgH: number,
  originX: number,
  originY: number,
) {
  const [cx, cy] = lngLatToWorld(centerLng, centerLat, zoom);
  return (coord: Position): readonly [number, number] => {
    const [wx, wy] = lngLatToWorld(coord[0], coord[1], zoom);
    const x = originX + imgW / 2 + (wx - cx);
    const y = originY + imgH / 2 + (wy - cy);
    return [
      Number.isFinite(x) ? x : originX + imgW / 2,
      Number.isFinite(y) ? y : originY + imgH / 2,
    ];
  };
}

// Inverse of makeMercatorProjector/lngLatToWorld: normalised [0..1] canvas coords → [lng,lat].
// Must stay the exact algebraic inverse of lngLatToWorld — verify any edit round-trips.
export function makeMercatorUnprojector(
  centerLng: number,
  centerLat: number,
  zoom: number,
  imgW: number,
  imgH: number,
) {
  const worldSize = TILE * Math.pow(2, zoom);
  const [cx, cy] = lngLatToWorld(centerLng, centerLat, zoom);
  return (norm: [number, number]): [number, number] => {
    const x = norm[0] * imgW;
    const y = norm[1] * imgH;
    const wx = cx + (x - imgW / 2);
    const wy = cy + (y - imgH / 2);
    const lng = (wx / worldSize) * 360 - 180;
    const n = Math.PI - 2 * Math.PI * (wy / worldSize);
    const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
    return [lng, lat];
  };
}

// Rebuilds the [lng,lat] → normalised [0..1] projector for an ALREADY-COMPUTED frame, using the
// same maths computeCanvasFrame uses for its own project() (they share this function, so the two
// can never drift). Exists for callers that hold a frame but not the layers it was fitted from —
// e.g. the Design Studio re-normalising a cloud copy into the frame it is currently rendering.
export function projectorForFrame(
  frame: StudioFrame,
): (lngLat: Position) => [number, number] {
  const projector = makeMercatorProjector(
    frame.centerLng,
    frame.centerLat,
    frame.zoom,
    frame.imgW,
    frame.imgH,
    0,
    0,
  );
  return (lngLat: Position): [number, number] => {
    const [px, py] = projector(lngLat);
    return [px / frame.imgW, py / frame.imgH];
  };
}

export function studioFrame(rawBounds: MapBounds | null, lat: number, lon?: number,
  imgW = DEFAULT_IMG_W, imgH = DEFAULT_IMG_H): StudioFrame {
  // Fallback: a 120 m box around the site's centre — the REAL lat/lon, so an un-traced
  // saved place still gets its own satellite (lng 0 here once meant "Atlantic Ocean").
  const bounds = rawBounds
    ?? (() => {
        const centerLat = Number.isFinite(lat) ? lat : 0;
        const centerLng = Number.isFinite(lon as number) ? (lon as number) : 0;
        // 120 m box → 60 m half-span. NB: METRES_PER_DEGREE_LAT (111.32) is metres per
        // 0.001° (milli-degree) — one full degree of latitude is 111,320 m. Using it as
        // per-degree here once produced a ±30 km box (a whole-suburb satellite view).
        const halfDegLat = 60 / (METRES_PER_DEGREE_LAT * 1000);
        const cosLat = Math.max(Math.cos((centerLat * Math.PI) / 180), 0.01);
        const halfDegLng = halfDegLat / cosLat;
        return {
          minX: centerLng - halfDegLng,
          maxX: centerLng + halfDegLng,
          minY: centerLat - halfDegLat,
          maxY: centerLat + halfDegLat,
        };
      })();

  const fit = fitZoom(bounds, imgW, imgH);
  const projector = makeMercatorProjector(fit.centerLng, fit.centerLat, fit.zoom, imgW, imgH, 0, 0);

  // Empirical metres-per-logical-pixel: project the centre and a point 0.001° north of it.
  const [, pyA] = projector([fit.centerLng, fit.centerLat]);
  const [, pyB] = projector([fit.centerLng, fit.centerLat + 0.001]);
  const pxDelta = Math.abs(pyA - pyB) || 1e-9;
  const mPerPx = METRES_PER_DEGREE_LAT / pxDelta;

  const frame: StudioFrame = {
    centerLng: fit.centerLng,
    centerLat: fit.centerLat,
    zoom: fit.zoom,
    imgW,
    imgH,
    mPerPx,
  };

  return frame;
}
