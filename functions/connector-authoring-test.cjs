// Run through the actual OAuth transport and emulator, then through the app's
// reader in a separate process. The server must not get to grade its own output.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
module.exports = async function testAuthoring({ user, fixture, oauth, connect, tool, ok, db, readonly }) {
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
    const names = coverage.actions.map(row=>row.name);
    const staleHost = await call('get_tool_coverage', {hostTools:names.filter(n=>n!=='save_survey_draft')});
    assert.deepEqual(staleHost.missingGrantedTools,['save_survey_draft']);
    assert.equal(staleHost.connectionRef,(await call('get_connection')).connectionRef);
    assert.deepEqual((await call('get_tool_coverage',{hostTools:names})).missingGrantedTools,[]);
    await call('get_profile');
    const sites = await call('list_sites');
    ok(sites.sites.length === 1 && !sites.sites[0].hasDesign, 'only the intended place is visible');
    await call('get_site_survey', { siteId: siteA }, true);
    await call('get_site_conditions', { siteId });
    const inventory = await call('get_design_inventory',{siteId});
    ok(!inventory.hasDesign && !inventory.symbols.length && inventory.next.includes('create_design'),
      'a first plan can start without switching to Studio');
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
    const draftVisit = await call('prepare_site_visit',{siteId});
    const draftReport = await call('prepare_site_report',{siteId});
    assert.deepEqual(draftVisit.missingAnswers,draft.missing);
    assert.deepEqual(draftReport.surveyReview.pending,['goals']);
    ok(!draftReport.surveyPresent && !draftReport.goals.length && !draftVisit.checks.some(c=>c.includes('Confirm the goals')),
      'a pending answer is flagged without presenting it as final or asking twice');
    const limited=await connect(readonly);
    try {
      const limitedVisit=await tool(limited,'prepare_site_visit',{siteId});
      ok(limitedVisit.surveyReview===null && limitedVisit.missingAnswers.includes('goals') &&
        (await tool(limited,'prepare_site_report',{siteId})).surveyReview===null,'a separate read-only grant cannot infer pending answers');
    } finally { await limited.close(); }
    const liveSurvey=db.doc('user_map_data/'+user.id+'/data/surveys');
    const prior=(await liveSurvey.get()).data();
    try {
      await liveSurvey.set({surveys:{[siteId]:{siteId,hasGutters:false}}});
      const outdated=await call('prepare_site_visit',{siteId});
      ok(outdated.surveyReview.status==='stale' && outdated.missingAnswers.includes('goals'),
        'an app edit invalidates draft answers for the visit');
    } finally { if(prior)await liveSurvey.set(prior);else await liveSurvey.delete(); }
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
    await call('get_site_imagery', { siteId, source: 'registered-photo', expectedRevision: projected.revision }, true);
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
    const afterPlan=await call('prepare_site_report',{siteId});
    assert.equal(afterPlan.design.proposed,1);
    assert.equal(afterPlan.featureSummary.total.proposed,3);
    assert.equal(afterPlan.featureSummary.areas.proposed,1);
    assert.equal(afterPlan.featureSummary.lines.proposed,1);
    assert.equal(afterPlan.featureSummary.symbols.proposed,1);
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
    ok(!tour.animation, 'ordinary tour requests keep their small structured response');
    const animate={siteId,expectedRevision:moved.revision,featureIds:added.changed,animatedPlan:true};
    const animated=await call('prepare_tour_stops',animate);
    ok(animated.animation.mimeType==='image/svg+xml' && animated.animation.svg.includes('@keyframes') &&
      animated.animation.svg.includes('<polygon') && animated.animation.svg.includes('<polyline') &&
      animated.animation.loopSeconds===4*added.changed.length, 'the selected symbols, areas and path are in the animated plan');
    await call('prepare_tour_stops',{...animate,expectedRevision:added.revision},true);
    await call('prepare_tour_stops',{...animate,featureIds:Array(13).fill(added.changed[0])},true);
    const exact = await call('request_studio_maps', {siteId, expectedRevision:moved.revision, retryKey:'fixture-exact-sheets'});
    const maps = await call('get_studio_map_status', {siteId, requestId:exact.requestId});
    ok(maps.status === 'pending' && new URL(exact.studioUrl).hash === '#studioMaps=' + exact.requestId,
      'receiving a link is distinct from a device confirming a gallery write');
    const placesRef = db.doc('user_map_data/' + user.id + '/data/places');
    const places = (await placesRef.get()).data().places;
    const { bindSiteContext } = require('./lib/lib/international/site-context.js');
    const { siteId: canonical } = require('./lib/functions/src/connector/policy.js');
    const country = {version:1,siteId,countryCode:'ZA',confirmedAt:new Date().toISOString(),
      provenance:'grower-confirmed',jurisdictionReference:null,agriculturalRegionReference:null};
    await placesRef.update({places:places.map(p => canonical(p) === siteId
      ? {...p,siteCountryContext:bindSiteContext(country,p)} : p)});
    try {
      const offer = await call('prepare_crop_proposal', {siteId, expectedRevision:moved.revision, retryKey:'fixture-planting',
        calendar:'summer',rows:[{bedId:added.changed[1],cropKey:'tomatoes',sowMonth:9,areaFraction:1}]});
      const status = await call('get_crop_proposal_status', {siteId,requestId:offer.requestId});
      ok(status.status === 'pending' && status.savedRows === 0, 'only a device can confirm a new sowing');
    } finally { await placesRef.update({places}); }
    const originalFile = await call('import_chat_file', {siteId, retryKey:'fixture-chat-pdf',
      file:{file_id:'synthetic-emulator-pdf',download_url:'https://files.openai.com/synthetic-emulator-pdf',file_name:'fixture.pdf'},
      expectedSha256:require('node:crypto').createHash('sha256').update('%PDF-1.4\n% Synthetic MCP import\n%%EOF').digest('hex')});
    ok(originalFile.status === 'complete' && originalFile.assetId, 'the authenticated endpoint stored the exact fixture');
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
    {
      const draft = JSON.parse(json)[siteId];
      const area = draft.zones.find(z=>z.feature==='veg_garden'), pipe = draft.lines.find(l=>l.kind==='pipe');
      const traces = [
        {section:'zones',featureId:area.id,points:[{x:0.35,y:0.36},{x:0.85,y:0.36},{x:0.85,y:0.75},{x:0.35,y:0.75}]},
        {section:'lines',featureId:pipe.id,points:[{x:0.3,y:0.3},{x:0.6,y:0.3},{x:0.6,y:0.6}]},
      ];
      const proposal={siteId,source,retryKey:'reroute-proposals',expectedRevision:moved.revision,includeDrawing:true,traces};
      const reshape='reshape_proposed_features';

      const before = await call('export_design_drawing',{siteId,expectedRevision:moved.revision});
      const trial=await call(reshape,proposal);
      ok(trial.status==='preview'&&!trial.saved&&trial.drawing.includes('<svg')&&trial.drawing!==before.svg,
        'the proposed area and pipe can be inspected before saving');
      if (process.env.CONNECTOR_PREVIEW_DIR && process.env.FIRESTORE_EMULATOR_HOST) {
        const fs=require('node:fs');
        const picker=await call('export_design_drawing',{siteId,expectedRevision:moved.revision,format:'picker'});
        fs.writeFileSync(path.join(process.env.CONNECTOR_PREVIEW_DIR,'paths.html'),picker.html);
        fs.writeFileSync(path.join(process.env.CONNECTOR_PREVIEW_DIR,'before.svg'),before.svg);
        fs.writeFileSync(path.join(process.env.CONNECTOR_PREVIEW_DIR,'after.svg'),trial.drawing);
      }
      const deny = edits=>call(reshape,{...proposal,traces:edits},true);
      await deny([...traces,traces[1]]);
      await deny([{...traces[0],featureId:boundary.changed[0]}]);
      await deny([{...traces[0],points:traces[1].points.slice(0,2)}]);
      await deny([{...traces[0],points:[xy[0],xy[2],xy[1],xy[3]]}]);
      await deny([{...traces[1],points:[xy[0],xy[0]]}]);
      await deny([{...traces[1],points:[{x:-1,y:0},xy[1]]}]);
      await call(reshape,{...proposal,apply:true,directDesignRevision:0},true);
      await call(reshape,{...proposal,traces:traces.slice(0,1),apply:true,previewId:trial.previewId},true);
      assert.equal((await ref.get()).data().designCanvasJson,json,'trials and refused redraws never modify geometry');
      const result = await save(reshape,proposal);
      const revised = JSON.parse((await ref.get()).data().designCanvasJson);
      assert.equal(revised[siteId].rev,draft.rev+1);
      const expected=JSON.parse(json);
      for(const trace of traces) expected[siteId][trace.section].find(r=>r.id===trace.featureId).points=trace.points.map(p=>[p.x,p.y]);
      Object.assign(expected[siteId],{rev:draft.rev+1,updatedAt:revised[siteId].updatedAt});
      assert.deepEqual(revised,expected,'only requested vertices and revision metadata changed across the whole store');
      const after=await call('export_design_drawing',{siteId,expectedRevision:result.revision});
      assert.equal(after.svg,trial.drawing,'the reviewed drawing matches the saved drawing');
      await call(reshape,{...proposal,retryKey:'old-redraw-revision'},true);
      await call(reshape,{...proposal,retryKey:'same-redraw-shapes',expectedRevision:result.revision},true);
    }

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
