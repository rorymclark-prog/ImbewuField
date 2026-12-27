const assert = require('node:assert/strict');

module.exports = async function connectorWorldTest({ c, tool }) {
  const call = (name, args, expectError) => tool(c, name, args, expectError);
  const apply = async (name, args) => {
    const preview = await call(name, args);
    return { ...args, previewId: preview.previewId, apply: true };
  };
  const siteRequest = (key, pin) => ({
    name: 'Synthetic global fixture ' + key,
    goals: 'Exercise global projection in the isolated emulator.',
    pin,
  });
  const createSite = async (key, pin, expectError = false) => {
    const args = siteRequest(key, pin);
    const approved = await apply('prepare_new_site', args);
    return call('create_site', { ...approved, retryKey: 'world-site-' + key }, expectError);
  };
  const position = (x, y) => ({ x, y });
  const pointPair = ({ x, y }) => [x, y];
  const gpsInput = ([lon, lat]) => ({ lon, lat });
  const closeTo = (actual, expected, tolerance) => assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) < tolerance,
    `Expected ${expected} ± ${tolerance}, received ${actual}`,
  );
  const checkCoordinates = (points) => {
    for (const [lon, lat] of points) {
      assert.ok(lon >= -180 && lon <= 180, `Invalid GeoJSON longitude ${lon}`);
      assert.ok(lat >= -90 && lat <= 90, `Invalid GeoJSON latitude ${lat}`);
    }
  };
  const checkSplit = (paths, west, east) => {
    assert.equal(paths.length, 2);
    for (const path of paths) {
      checkCoordinates(path);
      assert.ok(path.every(([lon]) => Math.sign(lon) === Math.sign(path[0][0])));
      const longitudes = path.map(([lon]) => lon);
      assert.ok(Math.max(...longitudes) - Math.min(...longitudes) < 0.01,
        'A local feature must not span the globe after export');
    }
    const points = paths.flat();
    for (const [lon, lat] of [west, east]) {
      assert.ok(points.some(([x, y]) => Math.abs(x - lon) < 1e-8 && Math.abs(y - lat) < 1e-8),
        'Both saved ends remain present after splitting');
    }
    for (const seam of [-180, 180]) assert.ok(points.some(([lon]) => lon === seam));
  };

  const cases = [
    { key: 'south-east', pin: { lat: -34.13791, lon: 18.37862 } },
    { key: 'north-west', pin: { lat: 48.24481, lon: -123.10172 } },
    { key: 'equator', pin: { lat: 0, lon: -53.7821 } },
    { key: 'prime-meridian', pin: { lat: 5.19374, lon: 0 } },
    { key: 'high-south', pin: { lat: -84.9, lon: -12.35469 } },
    { key: 'high-north', pin: { lat: 84.9, lon: -12.35469 } },
    { key: 'date-line-east', pin: { lat: -19.2, lon: 179.99985 }, crossing: true },
    { key: 'date-line-west', pin: { lat: 21.3, lon: -179.99985 }, crossing: true },
  ];
  for (const { key, pin, crossing } of cases) {
    const { siteId } = await createSite(key, pin);
    assert.equal(siteId, `site:${pin.lat.toFixed(5)},${pin.lon.toFixed(5)}`);
    const { trees: [tree] } = await call('get_design_catalogue', { siteId });
    assert.ok(tree?.defId);

    const centre = position(0.5, 0.5);
    const at = position(crossing && pin.lon < 0 ? 0.12 : 0.88, 0.31);
    const trace = [position(0.08, 0.65), position(0.92, 0.65)];
    const ring = [position(0.08, 0.75), position(0.92, 0.75), position(0.92, 0.9), position(0.08, 0.9)];
    const args = {
      siteId, expectedRevision: 'new', retryKey: 'world-design-' + key,
      source: 'Illustrative sketch for isolated global projection testing',
      trees: [{ defId: tree.defId, at }],
      lines: [{ kind: 'windbreak', status: 'proposed', points: trace }],
      zones: [{ feature: 'orchard', zone: 2, status: 'proposed', points: ring }],
    };
    const approved = await apply('create_design', args);
    const { revision } = await call('create_design', approved);
    const inputs = [centre, at, ...trace, ...ring];
    const projected = await call('project_site_points', { siteId, points: inputs });
    assert.equal(projected.georeferenced, true);
    assert.equal(projected.revision, revision);
    const positions = projected.points.map(({ lonLat }) => lonLat);
    const [pinPoint, treePoint, ...pathPoints] = positions;
    closeTo(pinPoint[0], pin.lon, 1e-8);
    closeTo(pinPoint[1], pin.lat, 1e-8);
    checkCoordinates(positions);
    assert.ok(treePoint[1] > pin.lat, 'Higher drawing positions project north');
    if (crossing) assert.equal(Math.sign(treePoint[0]), -Math.sign(pin.lon));

    const back = await call('project_site_points', { siteId, points: positions.map(gpsInput) });
    assert.equal(back.points.length, inputs.length);
    back.points.forEach(({ x, y }, index) => {
      closeTo(x, inputs[index].x, 1e-8);
      closeTo(y, inputs[index].y, 1e-8);
    });

    const geo = await call('export_design_geojson', { siteId, expectedRevision: revision });
    assert.equal(geo.revision, revision);
    assert.equal(geo.type, 'FeatureCollection');
    assert.equal(geo.features.length, 3);
    const treeGeo = geo.features.find(({ properties }) => properties.defId === tree.defId);
    assert.deepEqual(treeGeo.geometry, { type: 'Point', coordinates: treePoint });
    const lineGeo = geo.features.find(({ properties }) => properties.kind === 'windbreak').geometry;
    const zoneGeo = geo.features.find(({ properties }) => properties.feature === 'orchard').geometry;
    if (crossing) {
      assert.equal(lineGeo.type, 'MultiLineString');
      checkSplit(lineGeo.coordinates, pathPoints[0], pathPoints[1]);
      assert.equal(zoneGeo.type, 'MultiPolygon');
      assert.ok(zoneGeo.coordinates.every(polygon => polygon.length === 1));
      const rings = zoneGeo.coordinates.map(([polygon]) => polygon);
      for (const polygon of rings) {
        assert.ok(polygon.length >= 4);
        assert.deepEqual(polygon[0], polygon.at(-1), 'Split polygon is closed');
      }
      checkSplit(rings, pathPoints[2], pathPoints[3]);
    } else {
      assert.deepEqual(lineGeo, { type: 'LineString', coordinates: pathPoints.slice(0, 2) });
      assert.deepEqual(zoneGeo, { type: 'Polygon', coordinates: [[...pathPoints.slice(2), pathPoints[2]]] });
    }

    const read = section => call('get_design', { siteId, section });
    const [items, lines, zones] = await Promise.all(['items', 'lines', 'zones'].map(read));
    assert.deepEqual([items, lines, zones].map(section => section.revision), Array(3).fill(revision));
    assert.equal(items.features[0].id, treeGeo.id);
    assert.deepEqual(pointPair(items.features[0]), pointPair(at));
    assert.deepEqual(lines.features[0].points, trace.map(pointPair));
    assert.deepEqual(zones.features[0].points, ring.map(pointPair));
  }

  await createSite('zero-zero', { lat: 0, lon: 0 }, true);
  const polar = await createSite('outside-map', { lat: 86.1, lon: 14.278 });
  await call('project_site_points', { siteId: polar.siteId, points: [position(0.5, 0.5)] }, true);
};
