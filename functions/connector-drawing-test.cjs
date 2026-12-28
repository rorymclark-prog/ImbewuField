const assert = require('node:assert/strict');
const { writeFileSync } = require('node:fs');

module.exports = async function drawingTest({ tool, ok, studioClient, fixture, studioRef, studioDesign, plan }) {
  const siteId = fixture.siteA;
  const original = JSON.stringify(studioDesign);
  const write = store => studioRef.update({ designCanvasJson: JSON.stringify(store) });
  const revision = async () => (await tool(studioClient, 'get_design', { siteId })).revision;
  const drawing = expectedRevision => tool(studioClient, 'export_design_drawing', { siteId, expectedRevision });
  const satellite = await drawing(plan.revision);
  assert.deepEqual(satellite.counts, { items: 1, zones: 1, lines: 0 });
  assert.equal(satellite.revision, plan.revision);
  assert.equal(satellite.mime, 'image/svg+xml');
  assert.equal(satellite.coordinateSpace, 'drawing');
  await tool(studioClient, 'export_design_drawing', { siteId: fixture.siteB, expectedRevision: plan.revision }, true);

  try {
    const store = JSON.parse(original);
    const state = store[siteId];
    state.baseMode = 'blank';
    state.blankMPerPx = 0.5;
    state.items = [
      { id: 'water', defId: 'jojo_5000', x: 0.28, y: 0.34, status: 'existing', note: 'INTERNAL ITEM NOTE' },
      { id: 'tree', defId: 'tree_kei_apple', x: 0.47, y: 0.23, status: 'proposed' },
      { id: 'shed', defId: 'shed', x: 0.57, y: 0.52, label: '<script>alert(1)</script> & "Shed"' },
      { id: 'tree2', defId: 'tree_kei_apple', x: 0.59, y: 0.25, status: 'proposed' },
      { id: 'tree3', defId: 'tree_kei_apple', x: 0.73, y: 0.28, status: 'proposed' },
    ];
    state.zones = [
      { id: 'boundary', feature: 'boundary', zone: 0, status: 'existing', points: [[0.08,0.12],[0.92,0.12],[0.92,0.88],[0.08,0.88]] },
      { id: 'orchard', feature: 'orchard', zone: 3, status: 'proposed', points: [[0.40,0.16],[0.82,0.19],[0.78,0.38],[0.38,0.35]] },
      { id: 'plot', feature: 'veg_garden', zone: 1, status: 'existing', points: [[0.17,0.47],[0.42,0.48],[0.41,0.76],[0.17,0.75]] },
    ];
    state.lines = [
      { id: 'windbreak', kind: 'windbreak', status: 'proposed', points: [[0.40,0.2],[0.61,0.22],[0.82,0.26]], sourceNote: 'INTERNAL LINE SOURCE' },
      { id: 'path', kind: 'path', status: 'existing', points: [[0.43,0.85],[0.48,0.56],[0.61,0.45],[0.81,0.45]] },
    ];
    await write(store);
    const blankRevision = await revision();
    await tool(studioClient, 'export_design_drawing', { siteId, expectedRevision: plan.revision }, true);
    const blank = await drawing(blankRevision);
    assert.deepEqual(blank.counts, { items: 5, zones: 3, lines: 2 });
    assert.equal((blank.svg.match(/<polygon /g) || []).length, 3);
    assert.equal((blank.svg.match(/<polyline /g) || []).length, 2);
    assert.match(blank.svg, /Windbreak row/);
    assert.match(blank.svg, /Kei Apple/);
    assert.match(blank.svg, /Status unrecorded/);
    assert.match(blank.svg, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; &quot;Shed&quot;/);
    assert.doesNotMatch(blank.svg, /<script|<image|href=|INTERNAL|28\.12345|30\.12345/);
    assert.equal((await studioRef.get()).data().designCanvasJson, JSON.stringify(store));
    const positions = (offset = 0) => tool(studioClient, 'get_design', {siteId, section:'positions', offset, limit: 3});
    const page = await positions();
    assert.equal(page.revision, blankRevision);
    assert.equal(page.canEditDesign, false);
    assert.equal(page.baseMode, 'blank');
    assert.equal(page.nextOffset, 3);
    assert.deepEqual(page.features.map(f => [f.itemId, f.eligibleForMove, f.reason]), [
      ['water',false,'existing_feature'], ['tree',true,null], ['shed',false,'requires_proposed_status'],
    ]);
    assert.equal(page.features[1].x, 0.47);
    assert.equal(page.features[1].y, 0.23);
    assert.equal((await positions(3)).nextOffset, null);
    await tool(studioClient, 'get_design', {siteId:fixture.siteB,section:'positions'}, true);

    const picker = expectedRevision => tool(studioClient, 'export_design_drawing', {siteId, expectedRevision, format:'picker'});
    const preview = await picker(blankRevision);
    assert.equal(preview.saved, false);
    assert.equal(preview.revision, blankRevision);
    assert.match(preview.html,/Content-Security-Policy/);
    assert.doesNotMatch(preview.html, /<script>alert|INTERNAL|28\.12345|30\.12345/);
    const data = html => JSON.parse(html.match(/id="data">(.+?)<\/script>/)[1]);
    assert.deepEqual(data(preview.html).choices.map(i=>i.itemId),['tree','tree2','tree3']);
    assert.equal((await studioRef.get()).data().designCanvasJson,JSON.stringify(store));
    ok(true,'a read-only viewer can identify eligible items and mark a proposed centre without granting access or changing the drawing');

    state.baseMode = 'photo';
    state.useCustomBase = true;
    state.customBase = { url: 'https://example.invalid/never-embed.png', mPerPx: 0.3, uploadedAt: state.updatedAt };
    await write(store);
    const photo = await drawing(await revision());
    assert.equal(photo.svg, blank.svg);

    state.items[1].label = '</script><img src=x onerror=alert(1)>';
    state.items[3].fieldBlockId = 'field-a';
    await write(store);
    const tricky = await picker(await revision());
    assert.doesNotMatch(tricky.html, /<img src=x/);
    assert.deepEqual(data(tricky.html).choices.map(i=>i.itemId),['tree','tree3']);
    assert.equal(data(tricky.html).choices[0].label,state.items[1].label);
    assert.equal((await positions(3)).features[0].reason,'field_block');
    await tool(studioClient, 'export_design_drawing', {siteId,expectedRevision:blankRevision,format:'picker'}, true);
    delete state.items[3].fieldBlockId;
    delete state.items[1].label;
    state.items[2].label = 'Tool shed';
    await write(store);
    const cleanRevision = await revision();
    const clean = await picker(cleanRevision);
    if (process.env.IMBEWU_TEST_DRAWING_PATH) {
      writeFileSync(process.env.IMBEWU_TEST_DRAWING_PATH,(await drawing(cleanRevision)).svg,{mode:0o600});
      writeFileSync(process.env.IMBEWU_TEST_DRAWING_PATH + '.html',clean.html,{mode:0o600});
    }

    state.items = Array.from({ length: 301 }, (_, index) => ({ id: `too-many-${index}`, defId: 'shed', x: 0.5, y: 0.5 }));
    await write(store);
    await tool(studioClient, 'export_design_drawing', { siteId, expectedRevision: await revision() }, true);
    ok(true, 'drawing exports exact revisions privately on any base without source notes, live markup or coordinate claims');
  } finally {
    await studioRef.update({ designCanvasJson: original });
  }
};
