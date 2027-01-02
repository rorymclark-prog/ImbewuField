const assert = require('node:assert/strict');

module.exports = async function accessTests({
  users,
  actor = 'connector-a',
  fixture,
  request,
  oauth,
  connect,
  tool,
  ok,
  readonly,
  db,
}) {
  const user = users[actor];
  const post = async (path, body, expected = 200, as = user) => {
    const { res, value } = await request('/' + path, body, as.idToken);
    assert.equal(res.status, expected, path + ' ' + JSON.stringify(value?.error));
    return value;
  };
  const gardens = ['field:create', 'field:write', 'field:design', 'field:survey'];
  const full = await oauth(user, null, [], gardens, { mode: 'all' });
  assert.ok(full.access_token);
  const c = await connect(full),
    viewer = await connect(readonly);
  try {
    const me = await tool(c, 'get_profile');
    assert.equal(me.id, user.id);
    assert.ok(!(await c.listTools()).tools.some((t) => t.name === 'set_ai_map_kill_switch'));
    const coverage = await tool(c, 'get_connection');
    assert.deepEqual(coverage.scopes, ['field:read', ...gardens]);
    ok(
      coverage.accessMode === 'all' && !coverage.scopes.includes('field:records'),
      'full access is explicit and garden-only'
    );
    assert.ok(coverage.canEditDesign && coverage.canAttachFiles && coverage.fullGardenAccess);
    const viewerAccess = await tool(viewer, 'get_connection');
    assert.ok(!viewerAccess.canEditDesign && !viewerAccess.canAttachFiles && !viewerAccess.fullGardenAccess);
    assert.notEqual(coverage.manageAccessUrl, viewerAccess.manageAccessUrl);
    const visible = (await viewer.listTools()).tools.map(t => t.name);
    const guide = await tool(viewer, 'get_tool_coverage', {
      workflow: 'all', hostTools: visible.filter(n => n !== 'get_site_conditions')
    });
    // A client with no installed skill should still discover the same routes,
    // even on a read-only grant. Never recommend an invisible workflow.
    const first = viewer.getInstructions().slice(0, 480);
    assert.ok(first.includes(viewerAccess.fieldGuide.skill) && first.includes('get_tool_coverage'));
    assert.match(first, /list_sites for garden work only/);
    assert.match(viewerAccess.fieldGuide.audience, /published-only/);
    assert.match(viewerAccess.fieldGuide.research, /without private details/);
    // Guidance follows the role. A grower is never sent to another role's reports.
    const visits = guide.workflows.find(row => row.task === 'visit-report');
    if (actor === 'connector-mentor') assert.match(visits.limit, /never infer who/i);
    else assert.equal(visits, undefined);
    for (const task of ['organisation', 'funder'])
      assert.ok(!guide.workflows.some(row => row.task === task), task);
    assert.ok(viewerAccess.fieldGuide.workflows.includes('whole-site-plan'));
    for (const key of viewerAccess.fieldGuide.workflows)
      assert.ok(guide.workflows.some(row => row.task === key));
    assert.deepEqual(viewerAccess.fieldGuide, coverage.fieldGuide);
    const whole = guide.workflows.find(row => row.task === 'whole-site-plan');
    for (const name of whole.fieldGuide.evidence)
      assert.ok(whole.steps.some(step => step.name === name && step.scope === 'field:read'));
    assert.equal(whole.steps.find(step => step.name === 'get_site_conditions').state, 'missing-from-host');
    assert.equal(guide.workflows.find(row => row.task === 'design').fieldGuide, undefined);
    // A guide that omits an app-only step could suggest bypassing the device.
    const manual = require('node:fs').readFileSync(require('node:path').join(__dirname,
      '../plugins/imbewu-field/skills/field-work/references/decisions.md'), 'utf8');
    const index = manual.split('## Extension visit')[0].split('## Choose a workflow')[1];
    const topics = new Set(index.match(/[a-z]+(?:-[a-z]+)*/g));
    for (const {task} of guide.workflows) assert.ok(topics.has(task), 'Missing workflow in guide: ' + task);
    const steps = guide.workflows.flatMap(g => g.steps);
    const action = name => steps.find(s => s.name === name);
    assert.deepEqual([...new Set(steps.map(a => a.name))].sort(), [...visible].sort());
    assert.equal(action('get_site_conditions').state, 'missing-from-host');
    assert.equal(action('move_proposed_items').state, 'needs-permission');
    assert.equal(action('get_design').state, 'scope-and-host-present');
    const testGuide = guide.workflows.find(g => g.task === 'workflow-tests');
    assert.equal(testGuide.appOnly, false);
    assert.equal(testGuide.steps.find(s => s.name === 'get_workflow_tests').state, 'scope-and-host-present');
    assert.equal(testGuide.steps.find(s => s.name === 'log_workflow_test').state, 'needs-permission');
    assert.equal(guide.workflows.find(g => g.task === 'access').appUrl, viewerAccess.manageAccessUrl);
    // Owners can share a dated copy. The device book still needs the app.
    for (const [task, name] of [['journal','get_shared_journal'],['crop-plan','get_shared_crop_plan']]) {
      const row = guide.workflows.find(g=>g.task===task);
      assert.equal(row.appOnly,false);
      assert.deepEqual(row.steps,[{name,scope:'field:read',hostVisible:true,state:'scope-and-host-present'}]);
      assert.match(row.limit,/device/);
    }
    assert.ok(guide.workflows.find(g=>g.task==='exchange').appOnly);
    assert.equal(guide.workflows.some(g => g.task === 'operator'), false);
    const noHost = await tool(c, 'get_tool_coverage', {workflow:'move-tree'});
    assert.deepEqual(noHost.workflows.map(g => g.task), ['move-tree']);
    assert.ok(noHost.workflows[0].steps.every(s => s.hostVisible === null && s.state === 'host-unchecked'));
    await tool(c, 'get_tool_coverage', {workflow:'made-up'}, true);
    assert.equal(new URL(viewerAccess.manageAccessUrl).searchParams.get('assistant'), viewerAccess.connectionRef);
    const connections = (await post('account')).connections;
    const grantId = (ref) => connections.find((t) => t.id.slice(0, 8) === ref).id;
    const id = grantId(coverage.connectionRef);
    const viewerId = grantId((await tool(viewer, 'get_connection')).connectionRef);
    const brief = { name: 'Future garden', goals: 'Test connection', pin: { lat: -30.8, lon: 30.3 } };
    const preview = await tool(c, 'prepare_new_site', brief);
    ok(preview.availableAfterSave, 'the preview explains future access');
    const saved = await tool(c, 'create_site', {
      ...brief,
      previewId: preview.previewId,
      apply: true,
      retryKey: 'future-site-only',
    });
    const siteId = saved.siteId;
    const ids = async (client) => (await tool(client, 'list_sites')).sites.map((s) => s.id);
    ok(saved.connected && (await ids(c)).includes(siteId), 'a new site is available in the same MCP session');
    await tool(viewer, 'get_site', { siteId }, true);
    const photos = async () => (await tool(c, 'prepare_site_visit', {siteId})).designerChecklist.photos;
    assert.equal((await photos()).first, 'offer-if-useful');
    const creation = {
      siteId,
      expectedRevision: 'new',
      source: 'Illustrative sketch from a synthetic test drawing',
      retryKey: 'new-site-drawing',
      items: [
        { defId: 'shade_house', status: 'existing', at: { x: 0.5, y: 0.5 } },
        { defId: 'other_water', status: 'existing', at: { x: 0.7, y: 0.5 } },
      ],
      zones: [
        {
          feature: 'veg_garden',
          zone: 1,
          status: 'proposed',
          points: [
            { x: 0.46, y: 0.45 },
            { x: 0.54, y: 0.45 },
            { x: 0.54, y: 0.55 },
            { x: 0.46, y: 0.55 },
          ],
        },
      ],
      lines: [
        {
          kind: 'bedpath',
          status: 'proposed',
          points: [
            { x: 0.46, y: 0.5 },
            { x: 0.54, y: 0.5 },
          ],
        },
      ],
    };
    const draft = await tool(c, 'create_design', creation);
    await tool(c, 'create_design', { ...creation, previewId: draft.previewId, apply: true });
    ok((await tool(c, 'get_design', { siteId })).rev === 1, 'new garden is editable immediately');
    // Test history follows the owner's garden permissions across assistant
    // connections. The second connection can discover this garden only later.
    const trial = {siteId, workflow:'design', tool:'get_design', outcome:'passed', issue:'none',
      userRequested:true, retryKey:'review-design-result'};
    const history = (client, denied=false) => tool(client,'get_workflow_tests',{siteId},denied);
    assert.equal((await tool(c,'log_workflow_test',trial)).status,'preview');
    assert.equal((await history(c)).count,0);
    const confirmed = {...trial,apply:true};
    const receipt = await tool(c,'log_workflow_test',confirmed);
    assert.equal(receipt.status,'saved');
    assert.equal((await tool(c,'log_workflow_test',confirmed)).replayed,true);
    assert.deepEqual((await history(c)).tests,[receipt.test]);
    await history(viewer,true);
    const beforeFit = await tool(c, 'get_design', { siteId });
    const bytes = require('node:fs').readFileSync(process.env.CONNECTOR_TEST_ORIGINAL);
    const transfer = await tool(c, 'prepare_upload', {
      siteId,
      retryKey: 'sketch-image',
      name: 'reference.jpg',
      mime: 'image/jpeg',
      size: bytes.length,
      sha256: require('node:crypto').createHash('sha256').update(bytes).digest('hex'),
      source: {
        kind: 'local_file',
        reference: 'Local emulator setup',
        authorisation: 'Same authorised bounded original as the connector photograph test.',
      },
    });
    assert.ok(
      (
        await fetch(transfer.uploadUrl, {
          method: 'PUT',
          body: bytes,
          headers: { 'Content-Type': 'application/octet-stream' },
        })
      ).ok
    );
    const image = await tool(c, 'finish_upload', { uploadId: transfer.uploadId });
    // A phone browser signs in as the grower. A new chat can then find the
    // file through its own grant without sharing the grower's login token.
    const pdf = Buffer.from('%PDF-1.4\n% synthetic field sheet\n%%EOF');
    const checksum = (data) => require('node:crypto').createHash('sha256').update(data).digest('hex');
    const device = async (data, mime, status, token = user.idToken, digest = checksum(data)) => {
      const result = await fetch('http://127.0.0.1:5101/device-original', {
        method: 'POST',
        headers: {
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
          'Content-Type': 'application/octet-stream',
          'X-Garden-Site': siteId,
          'X-Original-Name': encodeURIComponent(mime === 'application/pdf' ? 'Crèche notes.pdf' : 'Before.jpg'),
          'X-Original-Type': mime,
          'X-Original-Sha256': digest,
        },
        body: data,
      });
      const receipt = await result.json();
      assert.equal(result.status, status, receipt.error);
      return receipt;
    };
    await device(pdf, 'application/pdf', 401, '');
    await device(pdf, 'application/pdf', 404, users['connector-b'].idToken);
    await device(pdf, 'application/pdf', 422, user.idToken, '0'.repeat(64));
    await device(pdf, 'image/jpeg', 422);
    ok((await tool(c, 'list_attachments', {siteId})).assets.length === 1,
      'a failed device transfer creates no record');
    assert.equal((await photos()).first, 'review-existing');
    const same = await device(bytes, 'image/jpeg', 200);
    ok(same.deduplicated && same.assetId === image.assetId, 'the phone and MCP share one verified original');
    const sheet = await device(pdf, 'application/pdf', 200);
    ok(!sheet.deduplicated && sheet.status === 'complete' && sheet.siteId === siteId &&
      sheet.size === pdf.length && sheet.sha256 === checksum(pdf), 'the owner gets a verifiable receipt');
    ok((await device(pdf, 'application/pdf', 200)).deduplicated, 'retrying after a connection loss is safe');
    await tool(viewer, 'get_attachment', { assetId: sheet.assetId }, true);

    const reg = await tool(c, 'prepare_photo_registration', {
      siteId,
      assetId: image.assetId,
      expectedRevision: beforeFit.revision,
      retryKey: 'sketch-registration',
      note: 'Synthetic controls on a test image.',
      controls: [
        { source: [0, 0], target: [0, 0] },
        { source: [4000, 0], target: [960, 0] },
        { source: [0, 3000], target: [0, 640] },
      ],
    });
    const symbols = (await tool(c, 'get_design', { siteId, section: 'items' })).features;
    const anchors = [
      { itemId: symbols[0].id, pixel: [2000, 1500] },
      { itemId: symbols[1].id, pixel: [2000, 2400] },
    ];
    const fit = {
      siteId,
      anchors,
      registrationId: reg.id,
      expectedRevision: beforeFit.revision,
      source: 'Aligned to a synthetic pair of observed symbol centres',
      retryKey: 'sketch-fit-one',
    };
    const align = 'align_illustrative_design';
    await tool(viewer, align, fit, true);
    await tool(c, align, { ...fit, siteId: fixture.siteA }, true);
    await tool(c, align, { ...fit, registrationId: 'a'.repeat(64) }, true);
    await tool(c, align, { ...fit, anchors: [anchors[0], anchors[0]] }, true);
    await tool(c, align, { ...fit, anchors: [anchors[0], { ...anchors[1], pixel: [4000, 2900] }] }, true);
    await tool(c, align, { ...fit, anchors: [{ ...anchors[0], pixel: [0, 0] }, anchors[1]] }, true);
    const reopened = await connect(full);
    let result;
    try {
      const currentSites = await tool(reopened, 'list_sites');
      assert.ok(currentSites.sites.some((row) => row.id === siteId));
      const files = await tool(reopened, 'list_attachments', {siteId});
      ok(files.assets.length === 2 && files.deviceUploadUrl.endsWith(
        '/connect/imbewu?site=' + encodeURIComponent(siteId) + '#originals'),
        'the assistant can send the grower to the same garden on any device');
      const original = await tool(reopened, 'get_attachment', {assetId:sheet.assetId});
      ok(original.siteId === siteId && original.name === 'Crèche notes.pdf' && original.sha256 === checksum(pdf),
        'a fresh conversation can verify a device upload');
      const photos = await tool(reopened, 'list_photo_registrations', { siteId });
      assert.ok(photos.registrations.some((row) => row.id === reg.id));
      result = await tool(reopened, align, fit);
    } finally {
      await reopened.close();
    }
    assert.ok(result.existingGeometryMoved && !result.saved && result.changes.length === 4);
    assert.ok(
      Math.abs(result.alignment.clockwiseDegrees - 90) < 1e-8 && Math.abs(result.alignment.scale - 1) < 1e-8
    );
    assert.ok(Math.abs(result.changes.find((ch) => ch.id === anchors[1].itemId).after.y - 0.8) < 1e-8);
    assert.ok(
      result.changes.every(
        (ch) => ch.sourceNote.includes(creation.source) && ch.sourceNote.includes(fit.source)
      )
    );
    const path = result.changes.find((ch) => ch.after.points?.length === 2).after.points;
    assert.ok(path.every(([x]) => Math.abs(x - 0.5) < 1e-8) && Math.abs(path[1][1] - 0.56) < 1e-8);
    const allow = { ...fit, previewId: result.previewId, apply: true };
    await tool(c, align, { ...allow, anchors: [anchors[1], anchors[0]] }, true);
    assert.equal((await tool(c, 'get_design', { siteId })).revision, beforeFit.revision);
    const applied = await tool(c, align, allow);
    const reread = await tool(c, 'get_design', { siteId, section: 'items' });
    assert.ok(
      reread.features.every(
        (row) => row.sourceNote.includes(creation.source) && row.sourceNote.includes(fit.source)
      )
    );
    assert.deepEqual(await tool(c, align, allow), applied);
    assert.equal((await tool(c, 'get_design', { siteId })).revision, applied.revision);
    await tool(c, align, { ...fit, retryKey: 'another-fit', expectedRevision: applied.revision }, true);
    ok(
      applied.rev === 2,
      'first diagram aligns once with approved rotation, no clipping or change on preview'
    );
    // A real MCP client must be able to do the entire job with its own grant.
    const options = await tool(c, 'get_design_catalogue', { siteId });
    assert.ok(options.lines.includes('windbreak'));
    assert.ok(options.trees.some(t => t.name && t.tip));
    assert.ok(!options.trees.some(t => ['tree_other', 'tree_guava', 'tree_basin'].includes(t.defId)));
    await tool(c, 'get_site_conditions', { siteId });
    const checkpointName = 'Aligned layout & access';
    const checkpointArgs = {siteId,name:checkpointName,expectedRevision:applied.revision,retryKey:'before-planting'};
    const checkpointPreview = await tool(c,'save_design_version',checkpointArgs);
    const checkpoint = await tool(c,'save_design_version',{...checkpointArgs,apply:true,previewId:checkpointPreview.previewId});
    assert.equal(checkpoint.revision,applied.revision);
    const mapArgs = { siteId, versionId:checkpoint.versionId, expectedRevision:checkpoint.revision,
      format:'map', sheet:'whole', registrationId:reg.id };
    const exportTool = 'export_design_drawing';
    // Compare the map pixels alone. A changed header or key would otherwise
    // disguise an exporter silently rendering the working copy twice.
    const picture = async args => {
      const result = await c.callTool({name:exportTool,arguments:args});
      assert.ok(!result.isError);
      const photo = result.content.find(block=>block.type==='image' && block.mimeType==='image/jpeg');
      assert.ok(photo,'the MCP client should receive a JPEG, not just map metadata');
      return require('sharp')(Buffer.from(photo.data,'base64'))
        .extract({left:32,top:112,width:920,height:832}).raw().toBuffer();
    };
    const beforePlanting = await picture(mapArgs);
    const rowPlan = { siteId, expectedRevision: applied.revision, source: 'Illustrative planting test',
      retryKey: 'garden-planting',
      trees: [{ defId: options.trees[0].defId, at: { x: 0.26, y: 0.22 } }],
      lines: [{ kind: 'windbreak', status: 'proposed', points: [{ x: 0.1, y: 0.22 }, { x: 0.4, y: 0.22 }] }] };
    for (const extra of [{defId:'tree_guava'}, {defId:'tree_other'}, {speciesId:'untrusted'}, {status:'existing'}])
      await tool(c, 'add_design_features', {...rowPlan, trees:[{...rowPlan.trees[0], ...extra}]}, true);
    const layout = await tool(c, 'add_design_features', rowPlan);
    assert.equal(layout.changes.length, 2);
    const planted = await tool(c, 'add_design_features', {...rowPlan, previewId:layout.previewId, apply:true});
    const treeId = layout.changes.find(ch => ch.defId).id;
    // The historical comparison must still show the original design after
    // planting has changed the working one. Never restore just to export.
    const overlay = await tool(c, exportTool, mapArgs);
    assert.equal(overlay.versionId,checkpoint.versionId);
    assert.equal(overlay.versionName,checkpointName);
    assert.equal(overlay.revision,applied.revision);
    assert.equal(overlay.registrationId,reg.id);
    assert.equal(overlay.sourceSha256,image.sha256);
    assert.equal(overlay.count,4);
    assert.equal(overlay.saved,false);
    assert.equal(overlay.mime,'image/jpeg');
    const working = await tool(c,exportTool,{...mapArgs,versionId:undefined,expectedRevision:planted.revision});
    assert.equal(working.count,6);
    assert.equal(working.versionId,undefined);
    assert.equal(working.sourceSha256,overlay.sourceSha256);
    assert.ok(beforePlanting.equals(await picture(mapArgs)),'a named map keeps the same drawing after a working edit');
    assert.ok(!beforePlanting.equals(await picture({...mapArgs,versionId:undefined,expectedRevision:planted.revision})),
      'the latest windbreak should be visible on the working map only');
    const sector = await tool(c,exportTool,{...mapArgs,sheet:'sector'});
    assert.equal(sector.versionId,checkpoint.versionId);
    assert.equal(sector.sourceSha256,overlay.sourceSha256);
    await tool(c,exportTool,{...mapArgs,expectedRevision:planted.revision},true);
    await tool(c,exportTool,{...mapArgs,registrationId:'a'.repeat(64)},true);
    await tool(c,exportTool,{...mapArgs,siteId:fixture.siteA},true);
    await tool(viewer,exportTool,mapArgs,true);
    if (actor === 'connector-a') {
      const other = await tool(c,'list_photo_registrations',{siteId:fixture.siteA});
      assert.ok(other.registrations.length);
      await tool(c,exportTool,{...mapArgs,registrationId:other.registrations[0].id},true);
    }
    assert.equal((await tool(c,'get_design',{siteId})).revision,planted.revision);
    const centres = await tool(c,'get_design',{siteId,section:'positions'});
    const fixed = centres.features.find(row => row.defId === 'shade_house');
    const plannedCentre = centres.features.find(row => row.itemId === treeId);
    assert.ok(centres.canEditDesign && plannedCentre.eligibleForMove && !fixed.eligibleForMove);
    const relative = { siteId, expectedRevision:planted.revision, anchorId:fixed.itemId,
      toward:{itemId:treeId,percentages:[25,50]} };
    const comparison = await tool(c,'compare_garden_layouts',relative);
    assert.equal(comparison.saved,false);
    assert.deepEqual(comparison.layouts.map(l=>l.differences[0].changeToReferencePercent),[-25,-50]);
    const half = comparison.layouts[1].differences[0].to;
    for (const axis of ['x','y']) assert.ok(Math.abs(half[axis] - (fixed[axis]+plannedCentre[axis])/2) < 1e-12);
    const draftMove = await tool(c,'move_proposed_items',{siteId,expectedRevision:planted.revision,
      moves:[{itemId:treeId,at:half}],source:'Halfway towards the shade house',retryKey:'spoken-halfway'});
    assert.deepEqual(draftMove.changes[0].after,half);
    assert.equal((await tool(c,'get_design',{siteId})).revision,planted.revision);
    for(const override of [{anchorId:treeId},{anchorId:'unknown'},{anchorId:undefined},
      {toward:{itemId:fixed.itemId,percentages:[50]},anchorId:treeId},
      {toward:{itemId:treeId,percentages:[0]}},{toward:{itemId:treeId,percentages:[100]}},
      {options:[{moves:[{itemId:treeId,x:0.1,y:0.1}]}]}])
      await tool(c,'compare_garden_layouts',{...relative,...override},true);
    ok(true,'a spoken fraction gives the exact reviewed centre and cannot move an existing item or write on preview');
    const target = { x: 0.36, y: 0.22 };
    const movement = {siteId, expectedRevision:planted.revision, retryKey:'tree-move-1',
      moves:[{itemId:treeId, at:target}], source:'Reviewed new position'};
    await tool(viewer, 'move_proposed_items', movement, true);
    const reviewed = await tool(c, 'move_proposed_items', movement);
    assert.deepEqual(reviewed.changes[0].before, rowPlan.trees[0].at);
    assert.deepEqual(reviewed.changes[0].after, target);
    const approvedMove = {...movement, previewId:reviewed.previewId, apply:true};
    await tool(c, 'move_proposed_items', {...approvedMove, moves:[{itemId:treeId, at:{...target,y:0.31}}]}, true);
    assert.equal((await tool(c,'get_design',{siteId})).revision, planted.revision);
    const moved = await tool(c, 'move_proposed_items', approvedMove);
    await tool(c,'compare_garden_layouts',relative,true);
    assert.deepEqual(await tool(c,'move_proposed_items',approvedMove), moved);
    const freshChat = await connect(full);
    try {
      const currentPlan = await tool(freshChat,'get_design',{siteId,section:'items'});
      assert.equal(currentPlan.revision, moved.revision);
      const item = currentPlan.features.find(row => row.id === treeId);
      assert.deepEqual(item, {...layout.changes.find(row => row.id === treeId), ...target});
      const geometry = await tool(freshChat,'export_design_geojson',{siteId,expectedRevision:moved.revision});
      const projection = await tool(freshChat,'project_site_points',{siteId,points:[target]});
      assert.deepEqual(geometry.features.find(row=>row.id === treeId).geometry.coordinates, projection.points[0].lonLat);
      assert.ok(geometry.features.some(row=>row.properties.kind === 'windbreak' && row.geometry.type === 'LineString'));
      await tool(freshChat,'export_design_geojson',{siteId,expectedRevision:planted.revision},true);
      ok(true,'proposed tree and windbreak persist in a fresh client and export at the reviewed coordinates');
    } finally { await freshChat.close(); }
    const doc = db.doc('user_map_data/' + user.id + '/data/places');
    const current = (await doc.get()).data();
    const direct = { ...current.places[0], id: 'app-only', lat: -29.001, lon: 30.0001, name: 'App fixture' };
    await doc.update({ places: [...current.places, direct] });
    const fromApp = 'site:-29.00100,30.00010';
    ok((await ids(c)).includes(fromApp), 'a garden saved by the app joins the same session');
    const project = await post('garden-project', {
      name: 'Test group',
      expectedRevision: 0,
      siteIds: [fixture.siteA],
    });
    const change = {
      id,
      access: { mode: 'project', projectId: project.id, projectRevision: project.revision },
      siteIds: [],
      expectedRevision: 0,
    };
    await post('connection-sites', change, 403, users['connector-ngo']);
    await post('connection-sites', { ...change, scopes: ['field:costs'] }, 400);
    await post('connection-sites', { ...change, access: { mode: 'organisation' } }, 400);
    await post('connection-sites', { ...change, siteIds: [siteId] }, 400);
    await post(
      'garden-project',
      { projectId: project.id, name: project.name, expectedRevision: 1, siteIds: [] },
      403,
      users['connector-ngo']
    );
    await post('connection-sites', change);
    assert.deepEqual(await ids(c), [fixture.siteA]);
    const projectGrant = await tool(c, 'get_connection');
    assert.ok(projectGrant.canEditDesign && projectGrant.canAttachFiles && !projectGrant.fullGardenAccess);
    await post('connection-sites', change, 409);
    await tool(c, 'get_site', { siteId }, true);
    const plan = await tool(c, 'get_site_survey', { siteId: fixture.siteA });
    const partial = {
      siteId: fixture.siteA,
      answers: { goals: ['education'] },
      expectedRevision: plan.revision,
      retryKey: 'removed-garden',
    };
    const work = await tool(c, 'save_survey_draft', partial);
    const update = {
      projectId: project.id,
      name: project.name,
      expectedRevision: 1,
      siteIds: [siteId, fromApp],
    };
    await post('garden-project', { ...update, siteIds: ['site:-1.11111,1.11111'] }, 403);
    await post('garden-project', update);
    await post('garden-project', update, 409);
    await post('connection-sites', { ...change, expectedRevision: 1 }, 409);
    await tool(c, 'save_survey_draft', { ...partial, apply: true, previewId: work.previewId }, true);
    assert.deepEqual((await ids(c)).sort(), [siteId, fromApp].sort());
    ok(
      (await tool(c, 'get_tool_coverage')).selectedSites === 2,
      'project membership follows changes without new tokens'
    );
    const selected = { id, access: { mode: 'selected' }, siteIds: [fromApp], expectedRevision: 1 };
    await post('connection-sites', selected);
    assert.deepEqual(await ids(c), [fromApp]);
    await history(c,true);
    await tool(c,'log_workflow_test',confirmed,true);
    assert.equal((await tool(c,'get_workflow_tests',{siteId:fromApp})).count,0);
    await post('connection-sites', {
      id: viewerId,
      access: { mode: 'all' },
      siteIds: [],
      expectedRevision: 0,
    });
    assert.deepEqual((await tool(viewer, 'get_connection')).scopes, ['field:read']);
    await tool(viewer, 'create_design', { ...creation, siteId: fromApp }, true);
    assert.deepEqual((await history(viewer)).tests,[receipt.test]);
    await tool(viewer,'log_workflow_test',{...confirmed,retryKey:'reader-trial'},true);
    ok(
      (await ids(viewer)).includes(siteId),
      'changing garden visibility cannot turn a read token into a writer'
    );
    await post('connection-sites', { id, access: { mode: 'all' }, siteIds: [], expectedRevision: 2 });
    const narrow = (await tool(c, 'get_connection')).scopes;
    assert.deepEqual(narrow, coverage.scopes);
    await tool(
      c,
      'get_spending_summary',
      { from: '2025-01-01T00:00:00Z', through: '2025-02-01T00:00:00Z' },
      true
    );
    await tool(c, 'get_site', { siteId: 'site:-1.11111,1.11111' }, true);

    const toggle = (id, expectedRevision, action) => ({ id, expectedRevision, action });
    const pause = toggle(id, 3, 'pause');
    await post('garden-access', pause, 403, users['connector-ngo']);
    await post('garden-access', { ...pause, scopes: ['field:costs'] }, 400);
    await post('garden-access', { ...pause, action: 'admin' }, 400);
    await post('garden-access', { ...pause, expectedRevision: 1 }, 409);
    const before = await tool(c, 'get_connection');
    const proposed = { name: 'Not saved', goals: 'Switch protection', pin: { lat: -30.801, lon: 30.3 } };
    const pending = await tool(c, 'prepare_new_site', proposed);
    ok((await post('garden-access', pause)).status === 'paused', 'owner pauses all garden edits');
    await post('garden-access', pause, 409);
    const paused = await tool(c, 'get_connection');
    assert.ok(!paused.canEditDesign && !paused.canAttachFiles && !paused.fullGardenAccess);
    assert.deepEqual(paused.scopes, ['field:read']);
    const pauseGuide = await tool(c, 'get_tool_coverage', { workflow:'windbreak', hostTools:visible });
    assert.equal(pauseGuide.workflows[0].steps.find(s=>s.name==='add_design_features').state, 'paused');
    assert.equal(pauseGuide.workflows[0].steps.find(s=>s.name==='get_design').state, 'scope-and-host-present');
    assert.deepEqual((await history(c)).tests,[receipt.test]);
    await tool(c,'log_workflow_test',{...confirmed,retryKey:'paused-trial'},true);
    assert.deepEqual(paused.siteIds, before.siteIds);
    assert.equal(paused.expiresAt, before.expiresAt);
    const stopped = await tool(
      c,
      'create_site',
      {
        ...proposed,
        previewId: pending.previewId,
        apply: true,
        retryKey: 'before-pause',
      },
      true
    );
    assert.match(stopped.message, /editing is off/);
    const snapshot = await tool(c, 'get_tool_coverage');
    for (const name of [
      'create_site',
      'create_design',
      'align_illustrative_design',
      'prepare_upload',
      'save_survey_draft',
      'update_site_notes',
    ]) {
      ok(
        snapshot.actions.find((a) => a.name === name)?.scopeGranted === false,
        name + ' blocked while paused'
      );
    }
    await tool(c, 'save_survey_draft', { ...partial, apply: true, previewId: work.previewId }, true);
    await tool(c, 'create_design', { ...creation, siteId: fromApp }, true);
    await post('connection-sites', { ...selected, expectedRevision: 4 });
    assert.deepEqual((await tool(c, 'get_connection')).scopes, ['field:read']);
    ok(
      (await post('garden-access', toggle(id, 5, 'enable'))).status === 'enabled',
      'approved owner can resume without a different token'
    );
    assert.deepEqual((await tool(c, 'get_connection')).scopes, before.scopes);
    assert.deepEqual((await ids(c)).sort(), before.siteIds.slice().sort());
    await post('garden-access', toggle(id, 6, 'pause'));
    assert.deepEqual(await ids(c), [fromApp]);
    await post('garden-access', toggle(id, 7, 'enable'));
    await tool(c, 'create_design', { ...creation, siteId: fromApp, retryKey: 'switch-restored' });
    const limited = toggle(viewerId, 1, 'enable');
    const asking = await post('garden-access', limited);
    ok(asking.status === 'approval', 'limited grant can request consent without changing its OAuth scope');
    const handshake = {
      jsonrpc: '2.0',
      id: 41,
      method: 'tools/call',
      params: { name: 'get_connection', arguments: {} },
    };
    const challenge = await request('/mcp', handshake, readonly.access_token);
    assert.equal(challenge.res.status, 403);
    const header = challenge.res.headers.get('www-authenticate');
    assert.match(header, /error="insufficient_scope"/);
    assert.deepEqual(header.match(/scope="([^"]+)"/)[1].split(' '), ['field:read', ...gardens]);
    assert.deepEqual((await tool(viewer, 'get_connection')).scopes, ['field:read']);
    await tool(viewer, 'create_design', { ...creation, siteId: fromApp }, true);
    await post('garden-access', toggle(viewerId, 2, 'enable'));
    await post('garden-access', toggle(viewerId, 3, 'cancel'));
    assert.deepEqual((await tool(viewer, 'get_connection')).scopes, ['field:read']);
    await post('garden-access', toggle(viewerId, 4, 'enable'));
    await db
      .collection('assistant_grants')
      .doc(viewerId)
      .update({ upgradeUntil: Date.now() - 1 });
    assert.deepEqual((await tool(viewer, 'get_connection')).scopes, ['field:read']);
    ok(
      (await tool(c, 'get_connection')).accessMode === 'all',
      'cancelling or timing out never changes another grant'
    );
    // Opting in is a separate owner's decision. Full OAuth access alone
    // must keep the original behaviour, even if a client guesses a revision.
    const instruction = {...movement,expectedRevision:moved.revision,apply:true,
      retryKey:'design-instruction',moves:[{itemId:treeId,at:half}]};
    assert.equal((await tool(c,'get_connection')).directDesignRevision,null);
    await tool(c,'move_proposed_items',{...instruction,directDesignRevision:8},true);
    await post('garden-access', toggle(viewerId,5,'direct-on'),403);
    await post('garden-access', toggle(id,8,'direct-on'),403,users['connector-ngo']);
    await post('garden-access', toggle(id,7,'direct-on'),409);
    await post('garden-access', {...toggle(id,8,'direct-on'),scopes:['field:org']},400);
    assert.equal((await post('garden-access',toggle(id,8,'direct-on'))).status,'direct-on');
    const fast = await tool(c,'get_connection');
    assert.equal(fast.directDesignRevision,9);
    assert.deepEqual(fast.scopes,coverage.scopes);
    assert.equal((await tool(viewer,'get_connection')).directDesignRevision,null);
    assert.equal((await post('account')).connections.find(g=>g.id===id).directDesignEdits,true);
    const executeMove = {...instruction,directDesignRevision:fast.directDesignRevision};
    for (const override of [{directDesignRevision:8},{previewId:reviewed.previewId},{apply:false},
      {moves:[{itemId:fixed.itemId,at:target}]},{expectedRevision:planted.revision}])
      await tool(c,'move_proposed_items',{...executeMove,...override},true);
    await tool(viewer,'move_proposed_items',executeMove,true);
    await tool(c,'create_design',{...creation,siteId:fromApp,directDesignRevision:9,apply:true},true);
    await tool(c,'save_survey_draft',{...partial,directDesignRevision:9,apply:true},true);
    assert.equal((await tool(c,'get_design',{siteId})).revision,moved.revision);
    const quickMove = await tool(c,'move_proposed_items',executeMove);
    assert.equal(quickMove.saved,true);
    assert.deepEqual(await tool(c,'move_proposed_items',executeMove),quickMove);
    const afterMove = (await tool(c,'get_design',{siteId,section:'positions'})).features.find(i=>i.itemId===treeId);
    assert.deepEqual({x:afterMove.x,y:afterMove.y},half);
    const addRow = {...rowPlan,retryKey:'direct-windbreak',expectedRevision:quickMove.revision,
      trees:[{defId:plannedCentre.defId,at:{x:0.21,y:0.67}},{defId:plannedCentre.defId,at:{x:0.31,y:0.67}}],
      lines:[{kind:'windbreak',status:'proposed',points:[{x:0.18,y:0.67},{x:0.4,y:0.67}]}],
      apply:true,directDesignRevision:9};
    await tool(c,'add_design_features',{...addRow,items:creation.items},true);
    await tool(c,'add_design_features',{...addRow,lines:[{...addRow.lines[0],status:'existing'}]},true);
    await tool(c,'add_design_features',{...addRow,zones:[{...creation.zones[0],status:'existing'}]},true);
    const group = await tool(c,'add_design_features',addRow);
    assert.equal(group.changed.length,3);
    assert.deepEqual(await tool(c,'add_design_features',addRow),group);
    const undoRequest = {...executeMove,expectedRevision:group.revision,retryKey:'move-back-to-reviewed',
      moves:[{itemId:treeId,at:target}]};
    await post('garden-access',toggle(id,9,'direct-off'));
    await tool(c,'move_proposed_items',undoRequest,true);
    await post('garden-access',toggle(id,10,'direct-on'));
    await tool(c,'move_proposed_items',undoRequest,true);
    await post('garden-access',toggle(id,11,'pause'));
    await post('garden-access',toggle(id,12,'direct-on'),403);
    await post('garden-access',toggle(id,12,'enable'));
    assert.equal((await tool(c,'get_connection')).directDesignRevision,null);
    await post('garden-access',toggle(id,13,'direct-on'));
    await post('connection-sites',{id,access:{mode:'selected'},siteIds:[siteId],expectedRevision:14});
    assert.equal((await tool(c,'get_connection')).directDesignRevision,null);
    await post('garden-access',toggle(id,15,'direct-on'));
    await tool(c,'move_proposed_items',{...undoRequest,siteId:fixture.siteA,directDesignRevision:16},true);
    await post('garden-access',toggle(id,16,'enable'));
    assert.equal((await tool(c,'get_design',{siteId})).revision,group.revision);
    assert.equal((await tool(c,'get_connection')).directDesignRevision,null);
    ok(true,'an owner can opt into requested design changes only, batch one windbreak and stop access without reauthorising the account');

    const backgroundTool = 'set_design_background';
    const switchPhoto = {siteId,expectedRevision:group.revision,source:'Reviewed the fixture landmarks and selected this original',
      retryKey:'select-original-photo',background:{mode:'registered_photo',registrationId:reg.id,sourceSha256:checksum(bytes)}};
    await tool(viewer,backgroundTool,switchPhoto,true);
    const geometryCopy = async () => Promise.all(['items','zones','lines'].map(async section =>
      (await tool(c,'get_design',{siteId,section})).features));
    const geometryBefore = await geometryCopy();
    const photoPreview = await tool(c,backgroundTool,switchPhoto);
    assert.ok(photoPreview.reviewUrl.endsWith('&flight='+reg.id));
    assert.equal((await tool(c,'get_design',{siteId})).revision,group.revision);
    await tool(c,backgroundTool,{...switchPhoto,apply:true,directDesignRevision:17},true);
    await tool(c,backgroundTool,{...switchPhoto,background:{...switchPhoto.background,sourceSha256:'0'.repeat(64)}},true);
    const activation = {...switchPhoto,apply:true,previewId:photoPreview.previewId};
    const active = await tool(c,backgroundTool,activation);
    assert.deepEqual(await tool(c,backgroundTool,activation),active);
    const currentBackground = await tool(c,'get_design',{siteId});
    assert.equal(currentBackground.baseMode,'photo');
    assert.equal(currentBackground.customBase.mPerPx,beforeFit.frame.mPerPx);
    assert.equal(currentBackground.customBase.url,undefined);
    if (process.env.CONNECTOR_PREVIEW_DIR && process.env.FIRESTORE_EMULATOR_HOST) {
      const fixtureRequest = async path => {
        const response = await fetch('http://127.0.0.1:5101/'+path+'?site='+encodeURIComponent(siteId),{headers:{Authorization:'Bearer '+user.idToken}});
        assert.ok(response.ok);
        return response.json();
      };
      const history=await fixtureRequest('site-registrations'),assets=await fixtureRequest('site-assets');
      const picker=await tool(c,'export_design_drawing',{siteId,expectedRevision:active.revision,format:'picker'});
      const save = (name,body) => require('node:fs').writeFileSync(require('node:path').join(process.env.CONNECTOR_PREVIEW_DIR,name),body);
      save('photo-proof.json',JSON.stringify({siteId,history,assets,id:reg.id}));
      save('picker.html',picker.html);
    }
    assert.deepEqual(await geometryCopy(),geometryBefore);
    await tool(c,'export_design_geojson',{siteId,expectedRevision:active.revision},true);
    const back = {...switchPhoto,background:{mode:'satellite'},expectedRevision:active.revision,retryKey:'switch-back-satellite'};
    const check = await tool(c,backgroundTool,back);
    await tool(c,backgroundTool,{...back,apply:true,previewId:check.previewId});
    assert.equal((await tool(c,'get_design',{siteId})).baseMode,'satellite');
    assert.deepEqual(await geometryCopy(),geometryBefore);
    ok(true,'registered aerial and satellite use the same metre scale and leave every stored feature unchanged');

    const lining = {siteId,expectedRevision:(await tool(c,'get_design',{siteId})).revision,source:'The grower compared the crèche roof',
      retryKey:'line-up-esri',satellite:{provider:'esri',eastM:3.5,northM:-1.5}};
    assert.deepEqual((await tool(c,'get_design',{siteId})).satelliteAlignment,{esri:'unchecked',mapbox:'unchecked'});
    await tool(viewer,'set_satellite_alignment',lining,true);
    await tool(c,'set_satellite_alignment',{...lining,satellite:{...lining.satellite,eastM:31}},true);
    const liningCheck = await tool(c,'set_satellite_alignment',lining);
    assert.equal((await tool(c,'get_design',{siteId})).satelliteAlignment.esri,'unchecked');
    await tool(c,'set_satellite_alignment',{...lining,apply:true,previewId:liningCheck.previewId});
    const lined = (await tool(c,'get_design',{siteId})).satelliteAlignment;
    assert.deepEqual([lined.esri.eastM,lined.esri.northM,lined.esri.confirmed,lined.mapbox],[3.5,-1.5,true,'unchecked']);
    assert.deepEqual(await geometryCopy(),geometryBefore);
    ok(true,'a satellite picture is moved for one provider after a preview and no stored feature moves');
    await require('./connector-survey-renewal-test.cjs')({
      user, otherUser: users['connector-ngo'], source: readonly, otherClientId: full.clientId,
      viewer, viewerId, siteId, otherSiteId: fixture.siteA, request, connect, tool, ok,
    });
  } finally {
    await c.close();
    await viewer.close();
  }
  return full;
};
