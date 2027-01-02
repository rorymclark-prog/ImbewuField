const assert = require('node:assert/strict');
const test = require('node:test');
const { mapMarks } = require('./lib/functions/src/connector/map-marks.js');

const frame = { imgW: 600, imgH: 400, mPerPx: 0.25 };
const project = (x, y) => [20 + x * 600, 30 + y * 400];
const ring = [
  [0.1, 0.1],
  [0.8, 0.1],
  [0.8, 0.8],
  [0.1, 0.8],
];
const route = [
  [0.2, 0.4],
  [0.6, 0.4],
];
const fixture = {
  frame,
  items: [
    { defId: 'jojo_1000', x: 0.2, y: 0.2, status: 'existing', label: '<script>private alias</script>' },
    { defId: 'jojo_10000', x: 0.3, y: 0.3, status: 'proposed' },
    { defId: 'jojo_1000', x: 0.4, y: 0.4 },
    { defId: 'raised_bed', x: 0.4, y: 0.5, status: 'proposed', wM: 1.5, hM: 2, rot: 90 },
  ],
  lines: [
    { kind: 'pipe', points: route, status: 'existing' },
    { kind: 'swale', points: route, status: 'proposed', widthM: 1.5 },
    { kind: 'bedpath', points: route },
  ],
  zones: [
    { feature: 'boundary', points: ring, status: 'existing' },
    { zone: 2, points: ring },
    { feature: 'staple_garden', points: ring, status: 'proposed' },
  ],
};

const labels = (sheet) => mapMarks(fixture, sheet, project).legend.map((row) => row.label);

test('thematic maps paint the recorded systems and never place swales on the pipe sheet', () => {
  assert.deepEqual(labels('water'), ['Property boundary', 'Water pipe', 'JoJo Tank 1000L', 'JoJo Tank 10000L']);
  assert.deepEqual(labels('earthworks'), ['Property boundary', 'Swale', 'Raised Bed']);
  assert.deepEqual(labels('planting'), ['Property boundary', 'Staple garden', 'Bed path', 'Raised Bed']);
  assert.match(labels('zones').join(' '), /Zone 2/);
  assert.deepEqual(labels('phasing'), [
    'Property boundary',
    'Staple garden',
    'Swale',
    'JoJo Tank 10000L',
    'Raised Bed',
  ]);
  assert.deepEqual(labels('sector'), ['Property boundary']);
  // A walk to check access to water must show the recorded tank. Neither the
  // larger proposed tank nor the item with unknown status is evidence of supply.
  assert.deepEqual(labels('opportunities'), ['Property boundary', 'JoJo Tank 1000L']);
  const walk = mapMarks(fixture, 'opportunities', project);
  assert.equal(walk.count, 2);
  assert.ok(walk.legend.every(({count, recorded}) => count === recorded));
  assert.ok(!labels('site').includes('Staple garden'));
});

test('tank diameters use the saved frame scale and missing status stays unknown', () => {
  const before = JSON.stringify(fixture);
  const water = mapMarks(fixture, 'water', project);
  assert.equal(water.count, 5);
  assert.match(water.svg, /<circle r="2" transform="matrix\(1 0 0 1 140 110\)"/);
  assert.match(water.svg, /<circle r="4\.4"[^>]+stroke-dasharray="5 3"/);
  assert.match(water.svg, /<circle r="2"[^>]+stroke="#6f7476"[^>]+stroke-dasharray="2 3"/);
  assert.deepEqual(
    water.legend.find((row) => row.label === 'JoJo Tank 1000L'),
    {
      label: 'JoJo Tank 1000L',
      color: '#176d92',
      count: 2,
      proposed: 0,
      recorded: 1,
    },
  );
  assert.doesNotMatch(water.svg, /<svg|<image|<title|<text|<script|private alias/);
  assert.equal(JSON.stringify(fixture), before);
});

test('measured marks retain rotation and width while a missing scale draws only item centres', () => {
  const earthwork = mapMarks(fixture, 'earthworks', project);
  assert.match(earthwork.svg, /<polyline points="140,190 380,190"[^>]+stroke-width="6"/);
  assert.match(
    earthwork.svg,
    /<rect x="-3" y="-4" width="6" height="8" transform="matrix\([^ ]+ 1 -1 [^ ]+ 260 230\)"/,
  );
  const unscaled = mapMarks({ ...fixture, frame: { imgW: 600, imgH: 400 } }, 'water', project);
  assert.match(unscaled.svg, /<circle cx="140" cy="110" r="3"/);
  assert.doesNotMatch(unscaled.svg, /matrix\(/);
  assert.equal(unscaled.count, 5);
});

test('a broken route is omitted rather than joined across the invalid vertex', () => {
  const result = mapMarks(
    { ...fixture, lines: [{ kind: 'pipe', points: [route[0], [-1, 0], route[1]] }] },
    'water',
    project,
  );
  assert.doesNotMatch(result.svg, /<polyline/);
  assert.ok(!result.legend.some((row) => row.label === 'Water pipe'));
});

test('two roof outlines keep their geometry and a crèche key, while named rooms retain their SVG labels', () => {
  const { exportDrawing } = require('./lib/functions/src/connector/design-drawing.js');
  const roof = { feature: 'house', points: ring, status: 'existing' };
  const drawing = { frame, items: [], lines: [], zones: [roof, { ...roof, points: ring.map(([x,y]) => [x/2,y/2]), name: 'Kitchen' }] };
  const before = JSON.stringify(drawing);
  for (const name of ['Mzomoyethu Crèche', 'Community CRECHE', 'Cre\u0300che garden']) {
    const key = mapMarks(drawing, 'whole', project, name).legend;
    assert.deepEqual(key.map(row => [row.label, row.count]), [['Crèche building', 2]]);
    const { svg } = exportDrawing(drawing, name);
    assert.match(svg, /Crèche building/);
    assert.match(svg, /Kitchen/);
    assert.doesNotMatch(svg, /House \/ Building/);
  }
  for (const name of [undefined, 'Field', 'Crechester']) {
    assert.equal(mapMarks(drawing, 'whole', project, name).legend[0].label, 'House / Building');
  }
  assert.equal(JSON.stringify(drawing), before);
});

const ground = { imgW: 400, imgH: 400, mPerPx: 0.25 }; // 100 m square, four pixels a metre
const flat = (x, y) => [x * 400, y * 400];
const yard = [
  { kind: 'fence', status: 'existing', points: [[0.2, 0.2], [0.8, 0.2], [0.8, 0.47]] },
  { kind: 'fence', status: 'existing', points: [[0.8, 0.505], [0.8, 0.8], [0.2, 0.8], [0.2, 0.2]] },
];

test('a fence with a gate-sized gap shows a half-open gate to check, without adding a feature', () => {
  for (const sheet of ['site', 'sector', 'zones', 'water', 'earthworks', 'planting', 'structures', 'whole', 'phasing', 'opportunities']) {
    const map = mapMarks({ frame: ground, items: [], zones: [], lines: yard }, sheet, flat);
    assert.equal(map.count, 2, sheet);
    assert.deepEqual(map.legend.map((row) => [row.label, row.count]), [['Fence', 2], ['Gate, check on site', 0]], sheet);
    assert.equal((map.svg.match(/<circle/g) || []).length, 2, 'two gate posts');
    assert.equal((map.svg.match(/stroke-width="2.4"/g) || []).length, 2, 'two half-open leaves');
  }
  const known = mapMarks({ frame: ground, zones: [], lines: yard,
    items: [{ defId: 'gate', status: 'existing', x: 0.8, y: 0.4875, wM: 3.5, hM: 0.3, rot: 90 }] }, 'water', flat);
  assert.deepEqual(known.legend.map((row) => [row.label, row.count]), [['Fence', 2], ['Gate', 1]]);
  assert.match(known.svg, /<circle cx="320" cy="188"/);
  assert.match(known.svg, /<circle cx="320" cy="202"/);
});

test('swale banks follow the slope and stay neutral without one', () => {
  const state = { frame: ground, items: [], zones: [], lines: [{ kind: 'swale', status: 'existing', widthM: 2, points: [[0.5, 0.2], [0.5, 0.8]] }] };
  const side = (fall) => mapMarks(state, 'earthworks', flat, undefined, fall).svg;
  const east = side([1, 0]);
  assert.match(east, /points="198,80 198,320"[^>]+stroke="#4d3a2b" stroke-width="4"/, 'trench uphill');
  assert.match(east, /points="202,80 202,320"[^>]+stroke="#8a512c" stroke-width="4"/, 'bank downhill');
  assert.match(side([-1, 0]), /points="198,80 198,320"[^>]+stroke="#8a512c"/);
  for (const unknown of [undefined, null, [0, 1]]) assert.equal((side(unknown).match(/<polyline/g) || []).length, 1);
  assert.equal(mapMarks(state, 'earthworks', flat, undefined, [1, 0]).legend[0].label, 'Swale, bank downhill');
});

test('a pond takes its real length, width and turn while round things stay round', () => {
  const at = (defId, extra) => mapMarks({ frame: ground, zones: [], lines: [], items: [{ defId, status: 'existing', x: 0.5, y: 0.5, ...extra }] }, 'whole', flat).svg;
  assert.match(at('pond_small', { wM: 7, hM: 3.4, rot: 90 }), /<ellipse rx="14" ry="6.8" transform="matrix\(\S+ 1 -1 \S+ 200 200\)"/);
  assert.match(at('pond_small', { wM: 4, hM: 4 }), /<circle r="8"/);
  assert.match(at('jojo_5000', { wM: 2, hM: 3, rot: 40 }), /<circle r="4" transform="matrix\(1 0 0 1 200 200\)"/);
});
