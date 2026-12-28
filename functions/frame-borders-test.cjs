const assert = require('node:assert/strict');
const test = require('node:test');
const { z } = require('zod');
const { registerDesign } = require('./lib/functions/src/connector/design.js');
const { geographicPoint, longitudeOnFrame } = require('./lib/functions/src/connector/geography.js');
const { makeMercatorUnprojector, projectorForFrame } = require('./lib/lib/studio-projection.js');

const siteId = 'synthetic-frame';
const context = { grant: { uid: 'synthetic-farmer' } };
const corners = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }];

function projectPoints(frame) {
  const state = { siteId, frame, items: [], zones: [], lines: [] };
  const store = {
    requireSite: async () => ({ id: siteId, lat: frame.centerLat, lon: frame.centerLng }),
    map: () => ({ get: async () => ({ data: () => ({ designCanvasJson: JSON.stringify({ [siteId]: state }) }) }) }),
  };
  let project;
  registerDesign((name, _description, _scope, schema, _write, run) => {
    if (name === 'project_site_points') project = points => run(z.object(schema).parse({ siteId, points }), context);
  }, store, 'https://example.invalid', {});
  assert.equal(typeof project, 'function');
  return project;
}

for (const [view, centerLng] of [['ordinary', 30], ['east antimeridian', 179.9999], ['west antimeridian', -179.9999]]) {
  const frame = {
    centerLng, centerLat: -27.6, zoom: 18.10025093453298, imgW: 960, imgH: 640, mPerPx: 0.25,
  };
  const unproject = makeMercatorUnprojector(frame.centerLng, frame.centerLat, frame.zoom, frame.imgW, frame.imgH);
  const toGeographicInput = (xy) => {
    const [lon, lat] = geographicPoint(unproject(xy));
    return { lon, lat };
  };

  test(`all four ${view} frame corners can be reused exactly from the tool's geographic output`, async () => {
    const project = projectPoints(frame);
    const forward = await project(corners);
    const reopened = await project(forward.points.map(({ lonLat: [lon, lat] }) => ({ lon, lat })));
    assert.deepEqual(reopened, forward);
  });

  test(`nearby exterior points on the ${view} frame are rejected and interior points keep their precision`, async () => {
    const project = projectPoints(frame);
    const offset = 1e-10;
    for (const xy of [[-offset, 0.5], [1 + offset, 0.5], [0.5, -offset], [0.5, 1 + offset], [0, -offset]]) {
      await assert.rejects(project([toGeographicInput(xy)]), /falls outside this Studio frame/);
    }

    const input = toGeographicInput([offset, 1 - offset]);
    const [x, y] = projectorForFrame(frame)([longitudeOnFrame(input.lon, centerLng), input.lat]);
    assert.ok(x > 0 && x < 1 && y > 0 && y < 1);
    const result = await project([input]);
    assert.deepEqual(result.points.map(({ x, y }) => [x, y]), [[x, y]]);
  });
}
