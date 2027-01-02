const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const test = require('node:test');
const sharp = require('sharp');
const { z } = require('zod');
const { AttachmentPreview } = require('./lib/functions/src/connector/attachment-preview.js');
const { registerDesign } = require('./lib/functions/src/connector/design.js');
const { ConnectorMedia } = require('./lib/functions/src/connector/media.js');
const { fitPhotoRegistration } = require('./lib/lib/assistant-registration.js');

const origin = 'https://example.test';
const uid = 'map-fixture-owner';
const siteId = 'site:map-fixture';
const otherSiteId = 'site:other-map-fixture';
const registrationId = 'a'.repeat(64);
const assetId = 'b'.repeat(64);
const sourcePath = `assistant/originals/${uid}/${assetId}`;
const digest = (value) => createHash('sha256').update(value).digest('hex');
const snapshot = (value) => ({ data: () => value, exists: value !== undefined });

const studioPath = `photos/design-base/${uid}/1700000000000-garden.jpg`;
const studioUrl = (path = studioPath, bucket = 'fixture-bucket') =>
  `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media&token=fixture`;

async function fixture(customBase, studioBytes) {
  const context = {
    grantId: 'map-fixture-grant',
    grant: { uid, scopes: ['field:read'], siteIds: [siteId, otherSiteId] },
  };
  const site = { id: siteId, siteId, name: 'Fictional map fixture', lat: -28, lon: 30 };
  const frame = { centerLng: site.lon, centerLat: site.lat, zoom: 18, imgW: 600, imgH: 400, mPerPx: 0.25 };
  const state = {
    siteId,
    frame,
    updatedAt: '2026-02-01T00:00:00.000Z',
    rev: 4,
    step: 'review',
    baseMode: 'satellite',
    zones: [
      {
        id: 'boundary',
        feature: 'boundary',
        zone: 0,
        status: 'existing',
        points: [
          [0.08, 0.12],
          [0.92, 0.12],
          [0.92, 0.88],
          [0.08, 0.88],
        ],
      },
    ],
    lines: [
      {
        id: 'pipe',
        kind: 'pipe',
        status: 'proposed',
        points: [
          [0.25, 0.35],
          [0.55, 0.55],
        ],
      },
    ],
    items: [{ id: 'tank', defId: 'jojo_1000', x: 0.28, y: 0.34, status: 'existing' }],
    ...(customBase ? { customBase } : {}),
  };
  const json = JSON.stringify({ [siteId]: state });
  const photo = await sharp({ create: { width: 60, height: 40, channels: 3, background: '#ad516c' } })
    .png()
    .toBuffer();
  const sourceSha256 = digest(photo);
  const fit = fitPhotoRegistration(
    [
      { source: [0, 0], target: [0, 0] },
      { source: [60, 0], target: [600, 0] },
      { source: [60, 40], target: [600, 400] },
      { source: [0, 40], target: [0, 400] },
    ],
    60,
    40,
    frame.imgW,
    frame.imgH,
  );
  const data = {
    registration: {
      id: registrationId,
      uid,
      siteId,
      assetId,
      sourceSha256,
      sourceWidth: 60,
      sourceHeight: 40,
      targetFrame: frame,
      frameFingerprint: digest(JSON.stringify(frame)),
      status: 'needs-visual-review',
      purpose: 'historical-site-evidence',
      createdAt: '2026-02-01T00:00:00.000Z',
      ...fit,
    },
    asset: {
      id: assetId,
      uid,
      siteId,
      path: sourcePath,
      size: photo.length,
      sha256: sourceSha256,
      mime: 'image/png',
      importedAt: '2026-02-01T00:00:00.000Z',
    },
    bytes: photo,
  };
  const accesses = { registrations: 0, assets: 0, downloads: 0 };
  const store = {
    async requireSite(c, id) {
      assert.equal(c.grant.uid, uid);
      assert.ok(c.grant.siteIds.includes(id));
      return { ...site, id, siteId: id };
    },
    map(owner, kind) {
      assert.equal(owner, uid);
      return { get: async () => snapshot(kind === 'design_canvas' ? { designCanvasJson: json } : undefined) };
    },
    async get(kind, id) {
      if (kind === 'registrations') {
        accesses.registrations++;
        return id === registrationId ? data.registration : undefined;
      }
      if (kind === 'assets') {
        accesses.assets++;
        return id === assetId ? data.asset : undefined;
      }
      assert.fail(`Unexpected record lookup: ${kind}`);
    },
    ref(kind, id) {
      return { get: async () => snapshot(await store.get(kind, id)) };
    },
    bucket() {
      return {
        name: 'fixture-bucket',
        file(path) {
          if (studioBytes && path === studioPath) return { download: async () => { accesses.downloads++; return [studioBytes]; } };
          assert.equal(path, sourcePath);
          return {
            download: async () => {
              accesses.downloads++;
              return [data.bytes];
            },
          };
        },
      };
    },
  };
  let registration, imagery;
  registerDesign(
    (name, _description, scope, shape, write, run) => {
      if (name === 'get_site_imagery') imagery = { scope, write, schema: z.object(shape).strict(), run };
      if (name === 'export_design_drawing') registration = { scope, write, schema: z.object(shape).strict(), run };
    },
    store,
    origin,
    new ConnectorMedia(store, origin),
  );
  assert.ok(registration, 'the drawing handler must be registered');
  assert.equal(registration.scope, 'field:read');
  assert.equal(registration.write, false);
  const baseArgs = { siteId, expectedRevision: digest(JSON.stringify(state)), format: 'map', sheet: 'whole' };
  const exportMap = async (overrides = {}) =>
    registration.run(registration.schema.parse({ ...baseArgs, ...overrides }), context);
  const getImage = (overrides = {}, c = context) =>
    imagery.run(imagery.schema.parse({ siteId, expectedRevision: baseArgs.expectedRevision,
      source: 'registered-photo', registrationId, ...overrides }), c);
  return { exportMap, registration, baseArgs, accesses, data, photo, getImage, context };
}

test('the full registered photo uses the map fit even when chat resizes it', async () => {
  const { getImage, data, accesses } = await fixture();
  const result = await getImage();
  assert.ok(result instanceof AttachmentPreview);
  const info = await sharp(Buffer.from(result.data, 'base64')).metadata();
  assert.equal(info.width, 60);
  assert.equal(info.height, 40);
  assert.equal(result.details.status, 'needs-visual-review');
  assert.equal(result.details.sha256, data.asset.sha256);
  const { x, y } = result.details.photoToStudio;
  for (const [row, expected] of [[x,[1,0,0]], [y,[0,1,0]]])
    expected.forEach((value,i) => assert.ok(Math.abs(value - row[i]) < 1e-10));
  assert.equal(accesses.downloads, 1);
});

test('imagery rejects funder access, a stale drawing, a different garden and a missing registration before downloading', async () => {
  const { getImage, data, accesses, context } = await fixture();
  await assert.rejects(getImage({}, { ...context, profile: { role: 'funder' } }), /published programme/);
  await assert.rejects(getImage({expectedRevision:'new'}), /changed/);
  await assert.rejects(getImage({registrationId:undefined}), /registration/);
  await assert.rejects(getImage({source:'landscape-2021'}), /registered-photo/);
  assert.equal(accesses.registrations, 0);
  data.registration.siteId = otherSiteId;
  await assert.rejects(getImage(), /registration/);
  data.registration.siteId = siteId;
  data.registration.frameFingerprint = digest('other');
  await assert.rejects(getImage(), /registration/);
  assert.equal(accesses.downloads, 0);
});

async function jpegBytes(preview) {
  assert.ok(preview instanceof AttachmentPreview);
  const bytes = Buffer.from(preview.data, 'base64');
  assert.equal(bytes.subarray(0, 3).toString('hex'), 'ffd8ff');
  const metadata = await sharp(bytes).metadata();
  assert.equal(metadata.format, 'jpeg');
  assert.ok(metadata.width > 0 && metadata.height > 0);
  assert.equal(metadata.exif, undefined);
  return bytes;
}

function rejected(error) {
  assert.ok([403, 404, 409, 422].includes(error.status), `unexpected rejection: ${error.message}`);
  return true;
}

test('current saved design returns one private JPEG and a count with no photo lookup', async () => {
  const { exportMap, accesses, registration, baseArgs } = await fixture();
  const result = await exportMap();
  await jpegBytes(result);
  assert.equal(result.details.count, 3);
  assert.deepEqual(accesses, { registrations: 0, assets: 0, downloads: 0 });
  for (const sheet of [
    'site',
    'sector',
    'zones',
    'water',
    'earthworks',
    'planting',
    'structures',
    'whole',
    'phasing',
    'opportunities',
  ]) {
    assert.ok(registration.schema.safeParse({ ...baseArgs, sheet }).success, `missing ${sheet} map export`);
  }
  assert.ok(
    registration.schema.safeParse({
      ...baseArgs,
      sheet: 'sector',
      rainfall: {
        monthlyMm: [100, 92, 83, 54, 25, 16, 11, 18, 30, 60, 87, 94],
        source: 'Synthetic monthly observations',
      },
    }).success,
  );
});

test('stale saved revision stops the export before any photo lookup', async () => {
  const { exportMap, accesses } = await fixture();
  await assert.rejects(exportMap({ expectedRevision: '0'.repeat(64), registrationId }), { status: 409 });
  assert.deepEqual(accesses, { registrations: 0, assets: 0, downloads: 0 });
});

for (const [label, change] of [
  [
    'missing registration',
    ({ data }) => {
      data.registration = undefined;
    },
  ],
  [
    'stale frame fingerprint',
    ({ data }) => {
      data.registration.frameFingerprint = '0'.repeat(64);
    },
  ],
  [
    'registration for another site',
    ({ data }) => {
      data.registration.siteId = otherSiteId;
    },
  ],
  [
    'original registered to another site',
    ({ data }) => {
      data.asset.siteId = otherSiteId;
    },
  ],
  [
    'registration with a different source hash',
    ({ data }) => {
      data.registration.sourceSha256 = '0'.repeat(64);
    },
  ],
]) {
  test(`${label} cannot export a background or download private bytes`, async () => {
    const env = await fixture();
    change(env);
    await assert.rejects(env.exportMap({ registrationId }), rejected);
    assert.equal(env.accesses.downloads, 0);
  });
}

test('a registered original whose stored bytes changed is rejected even when its size matches', async () => {
  const { exportMap, accesses, data } = await fixture();
  data.bytes = Buffer.from(data.bytes);
  data.bytes[data.bytes.length - 1] ^= 1;
  await assert.rejects(exportMap({ registrationId }), rejected);
  assert.equal(accesses.downloads, 1);
});

test('a same-site full-frame registration can use its verified original and leaves the original intact', async () => {
  const { exportMap, accesses, data, photo } = await fixture();
  const blank = await jpegBytes(await exportMap());
  const result = await exportMap({ registrationId });
  const registered = await jpegBytes(result);
  assert.equal(result.details.count, 3);
  assert.notDeepEqual(registered, blank, 'the registered photo must change the JPEG output');
  assert.equal(accesses.downloads, 1);
  assert.equal(digest(photo), data.asset.sha256);
});

test('all ten sheets actually render and preserve thematic feature counts', async () => {
  const { exportMap } = await fixture();
  for (const [sheet, count] of Object.entries({
    whole: 3,
    site: 2,
    water: 3,
    zones: 1,
    phasing: 2,
    sector: 1,
    earthworks: 1,
    structures: 1,
    planting: 1,
    opportunities: 2, // boundary and recorded water source, never the proposed pipe
  })) {
    const out = await exportMap({ sheet });
    await jpegBytes(out);
    assert.equal(out.details.count, count, sheet);
    assert.equal(out.details.rainfall, null);
    assert.equal(out.details.saved, false);
    assert.equal(out.details.recorded + out.details.proposed + out.details.unspecified, count);
  }
});

test('source-labelled monthly evidence appears only in the requested sector export', async () => {
  const { exportMap } = await fixture();
  const sheet = 'sector';
  const rainfall = { monthlyMm: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], source: '<Test & comparison>' };
  const out = await exportMap({ sheet, rainfall });
  assert.equal(out.details.rainfall.basis, 'Supplied for this map only');
  assert.deepEqual(out.details.rainfall.monthlyMm, rainfall.monthlyMm);
  const blank = await exportMap({ sheet });
  assert.equal(blank.details.rainfall, null);
  assert.notEqual(blank.data, out.data);
  await assert.rejects(exportMap({ rainfall }), { status: 422 });
  await assert.rejects(exportMap({ format: 'svg' }), { status: 422 });
  await assert.rejects(exportMap({ sheet: undefined }), { status: 422 });
  await assert.rejects(exportMap({ sheet, rainfall: { ...rainfall, source: ' ' } }));
  await assert.rejects(exportMap({ sheet, rainfall: { ...rainfall, monthlyMm: rainfall.monthlyMm.slice(1) } }));
});

test('the verified photo changes actual pixels inside the map, independent of the caption', async () => {
  const { exportMap } = await fixture();
  const { data } = await exportMap({ registrationId });
  const rgb = await sharp(Buffer.from(data, 'base64'))
    .extract({ left: 500, top: 370, width: 1, height: 1 })
    .raw()
    .toBuffer();
  assert.ok(rgb[0] > rgb[1] + 35 && rgb[0] > rgb[2] + 20, 'the red test photograph must be visible inside the map');
});

test('a tampered transform cannot distort the photo even if its stored fingerprint still matches', async () => {
  const { exportMap, data, accesses } = await fixture();
  data.registration.matrix[2] = 1;
  await assert.rejects(exportMap({ registrationId }), { status: 409 });
  assert.equal(accesses.downloads, 0);
});

// Four flat colours, so a pixel in the finished map shows which part of the photo landed there.
async function quarters() {
  const part = (background, left, top) => ({ left, top, input: { create: { width: 300, height: 200, channels: 3, background } } });
  return sharp({ create: { width: 600, height: 400, channels: 3, background: '#ffffff' } })
    .composite([part('#d02020', 0, 0), part('#20a040', 300, 0), part('#2040d0', 0, 200), part('#d0b020', 300, 200)]).jpeg().toBuffer();
}
async function colourCounts(preview) {
  const { data, info } = await sharp(await jpegBytes(preview)).raw().toBuffer({ resolveWithObject: true });
  const counts = { red: 0, green: 0, blue: 0, yellow: 0 };
  for (let i = 0; i < data.length; i += info.channels) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    if (r > 190 && g < 110 && b < 110) counts.red++;
    else if (r < 110 && g > 150 && b < 130) counts.green++;
    else if (r < 110 && g < 130 && b > 190) counts.blue++;
    else if (r > 190 && g > 170 && b < 110) counts.yellow++;
  }
  return counts;
}

test('the drone photo saved in Studio appears under the drawing without the app open', async () => {
  const { exportMap, accesses } = await fixture({ url: studioUrl(), mPerPx: 0.25 }, await quarters());
  const result = await exportMap({ background: 'photo' });
  const counts = await colourCounts(result);
  for (const [colour, n] of Object.entries(counts)) assert.ok(n > 20_000, `${colour} ${n}`);
  assert.equal(result.details.background, 'studio-photo');
  assert.equal(result.details.count, 3);
  assert.equal(accesses.downloads, 1);
  assert.equal((await exportMap()).details.background, 'drawing');
  assert.equal(accesses.downloads, 1, 'a plain map must not read the photo');
});

test('a Studio photo wider than the garden never shrinks the drawing', async () => {
  const { exportMap } = await fixture({ url: studioUrl(), mPerPx: 0.25, scale: 3 }, await quarters());
  const photo = Object.values(await colourCounts(await exportMap({ background: 'photo' }))).reduce((sum, n) => sum + n, 0);
  // The map window holds 772 800 pixels. Fitting the whole photo instead would fill under 520 000.
  assert.ok(photo > 650_000, `photo pixels ${photo}`);
});

test('the connector places a Studio photo exactly where the app bakes it', () => {
  const { studioPhotoMatrix } = require('./lib/functions/src/connector/studio-photo.js');
  const { resolveBaseAlign } = require('./lib/lib/base-photo-align.js');
  const frame = { imgW: 600, imgH: 400 }, base = { dx: 0.1, dy: -0.05, rotationDeg: 5, scale: 1.1 };
  const [a, b, c, d, e, f] = studioPhotoMatrix(base, frame);
  const { tx, ty, rad, cx, cy, scale } = resolveBaseAlign(base, frame.imgW, frame.imgH);
  for (const [x, y] of [[0, 0], [600, 0], [120, 333]]) {
    // translate(c + t) · rotate · scale · translate(-c), as bakeBaseAlignment does it.
    const u = (x - cx) * scale, v = (y - cy) * scale;
    const want = [cx + tx + u * Math.cos(rad) - v * Math.sin(rad), cy + ty + u * Math.sin(rad) + v * Math.cos(rad)];
    assert.ok(Math.hypot(a * x + c * y + e - want[0], b * x + d * y + f - want[1]) < 1e-9);
  }
});

for (const [label, url] of [
  ["another account's photo", studioUrl('photos/design-base/someone-else/1700000000000-garden.jpg')],
  ['a path that climbs out of the folder', studioUrl(`photos/design-base/${uid}/../someone-else/a.jpg`)],
  ['another bucket', studioUrl(studioPath, 'other-bucket')],
  ['an outside address', 'https://example.test/photo.jpg'],
  ['an internal address', 'http://169.254.169.254/latest/meta-data'],
]) test(`${label} is never read as the Studio photo`, async () => {
  const { exportMap, accesses } = await fixture({ url, mPerPx: 0.25 }, await quarters());
  await assert.rejects(exportMap({ background: 'photo' }), { status: 409 });
  assert.equal(accesses.downloads, 0);
});

test('a photo background says plainly when it cannot be used', async () => {
  const none = await fixture();
  await assert.rejects(none.exportMap({ background: 'photo' }), /no drone photo/);
  await assert.rejects(none.exportMap({ format: 'svg', sheet: undefined, background: 'photo' }), /format map/);
  const saved = await fixture({ url: studioUrl(), mPerPx: 0.25 }, Buffer.from('not an image'));
  await assert.rejects(saved.exportMap({ background: 'photo', registrationId }), /not both/);
  await assert.rejects(saved.exportMap({ background: 'photo', sheet: 'sector' }), /drawing only/);
  await assert.rejects(saved.exportMap({ background: 'photo' }), /could not be read/);
});
