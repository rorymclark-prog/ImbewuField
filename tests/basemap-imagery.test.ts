import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ARCGIS_API_KEY,
  retryComparisonTile,
  ESRI_MAX_NATIVE_ZOOM,
  esriTileUrl,
  fetchEsriBasemapDataUrl,
  lngLatToWorldPx,
  planEsriTiles,
  tileCount,
  tileDestRect,
} from '../lib/basemap-imagery.ts';

// The failure this file exists to prevent is not a crash. If the stitched photo covers even
// slightly different ground than the Mapbox still it replaces, every overlay the projector places
// — beds, zones, swales, the boundary fence — slides off the farm, and the sheet still looks
// completely plausible. Nobody would catch that by eye. So the ground extent is asserted directly.

const LON = 31.963044;
const LAT = -27.726231;
const ZOOM = 19.5;
const IMG_W = 920;
const IMG_H = 600;

/** Invert lngLatToWorldPx so a plan's crop window can be checked in degrees. */
function worldPxToLngLat(x: number, y: number, zoom: number): [number, number] {
  const scale = 256 * Math.pow(2, zoom);
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - 2 * Math.PI * (y / scale);
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return [lng, lat];
}

test('the stitched frame covers exactly the ground the Mapbox still covered', () => {
  const plan = planEsriTiles(LON, LAT, ZOOM, IMG_W, IMG_H);

  // THIS TEST USED TO ENCODE THE BUG IT WAS WRITTEN TO PREVENT. It modelled the Mapbox still as
  // imgW world pixels at the frame zoom in a 256-px world — but the frame zoom is Mapbox GL's
  // 512-px-tile convention, so the still actually covers imgW pixels at 256-convention zoom+1,
  // i.e. HALF that ground. Plan and expectation shared the same mistake, so the extents matched
  // and the suite stayed green while the shipped photo came back at half scale.
  //
  // The +1 is the conversion, stated once here and once in planEsriTiles.
  const [cx, cy] = lngLatToWorldPx(LON, LAT, ZOOM + 1);
  const [wantW, wantN] = worldPxToLngLat(cx - IMG_W / 2, cy - IMG_H / 2, ZOOM + 1);
  const [wantE, wantS] = worldPxToLngLat(cx + IMG_W / 2, cy + IMG_H / 2, ZOOM + 1);

  // What the plan will actually crop, expressed at its own tile zoom.
  const [gotW, gotN] = worldPxToLngLat(plan.x0, plan.y0, plan.tileZoom);
  const [gotE, gotS] = worldPxToLngLat(plan.x1, plan.y1, plan.tileZoom);

  // Sub-millidegree agreement — ~10 cm on the ground, far inside one output pixel.
  const near = (a: number, b: number, what: string) =>
    assert.ok(Math.abs(a - b) < 1e-7, `${what}: ${a} vs ${b}`);
  near(gotW, wantW, 'west edge');
  near(gotE, wantE, 'east edge');
  near(gotN, wantN, 'north edge');
  near(gotS, wantS, 'south edge');
});

test('tiles are never sampled above the zoom Esri actually holds imagery for', () => {
  // Above z18 the service returns a fixed placeholder tile, so asking deeper trades a real photo
  // for a blank one. The design frame clamps at 22 (the Static Images API's own ceiling), so the
  // deepest values here are the live case, not a hypothetical.
  for (const z of [17, 18, 19, 19.5, 21, 22]) {
    const plan = planEsriTiles(LON, LAT, z, IMG_W, IMG_H);
    assert.ok(plan.tileZoom <= ESRI_MAX_NATIVE_ZOOM, `zoom ${z} sampled at ${plan.tileZoom}`);
  }
  // Below the ceiling it still tracks the request rather than pinning to the ceiling — at the
  // Esri level that matches the frame's own ground scale, which is one above the frame zoom
  // (512-px frame tiles vs Esri's 256-px ones).
  assert.equal(planEsriTiles(LON, LAT, 15, IMG_W, IMG_H).tileZoom, 16);
});

test('the output raster is the @2x size the caller already expects', () => {
  const plan = planEsriTiles(LON, LAT, ZOOM, IMG_W, IMG_H);
  assert.equal(plan.outW, IMG_W * 2);
  assert.equal(plan.outH, IMG_H * 2);

  // And the scale maps the crop window onto exactly that raster.
  assert.ok(Math.abs((plan.x1 - plan.x0) * plan.scale - plan.outW) < 1e-6);
});

test('the tile range covers the crop window with no gap at either edge', () => {
  const plan = planEsriTiles(LON, LAT, ZOOM, IMG_W, IMG_H);
  assert.ok(plan.tx0 * 256 <= plan.x0, 'left tile starts at or before the crop');
  assert.ok((plan.tx1 + 1) * 256 >= plan.x1, 'right tile ends at or after the crop');
  assert.ok(plan.ty0 * 256 <= plan.y0, 'top tile starts at or before the crop');
  assert.ok((plan.ty1 + 1) * 256 >= plan.y1, 'bottom tile ends at or after the crop');
  // A 172 m frame at z18 is a handful of tiles — a plan demanding hundreds means the maths broke.
  assert.ok(tileCount(plan) >= 1 && tileCount(plan) <= 12, `tile count ${tileCount(plan)}`);
});

test('a degenerate frame yields a finite plan instead of a divide-by-zero', () => {
  const plan = planEsriTiles(LON, LAT, ZOOM, 0, 0);
  assert.ok(Number.isFinite(plan.scale));
  assert.ok(Number.isFinite(plan.x0) && Number.isFinite(plan.y1));
});

test('tile URLs are row/column ordered the way the ArcGIS service expects, with the token appended', () => {
  // ArcGIS serves /tile/{z}/{row}/{col} — y BEFORE x. Swapping them returns a real image of
  // somewhere else entirely, which is exactly the kind of wrong that renders fine.
  const url = esriTileUrl(18, 154346, 152099, 'test-token');
  assert.equal(url.includes('/18/152099/154346?'), true, `path order wrong: ${url}`);
  assert.equal(url.endsWith('token=test-token'), true, `token not appended: ${url}`);
});

test('fetchEsriBasemapDataUrl refuses to request tiles when no ArcGIS key is configured', async () => {
  // Unauthenticated Esri World Imagery is licensed for personal/noncommercial use only (see the
  // ARCGIS_API_KEY comment in lib/basemap-imagery.ts) — ImbewuField invoices farmers, so firing a
  // tile request with no token would be a licence breach. The check must happen before any network
  // or canvas call, which is exactly what makes it testable here with no DOM available.
  assert.equal(ARCGIS_API_KEY, '', 'this test assumes no key is configured in the test environment');
  await assert.rejects(() => fetchEsriBasemapDataUrl(LON, LAT, ZOOM, IMG_W, IMG_H));
});

// THE SEAM. Drawing each tile at its raw fractional rect ruled a dark grid across the photo on all
// eight sheets — canvas antialiases a fractional edge against the empty canvas, and the JPEG flatten
// turns that soft edge black. Measured on sheet 02 before the fix: a full-width dark line at y≈322
// and a full-height one at x≈1540. These assertions are the arithmetic that cannot produce one.
test('adjacent tiles share an exact integer edge, so no seam can be antialiased or left blank', () => {
  const plan = planEsriTiles(LON, LAT, ZOOM, IMG_W, IMG_H);
  assert.ok(plan.tx1 > plan.tx0 && plan.ty1 > plan.ty0, 'need at least a 2x2 grid to have a seam');

  for (let ty = plan.ty0; ty <= plan.ty1; ty++) {
    for (let tx = plan.tx0; tx <= plan.tx1; tx++) {
      const r = tileDestRect(plan, tx, ty);
      for (const [name, v] of Object.entries(r)) {
        assert.equal(Number.isInteger(v), true, `tile ${tx},${ty} ${name} is fractional: ${v}`);
      }
      assert.ok(r.dw > 0 && r.dh > 0, `tile ${tx},${ty} is degenerate`);

      if (tx < plan.tx1) {
        const right = tileDestRect(plan, tx + 1, ty);
        assert.equal(r.dx + r.dw, right.dx, `horizontal seam between ${tx} and ${tx + 1}`);
      }
      if (ty < plan.ty1) {
        const below = tileDestRect(plan, tx, ty + 1);
        assert.equal(r.dy + r.dh, below.dy, `vertical seam between ${ty} and ${ty + 1}`);
      }
    }
  }
});

test('the snapped tile grid still covers the whole output raster, to within a pixel', () => {
  // Rounding edges must not shrink the mosaic away from the frame it is standing in for: a short
  // grid would expose the grey backfill as a border, which is the seam again wearing a hat.
  const plan = planEsriTiles(LON, LAT, ZOOM, IMG_W, IMG_H);
  const first = tileDestRect(plan, plan.tx0, plan.ty0);
  const last = tileDestRect(plan, plan.tx1, plan.ty1);
  assert.ok(first.dx <= 0 && first.dy <= 0, 'grid starts inside the raster, leaving a bare edge');
  assert.ok(last.dx + last.dw >= plan.outW, 'grid ends before the raster does');
  assert.ok(last.dy + last.dh >= plan.outH, 'grid ends above the bottom of the raster');
});

test('a far-south and a far-north site both plan without wrapping', () => {
  for (const [lng, lat] of [[31.96, -34.8], [28.0, -22.1], [18.42, -33.92]] as const) {
    const plan = planEsriTiles(lng, lat, ZOOM, IMG_W, IMG_H);
    assert.ok(plan.tx1 >= plan.tx0 && plan.ty1 >= plan.ty0, `${lng},${lat} produced an empty range`);
    assert.ok(Number.isFinite(plan.scale) && plan.scale > 0);
  }
});

test('the stitched photo covers the ground the DESIGN FRAME asked for, not twice it', () => {
  // THE BUG THIS PINS. The frame's zoom is Mapbox GL's 512-pixel-tile convention (design-canvas
  // TILE=512) — the same convention frame.mPerPx and every traced point live in. This planner
  // works in Esri's 256-pixel tiles, where the same zoom NUMBER means half the world. Using the
  // frame zoom raw therefore laid the frame over exactly twice the ground, and the returned photo
  // came back at half scale under a farm drawn at full scale. Rory saw it immediately: "when you
  // changed to esri everything shrank by a facto of half".
  //
  // Asserted as GROUND METRES, not as a zoom number, because that is the thing that was wrong and
  // a convention slip anywhere in the chain still fails this.
  const plan = planEsriTiles(LON, LAT, ZOOM, IMG_W, IMG_H);
  // What the design frame means by this zoom: 512-px tiles → m/px = 156543.03392·cos(lat)/2^(z+1).
  const frameMPerPx = (156543.03392 * Math.cos((LAT * Math.PI) / 180)) / Math.pow(2, ZOOM + 1);
  const expectedGroundW = IMG_W * frameMPerPx;

  // The plan's crop window, converted back to ground metres at its own tile zoom (256-px tiles).
  const tileMPerPx = (156543.03392 * Math.cos((LAT * Math.PI) / 180)) / Math.pow(2, plan.tileZoom);
  const actualGroundW = (plan.x1 - plan.x0) * tileMPerPx;

  const ratio = actualGroundW / expectedGroundW;
  assert.ok(
    Math.abs(ratio - 1) < 0.01,
    `stitched photo must cover the frame's own ground extent; covered ${ratio.toFixed(3)}× of it`,
  );
});

test('a deep frame zoom still samples tiles Esri actually holds', () => {
  // The conversion above raises the effective level by one, so the native ceiling has to be
  // respected in the converted convention or a deep frame silently asks for placeholder tiles.
  for (const z of [17, 18, 19, 19.5, 20.3, 21, 22]) {
    const plan = planEsriTiles(LON, LAT, z, IMG_W, IMG_H);
    assert.ok(plan.tileZoom <= ESRI_MAX_NATIVE_ZOOM, `frame zoom ${z} sampled at ${plan.tileZoom}`);
    assert.ok(plan.outW > 0 && plan.outH > 0 && Number.isFinite(plan.scale) && plan.scale > 0);
  }
});

test('Studio falls back once when every Esri tile fails and a Mapbox URL is configured', async (t) => {
  const priorKey = process.env.NEXT_PUBLIC_ARCGIS_API_KEY;
  const moduleUrl = new URL('../lib/basemap-imagery.ts', import.meta.url);
  moduleUrl.searchParams.set('fixture', 'licensed-tiles');
  process.env.NEXT_PUBLIC_ARCGIS_API_KEY = 'fixture-esri-key';
  const { ESRI_ATTRIBUTION, fetchBasemapForFrame, fetchStudioBasemap } = await import(moduleUrl.href)
    .finally(() => {
      if (priorKey === undefined) delete process.env.NEXT_PUBLIC_ARCGIS_API_KEY;
      else process.env.NEXT_PUBLIC_ARCGIS_API_KEY = priorKey;
    }) as typeof import('../lib/basemap-imagery.ts');

  const frame = { centerLng: LON, centerLat: LAT, zoom: 15, imgW: IMG_W, imgH: IMG_H };
  const expectedTiles = tileCount(planEsriTiles(LON, LAT, frame.zoom, IMG_W, IMG_H));
  assert.ok(expectedTiles > 1, 'this frame needs multiple tiles to test incomplete imagery');
  let loadCount = 0;
  let successCount = 0;
  const drawImage = t.mock.fn();
  const toDataURL = t.mock.fn(() => 'data:image/jpeg;base64,esri');
  const fetchMapbox = t.mock.fn(async (_url: string) => 'data:image/jpeg;base64,mapbox');
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalImage = Object.getOwnPropertyDescriptor(globalThis, 'Image');
  function restoreGlobal(name: 'document' | 'Image', descriptor?: PropertyDescriptor) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
  t.after(() => {
    restoreGlobal('document', originalDocument);
    restoreGlobal('Image', originalImage);
  });
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => ({ getContext: () => ({ fillRect() {}, drawImage }), toDataURL }) },
  });
  Object.defineProperty(globalThis, 'Image', {
    configurable: true,
    value: class {
      onload?: () => void;
      onerror?: () => void;

      set src(_url: string) {
        const succeeds = ++loadCount <= successCount;
        queueMicrotask(() => { if (succeeds) this.onload?.(); else this.onerror?.(); });
      }
    },
  });

  const mapboxUrl = 'https://example.test/configured-mapbox-frame';
  assert.deepEqual(await fetchStudioBasemap(frame, mapboxUrl, fetchMapbox), {
    dataUrl: 'data:image/jpeg;base64,mapbox',
    attribution: '© Mapbox © OpenStreetMap',
  });
  assert.equal(loadCount, expectedTiles);
  assert.deepEqual(fetchMapbox.mock.calls.map(({ arguments: args }) => args), [[mapboxUrl]]);
  assert.equal(toDataURL.mock.callCount(), 0, 'a mosaic of only grey gap fill must not be encoded');

  await assert.rejects(() => fetchStudioBasemap(frame, '', fetchMapbox), /No satellite tiles loaded/);
  assert.equal(fetchMapbox.mock.callCount(), 1, 'an unavailable fallback must not be requested');

  loadCount = 0;
  successCount = 1;
  assert.deepEqual(await fetchStudioBasemap(frame, '', fetchMapbox), {
    dataUrl: 'data:image/jpeg;base64,esri',
    attribution: ESRI_ATTRIBUTION,
  });
  assert.equal(loadCount, expectedTiles);
  assert.equal(drawImage.mock.callCount(), 1);
  assert.equal(fetchMapbox.mock.callCount(), 1, 'a licensed Esri-only setup needs no Mapbox URL');

  loadCount = 0;
  await assert.rejects(() => fetchBasemapForFrame(frame, mapboxUrl, fetchMapbox, true), /Satellite tile unavailable/);
  assert.equal(loadCount, expectedTiles);
  assert.equal(toDataURL.mock.callCount(), 1, 'strict consumers must reject incomplete imagery before encoding');
  assert.equal(fetchMapbox.mock.callCount(), 1, 'strict consumers keep their existing provider policy');

  // Rivier must identify a rejected key without replaying every failed tile.
  // A later explicit comparison should bypass the cached denial and decode
  // the fresh tiles, exactly once per missing patch.
  const fetch = t.mock.method(globalThis, 'fetch', async (_: unknown, init?: RequestInit) => {
    assert.equal(init?.cache, 'default');
    return Response.json({ error: { code: '498', message: 'private-provider-diagnostic' } });
  });
  await assert.rejects(() => fetchBasemapForFrame(frame, mapboxUrl, fetchMapbox, 'preview'),
    (e: Error) => e.message.includes('denied') && !e.message.includes('private-provider-diagnostic'));
  assert.equal(fetch.mock.callCount(), expectedTiles);
  assert.equal(toDataURL.mock.callCount(), 1, 'unavailable tiles must leave the working frame intact');
  fetch.mock.mockImplementation(async (_?: unknown, init?: RequestInit) => {
    assert.equal(init?.cache, 'reload');
    return new Response('fresh', { headers: { 'Content-Type': 'image/jpeg' } });
  });
  const decoded: string[] = [];
  Object.defineProperty(globalThis, 'Image', {
    configurable: true,
    value: class {
      onload?: () => void;
      onerror?: () => void;
      set src(url: string) {
        if (url.startsWith('blob:')) { decoded.push(url); this.onload?.(); }
        else this.onerror?.();
      }
    },
  });
  assert.equal(await fetchBasemapForFrame(frame, mapboxUrl, fetchMapbox, 'comparison'), 'data:image/jpeg;base64,esri');
  assert.equal(fetch.mock.callCount(), 2 * expectedTiles);
  assert.equal(decoded.length, expectedTiles);
  assert.equal(fetchMapbox.mock.callCount(), 1, 'a successful retry must not fetch Mapbox');
});

test('copied line endings do not enable a blank Esri provider or corrupt a signed tile request', async () => {
  const prior = process.env.NEXT_PUBLIC_ARCGIS_API_KEY;
  try {
    for (const [index, raw] of ['  \r\n', 'fixture\n', 'fixture\\r\\n'].entries()) {
      process.env.NEXT_PUBLIC_ARCGIS_API_KEY = raw;
      const url = new URL('../lib/basemap-imagery.ts', import.meta.url);
      url.searchParams.set('line-ending', String(index));
      const imagery = await import(url.href) as typeof import('../lib/basemap-imagery.ts');
      assert.equal(imagery.satelliteProvider(), index === 0 ? 'mapbox' : 'esri');
      assert.equal(imagery.ARCGIS_API_KEY, index === 0 ? '' : 'fixture');
    }
  } finally {
    if (prior === undefined) delete process.env.NEXT_PUBLIC_ARCGIS_API_KEY;
    else process.env.NEXT_PUBLIC_ARCGIS_API_KEY = prior;
  }
});

test('a failed satellite comparison retries outside cache and reports the cause without disclosing a signed URL', async t => {
  const url = 'https://example.invalid/?token=test-only';
  const fetch = t.mock.method(globalThis, 'fetch', async (_: unknown, init?: RequestInit) => {
    assert.equal(init?.cache, 'reload');
    assert.equal(init?.credentials, 'omit');
    return new Response('fixture', { headers: { 'Content-Type': 'image/jpeg' } });
  });
  assert.equal(await (await retryComparisonTile(url)).text(), 'fixture');
  for (const [status, code, cause] of [[200, 498, /denied/], [403, 403, /denied/], [429, 429, /limit/], [404, 404, /no image/]] as const) {
    fetch.mock.mockImplementation(async () => Response.json({ error: { code, message: url } }, { status }));
    await assert.rejects(retryComparisonTile(url), (e: Error) => cause.test(e.message) && !e.message.includes('test-only'));
  }
  fetch.mock.mockImplementation(async () => { throw new Error(url); });
  await assert.rejects(retryComparisonTile(url), (e: Error) => /reach Esri/.test(e.message) && !e.message.includes('test-only'));
});
