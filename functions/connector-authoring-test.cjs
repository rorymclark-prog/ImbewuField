// Run through the actual OAuth transport and emulator, then through the app's
// reader in a separate process. The server must not get to grade its own output.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
module.exports = async function testAuthoring({ user, fixture, oauth, connect, tool, ok, db }) {
  const extras = ['field:design', 'field:survey', 'field:harvest', 'field:records'];
  const { siteA, siteB: siteId } = fixture;
  const client = await connect(
    await oauth(user, ['field:read', 'field:write', ...extras].join(' '), [siteId], ['field:write', ...extras])
  );
  const call = (name, args, denied) => tool(client, name, args, denied);
  async function save(name, args) {
    const preview = await call(name, args);
    ok(preview.status === 'preview' && !preview.saved && !!preview.previewId, name + ' makes an explicit preview');
    const req = { ...args, apply: true, previewId: preview.previewId };
    const receipt = await call(name, req);
    assert.deepEqual(await call(name, req), receipt);
    ok(receipt.saved, name + ' can save once and replay the receipt');
    return receipt;
  }
  try {
    const coverage = await call('get_tool_coverage');
    assert.deepEqual(
      coverage.actions.map((a) => a.name).sort(),
      (await client.listTools()).tools.map((t) => t.name).sort()
    );
    await call('get_profile');
    const sites = await call('list_sites');
    ok(sites.sites.length === 1 && !sites.sites[0].hasDesign, 'only the intended place is visible');
    await call('get_site_survey', { siteId: siteA }, true);
    await call('get_site_conditions', { siteId });
    const checklist = await call('prepare_site_visit', { siteId });
    ok(checklist.missingAnswers.includes('waterSource'), 'no water supply inferred from a pin');
    const survey = () => call('get_site_survey', { siteId });
    const early = {
      siteId,
      expectedRevision: (await survey()).revision,
      answers: { goals: ['education'], productionConditions: { drainage: 'drains-well' } },
      retryKey: 'draft-survey-one',
    };
    await save('save_survey_draft', early);
    const draft = await survey();
    ok(!draft.survey && draft.draft.goals[0] === 'education', 'draft stays outside the submitted survey');
    await save('discard_survey_draft', {
      siteId,
      expectedRevision: draft.revision,
      retryKey: 'discard-survey-one',
    });
    await save('save_survey_draft', {
      ...early,
      expectedRevision: (await survey()).revision,
      retryKey: 'draft-survey-two',
    });
    const answers = {
      productionConditions: { sunlight: 'part-shade' },
      siteType: 'community',
      isCommercial: false,
      hasGutters: true,
      landPrepMethod: 'hand',
      soilCondition: 'unknown',
      waterSource: ['rainwater'],
      waterDelivery: ['drip'],
      waterStorage: ['jojo'],
      farmingPractice: 'organic',
      challenges: ['labour'],
    };
    await save('submit_site_survey', {
      siteId,
      expectedRevision: (await survey()).revision,
      answers,
      retryKey: 'save-survey-one',
    });
    assert.deepEqual((await survey()).survey.productionConditions, {
      drainage: 'drains-well',
      sunlight: 'part-shade',
    });
    const report = await call('prepare_site_report', { siteId });
    ok(
      report.surveyPresent && report.goals[0] === 'education' && report.waterSources[0] === 'rainwater',
      'reports read real submitted answers'
    );
    const catalogue = await call('get_design_catalogue');
    ok(!catalogue.infrastructure.includes('tree_other'), 'species cannot be placed through a free text item');
    const ref = db.doc('user_map_data/' + user.id + '/data/design_canvas');
    const original = JSON.parse((await ref.get()).data().designCanvasJson)[siteA];
    const xy = [
      { x: 0.1, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.9, y: 0.9 },
      { x: 0.1, y: 0.9 },
    ];
    const projected = await call('project_site_points', { siteId, points: xy });
    const source = 'Synthetic map controls, local emulator only';
    const create = { siteId, source, expectedRevision: 'new', retryKey: 'design-one' };
    await call('create_design', { ...create, siteId: siteA }, true);
    const initial = await save('create_design', create);
    const boundary = await save('draw_boundary', {
      siteId,
      source,
      expectedRevision: initial.revision,
      corners: projected.points.map(({ lonLat: [lon, lat] }) => ({ lon, lat })),
      retryKey: 'draw-one',
    });
    const added = await save('add_design_features', {
      siteId,
      source,
      expectedRevision: boundary.revision,
      retryKey: 'infrastructure-one',
      items: [
        { defId: 'shed', status: 'existing', at: { x: 0.3, y: 0.3 } },
        { defId: 'raised_bed', status: 'proposed', at: { x: 0.6, y: 0.6 } },
      ],
      zones: [
        {
          zone: 1,
          feature: 'veg_garden',
          status: 'proposed',
          points: [
            { x: 0.4, y: 0.4 },
            { x: 0.8, y: 0.4 },
            { x: 0.8, y: 0.8 },
            { x: 0.4, y: 0.8 },
          ],
        },
      ],
      lines: [
        {
          kind: 'pipe',
          status: 'proposed',
          points: [
            { x: 0.3, y: 0.3 },
            { x: 0.5, y: 0.6 },
          ],
        },
      ],
    });
    await call(
      'update_feature',
      {
        siteId,
        expectedRevision: added.revision,
        section: 'items',
        featureId: added.changed[0],
        status: 'proposed',
        retryKey: 'never-reclassify-existing',
        apply: true,
      },
      true
    );
    const moved = await save('move_proposed_items', {
      siteId,
      source,
      expectedRevision: added.revision,
      retryKey: 'move-one',
      moves: [{ itemId: added.changed[1], at: { x: 0.5, y: 0.6 } }],
    });
    const exported = await call('export_design_geojson', { siteId, expectedRevision: moved.revision });
    ok(
      exported.features.length === 5 &&
        exported.features.filter((f) => f.geometry.type === 'Polygon').length === 2,
      'geometry retained on GeoJSON export'
    );
    const tour = await call('prepare_tour_stops', {
      siteId,
      expectedRevision: moved.revision,
      featureIds: [added.changed[1], added.changed[0]],
    });
    assert.deepEqual(
      tour.stops.map((s) => s.status),
      ['proposed', 'existing']
    );
    assert.deepEqual(tour.stops[0].bounds, [0.5, 0.6, 0.5, 0.6]);
    const json = (await ref.get()).data().designCanvasJson;
    assert.deepEqual(JSON.parse(json)[siteA], original);
    execFileSync(
      process.execPath,
      ['--import', './tests/register-alias.mjs', './functions/studio-roundtrip.mjs'],
      {
        cwd: path.join(__dirname, '..'),
        input: JSON.stringify({ siteId, json, exported, catalogue }),
        stdio: ['pipe', 'inherit', 'inherit'],
      }
    );
    ok(true, 'Studio accepted the exact MCP state and round-tripped the site geometry');

    const produce = { crop: 'Fixture', quantity: 2, unit: 'crates' };
    const date = '2025-01-10T12:00:00Z';
    await save('record_harvest', { ...produce, loggedAt: date, retryKey: 'confirmed-harvest' });
    const period = { from: '2025-01-01T00:00:00Z', through: '2025-01-31T23:59:59Z' };
    ok((await call('get_harvest_summary', period)).entries === 1, 'harvest appears once');
    ok(
      !(await call('prepare_sale', { ...produce, amountCents: 2500, soldAt: date })).saved,
      'sale draft leaves book alone'
    );
    ok(
      (await call('compare_budget_to_spending', { ...period, budgetCents: 2000 })).remainingCents === 750,
      'account spending compared using whole cents'
    );
    const file = Buffer.from('%PDF-1.4\n% synthetic transport fixture\n%%EOF');
    const retryKey = 'transfer-through-mcp';
    const upload = await call('prepare_upload', {
      siteId,
      name: 'sample.pdf',
      size: file.length,
      mime: 'application/pdf',
      sha256: require('node:crypto').createHash('sha256').update(file).digest('hex'),
      retryKey,
      source: { kind: 'local_file', reference: 'fixture', authorisation: 'Isolated test data only' },
    });
    const transfer = { uploadId: upload.uploadId, base64: file.toString('base64'), retryKey };
    await call('upload_original_bytes', { ...transfer, retryKey: 'wrong-retry-key' }, true);
    await call('upload_original_bytes', transfer);
    ok(
      (await call('get_upload_status', { uploadId: upload.uploadId })).status === 'bytes_received',
      'bytes still require finish'
    );
    const attached = await call('finish_upload', { uploadId: upload.uploadId });
    ok(attached.status === 'complete', 'transported bytes verified on readback');
  } finally {
    await client.close();
  }
};
