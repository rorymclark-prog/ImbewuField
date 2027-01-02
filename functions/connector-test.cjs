const assert = require('node:assert/strict');
const { randomBytes, createHash } = require('node:crypto');
const fs = require('node:fs');
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST || !process.env.FIREBASE_STORAGE_EMULATOR_HOST) throw Error('Use isolated Firebase emulators. Production testing is forbidden by this probe.');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ projectId: 'fieldproof-sa', storageBucket: 'fieldproof-sa.appspot.com' });
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const { MAP_TOOLS } = require('./connector-map-batch-flow.cjs');
const { PORTFOLIO_TOOLS } = require('./connector-portfolio-flow.cjs');
const { OWNER_TOOLS } = require('./connector-owner-records-flow.cjs');
const db = getFirestore(), auth = getAuth();
const base = 'http://127.0.0.1:5101', resource = 'http://127.0.0.1:4246/api/assistant/mcp';
const digest = b => createHash('sha256').update(b).digest('hex');
let checks = 0;
const exercised = new Map(), advertised = new Set();
function ok(condition, message) { assert.ok(condition, message); checks++; }
async function request(path, body, token, method) {
  const res = await fetch(base + path, { method: method ?? (body ? 'POST' : 'GET'), headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), redirect: 'manual' });
  let value; try { value = await res.json(); } catch { value = null; }
  return { res, value };
}
async function login(email, password) {
  const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-connector-key', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
  const data = await r.json(); assert.ok(data.idToken, JSON.stringify(data)); return data.idToken;
}
const fixture = { siteA: 'site:-28.12345,30.12345', siteB: 'site:-28.54321,30.54321' };
async function seed(id, role, org, operator = false) {
  const email = `${id}@connector.example.test`, password = 'Emulator-only-connector-9842';
  try { await auth.createUser({ uid: id, email, password, displayName: id }); } catch (e) { if (e.code !== 'auth/uid-already-exists') throw e; }
  await auth.setCustomUserClaims(id, operator ? { aiMapMaster: true } : {});
  await db.doc(`profiles/${id}`).set({ role, org_id: org, full_name: `Synthetic ${id}`, language: 'en' });
  const places = [{ id: 'fixture-a', name: 'Synthetic demonstration site', lat: -28.12345, lon: 30.12345, biome: '', rainfall: 0, elevation: 0, savedAt: '2026-01-01T00:00:00.000Z', updatedAt: 1, notes: 'Fixture data; not farming advice' }, { id: 'fixture-b', name: 'Unselected synthetic site', lat: -28.54321, lon: 30.54321, biome: '', rainfall: 0, elevation: 0, savedAt: '2026-01-01T00:00:00.000Z', updatedAt: 1 }];
  await db.doc(`user_map_data/${id}/data/places`).set({ places });
  const state = { siteId: fixture.siteA, frame: { centerLat: -28.12345, centerLng: 30.12345, zoom: 18, imgW: 960, imgH: 640, mPerPx: 0.5 }, step: 'base', updatedAt: '2026-01-01T00:00:00.000Z', rev: 1, items: [{ id: 'tank-a', defId: 'tank', x: 0.6, y: 0.3, status: 'existing' }], zones: [{ id: 'roof-a', zone: 0, feature: 'house', points: [[0.2,0.2],[0.4,0.2],[0.4,0.4],[0.2,0.4]], name: 'Synthetic roof', status: 'existing' }], lines: [] };
  await db.doc(`user_map_data/${id}/data/design_canvas`).set({ designCanvasJson: JSON.stringify({ [fixture.siteA]: state }) });
  return { id, email, password, idToken: await login(email, password) };
}
// These fixtures exercise note changes and organisation reports. Select those
// permissions explicitly now that a grower can decline either on the form.
async function oauth(user, scope = 'field:read field:write field:org', selected = [fixture.siteA],
  optionalScopes = (scope || '').split(' ').filter(s=>s==='field:org'||s==='field:write'), access) {
  const reg = await request('/register', { client_name: 'ImbewuField integration test', redirect_uris: ['http://127.0.0.1:7777/callback'], token_endpoint_auth_method: 'none', grant_types: ['authorization_code','refresh_token'], response_types: ['code'] });
  assert.equal(reg.res.status, 201, JSON.stringify(reg.value));
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const query = new URLSearchParams({ client_id: reg.value.client_id, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', redirect_uri: 'http://127.0.0.1:7777/callback', resource, scope, state: randomBytes(12).toString('hex') });
  if (scope === null) query.delete('scope');
  const authz = await request(`/authorize?${query}`);
  assert.equal(authz.res.status, 302, JSON.stringify(authz.value));
  const consentUrl = authz.res.headers.get('location'), requestId = new URL(consentUrl).searchParams.get('request');
  const info = await request(`/consent?request=${requestId}`, null, user.idToken); assert.equal(info.res.status, 200);
  const decision = await request('/consent', { request: requestId, approved: true, siteIds: selected, optionalScopes, access }, user.idToken);
  if (decision.res.status !== 200) return { decision, consentUrl };
  const code = new URL(decision.value.redirect).searchParams.get('code');
  assert.equal(new URL(decision.value.redirect).searchParams.get('state'), query.get('state'));
  const payload = { grant_type: 'authorization_code', client_id: reg.value.client_id, code, code_verifier: verifier, redirect_uri: 'http://127.0.0.1:7777/callback', resource };
  const wrong = await request('/token', { ...payload, code_verifier: randomBytes(32).toString('base64url') }); ok(wrong.res.status === 400, 'wrong PKCE refused');
  const token = await request('/token', payload); assert.equal(token.res.status, 200, JSON.stringify(token.value));
  const replay = await request('/token', payload); ok(replay.res.status === 400, 'authorization code cannot be reused');
  return { ...token.value, clientId: reg.value.client_id, consentUrl, payload, decision };
}
async function connect(tokens) {
  const client = new Client({ name: 'imbewu-connector-probe', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), { requestInit: { headers: { Authorization: `Bearer ${tokens.access_token}` } } }));
  for (const t of (await client.listTools()).tools) advertised.add(t.name);
  return client;
}
async function tool(client, name, args = {}, expectError = false) {
  const result = await client.callTool({ name, arguments: args });
  assert.equal(Boolean(result.isError), expectError, `${name}: ${JSON.stringify(result)}`); checks++;
  if (!expectError) {
    assert(result.structuredContent && Object.keys(result.structuredContent).length, name+' returned no structured result');
    if (!exercised.has(name)) {
      // Reuse a known-valid call so a broken sign-in guard cannot hide behind
      // generic schema errors. This runs only against the isolated emulators.
      const anonymous=await request('/mcp',{jsonrpc:'2.0',id:10,method:'tools/call',params:{name,arguments:args}});
      ok(anonymous.value.result?.isError && anonymous.value.result?._meta?.['mcp/www_authenticate']?.length,name+' requires sign-in');
      const unexpected=await client.callTool({name,arguments:{...args,unrecognisedInput:true}});
      ok(unexpected.isError && /invalid|unrecognized/i.test(unexpected.content[0].text),name+' rejects unknown arguments');
    }
    exercised.set(name,(exercised.get(name)??0)+1);
  }
  if (result.structuredContent) return result.structuredContent;
  try { return JSON.parse(result.content[0].text); } catch { return { message: result.content[0].text }; }
}
(async () => {
  for (const collection of await db.listCollections()) if (collection.id.startsWith('assistant_')) await db.recursiveDelete(collection);
  const users = {};
  for (const [id, role, org, operator] of [['connector-a','farmer','org-a'],['connector-b','farmer','org-b'],['connector-ngo','ngo','org-a'],['connector-funder','funder','funder-a'],['connector-owner','admin',null,true]]) users[id] = await seed(id, role, org, operator);
  for (const id of ['org-a','org-b','funder-a']) await db.doc(`organizations/${id}`).set({ name: `Synthetic ${id}`, kind: id === 'funder-a' ? 'funder' : 'ngo' });
  await db.doc('grants/funder-a_org-a').set({ funder_org_id: 'funder-a', ngo_org_id: 'org-a' });
  for (const org of ['org-a','org-b']) {
    const common = { observedOn: '2026-01-01', vegetableM2: 20, stapleM2: 30, boundaryM2: 100, evidence: 'Synthetic measured observation', updatedAt: '2026-01-01', updatedBy: 'synthetic' };
    await db.doc(`production_sites/${org}/sites/published`).set({ ...common, code: 'published', name: 'Named synthetic garden', published: true });
    await db.doc(`production_sites/${org}/sites/private`).set({ ...common, code: 'private', name: 'Private synthetic garden', published: false });
  }
  // One MCP server per suite keeps the SDK's real token rate limit in force.
  if (process.argv.includes('--field-write')) {
    await require('./connector-field-write-flow.cjs')({ seed, oauth, connect, tool, db });
    await require('./connector-visit-manage-flow.cjs')({ seed, oauth, connect, tool, db });
    console.log(JSON.stringify({checks, tools:exercised.size, fixture:'isolated mentor visits', outcome:'passed'}));
    return;
  }
  if (process.argv.includes('--owner-records')) {
    await require('./connector-owner-records-flow.cjs')({ seed, oauth, connect, tool, db, digest, fixture });
    assert.deepEqual(OWNER_TOOLS.filter(name=>!exercised.has(name)),[],'every record and garden action needs at least one successful call');
    console.log(JSON.stringify({checks, tools:exercised.size, fixture:'isolated own records and gardens', outcome:'passed'}));
    return;
  }
  if (process.argv.includes('--education')) {
    await require('./connector-cohort-flow.cjs')({ seed, oauth, connect, tool, db });
    await require('./connector-questionnaire-flow.cjs')({ seed, oauth, connect, tool, db });
    console.log(JSON.stringify({checks, tools:exercised.size, fixture:'isolated education records', outcome:'passed'}));
    return;
  }
  // With these sign-ins the full run passes the SDK's 50 token requests and
  // stops before its catalogue check. The portfolio flow sits in --network for the same reason.
  if (process.argv.includes('--maps')) {
    const mapReader = await connect(await oauth(users['connector-b'],'field:read',[fixture.siteA]));
    try {
      await require('./connector-map-batch-flow.cjs')({db,seed,fixture,request,oauth,connect,tool,digest,reader:mapReader});
    } finally { await mapReader.close(); }
    assert.deepEqual(MAP_TOOLS.filter(name=>!exercised.has(name)),[],'every AI map action needs at least one successful call');
    console.log(JSON.stringify({checks, tools:exercised.size, fixture:'isolated AI map batches', outcome:'passed'}));
    return;
  }
  if (process.argv.includes('--network')) {
    await require('./connector-network-flow.cjs')({ seed, oauth, connect, tool, db });
    await require('./connector-portfolio-flow.cjs')({ seed, request, oauth, connect, tool, ok, db });
    assert.deepEqual(PORTFOLIO_TOOLS.filter(name=>!exercised.has(name)),[],'every funder portfolio action needs at least one successful call');
    console.log(JSON.stringify({checks, tools:exercised.size, fixture:'isolated network coverage', outcome:'passed'}));
    return;
  }
  if (process.argv.includes('--devices')) {
    await require('./connector-device-flow.cjs')({ request, oauth, connect, tool, ok, db, users, fixture });
    console.log(JSON.stringify({checks, tools:exercised.size, fixture:'isolated device snapshot sharing', outcome:'passed'}));
    return;
  }
  if (process.argv.includes('--programmes')) {
    await require('./connector-programme-flow.cjs')({ seed, oauth, connect, tool, db });
    await require('./connector-assessment-flow.cjs')({ seed, oauth, connect, tool, db });
    console.log(JSON.stringify({checks, tools:exercised.size, fixture:'isolated programme evidence', outcome:'passed'}));
    return;
  }
  if (process.argv.includes('--reports')) {
    await require('./connector-production-report-test.cjs')({ seed, oauth, connect, tool, db });
    await require('./connector-visit-flow.cjs')({ seed, oauth, connect, tool, db });
    console.log(JSON.stringify({checks, tools:exercised.size, fixture:'isolated organisation reports', outcome:'passed'}));
    return;
  }
  if (process.argv.includes('--world')) {
    const actor = await seed('connector-global','farmer','org-a');
    const scopes = ['field:create','field:write','field:design','field:survey'];
    const c = await connect(await oauth(actor, null, [], scopes, {mode:'all'}));
    try {
      await require('./connector-world-test.cjs')({c,tool});
      console.log(JSON.stringify({checks, tools:exercised.size, fixture:'global', outcome:'passed'}));
    } finally { await c.close(); }
    return;
  }
  // The full OAuth suite consumes the SDK's sign-in window. Run this extra
  // role in a separate disposable emulator, keeping every normal sign-in check.
  if (process.argv.includes('--mentor')) {
    // Field staff should be able to repeat the private garden flow without the
    // account owner's operator permissions, or access to anyone else's records.
    const mentor = await seed('connector-mentor', 'mentor', 'org-a');
    const mentorReader = await oauth(mentor, 'field:read', [fixture.siteA]);
    await require('./connector-access-test.cjs')({
      users: {...users, 'connector-mentor':mentor}, actor:'connector-mentor', fixture,
      request, oauth, connect, tool, ok, readonly:mentorReader, db,
    });
    console.log(JSON.stringify({checks, role:'mentor', tools:exercised.size, fixture:'isolated', outcome:'passed'}));
    return;
  }
  const unauth = await request('/mcp'); ok(unauth.res.status === 401 && unauth.res.headers.get('www-authenticate').includes('resource_metadata'), 'auth discovery challenge');
  const metadata = await request('/authorization-metadata'); ok(metadata.value.code_challenge_methods_supported.includes('S256'), 'S256 discovery');
  ok(!metadata.value.scopes_supported.includes('field:operator'), 'automatic host discovery leaves owner controls for an explicit request');
  const resourceMetadata = await request('/resource-metadata');
  ok(JSON.stringify(resourceMetadata.value.scopes_supported) === JSON.stringify(metadata.value.scopes_supported), 'resource and issuer advertise the same customer permissions');
  const evil = await fetch(base + '/mcp', { method: 'POST', headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' }, body: '{}' }); ok(evil.status === 403, 'browser origin rejected');
  const unauthCall = await request('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_profile', arguments: {} } }); ok(unauthCall.value.result._meta['mcp/www_authenticate'].length === 1, 'native OAuth tool challenge exposed');
  const challenge=unauthCall.value.result._meta['mcp/www_authenticate'][0];
  ok(challenge.includes('field:create')&&challenge.includes('field:write')&&challenge.includes('field:design')&&challenge.includes('field:survey')&&!challenge.includes('field:costs'),'host can request all garden permissions without financial access');
  const a = await oauth(users['connector-a'], metadata.value.scopes_supported.join(' ')); const client = await connect(a);
  try {
    const identity = client.getServerVersion();
    ok(identity.title === 'ImbewuField', 'assistants receive the app display name instead of deriving it from the machine ID');
    ok(identity.websiteUrl === 'http://127.0.0.1:4246/connect/imbewu' && identity.icons.some(icon => icon.src === 'http://127.0.0.1:4246/icon-512.png' && icon.mimeType === 'image/png' && icon.sizes.includes('512x512')), 'assistants receive the app connection page and its published square mark');
    const list = await client.listTools(); ok(list.tools.length >= 14 && list.tools.every(t => t._meta.securitySchemes?.length), 'discoverable scoped schemas');
    // ChatGPT rejects the entire catalogue if one pixel pair has Draft 7 tuple-style items.
    // Test the advertised schemas, since the SDK can accept tuples the host cannot import.
    for (const t of list.tools) {
      JSON.stringify(t.inputSchema, (key, value) => {
        if (key === 'items') assert.ok(!Array.isArray(value), t.name + ' must use one items schema');
        return value;
      });
    }
    const registrationSchema = list.tools.find(t => t.name === 'prepare_photo_registration').inputSchema;
    const alignmentSchema = list.tools.find(t => t.name === 'align_illustrative_design').inputSchema;
    const landmarkSchema = registrationSchema.properties.controls.items.properties;
    for (const point of [landmarkSchema.source, landmarkSchema.target, alignmentSchema.properties.anchors.items.properties.pixel]) {
      assert.equal(point.items.type, 'number');
      assert.equal(point.minItems, 2);
      assert.equal(point.maxItems, 2);
    }
    assert.equal(alignmentSchema.properties.anchors.items.properties.pixel.items.minimum, 0);
    ok(!list.tools.some(t => t.name === 'set_ai_map_kill_switch'), 'ordinary account has no operator tools');
    const profile = await tool(client, 'get_profile'); ok(profile.id === 'connector-a', 'stable identity');
    const sites = await tool(client, 'list_sites'); ok(sites.sites.length === 1 && sites.sites[0].id === fixture.siteA, 'only consented site appears');
    await tool(client, 'get_site', { siteId: fixture.siteB }, true);
    const site = await tool(client, 'get_site', { siteId: fixture.siteA });
    await require('./connector-analysis-flow.cjs')({tool, client, fixture});
    await require('./connector-planning-flow.cjs')({tool, client, fixture});
    await require('./connector-atlas-flow.cjs')({tool, client, fixture, db});
    await require('./connector-watershed-flow.cjs')({tool, client, fixture});
    await require('./connector-country-flow.cjs')({tool, client, fixture});
    for (const name of ['get_shared_crop_plan', 'get_shared_journal', 'get_shared_handover', 'get_shared_forecast']) {
      const copy = await tool(client, name, { siteId: fixture.siteA });
      ok(copy.status === 'unavailable' && !Object.hasOwn(copy, 'sections'), name + ' requires an explicit owner-shared copy');
    }
    ok(site.site.name === 'Synthetic demonstration site', 'actual saved place returned');
    const summary = await tool(client, 'get_design', { siteId: fixture.siteA });
    const permissions = await tool(client,'get_connection');
    ok(!permissions.scopes.includes('field:create') && !permissions.scopes.includes('field:records'),'requesting all scopes cannot opt into account-wide access');
    await tool(client,'get_ai_map_access');
    for (const name of ['prepare_site_report','get_design_inventory','get_site_water_evidence']) {
      await tool(client,name,{siteId:fixture.siteA});
      await tool(client,name,{siteId:fixture.siteB},true);
    }
    const proposed = {siteId:fixture.siteA,expectedRevision:summary.revision,options:[{moves:[{itemId:'tank-a',x:0.65,y:0.30}]}]};
    await tool(client,'compare_garden_layouts',proposed,true);
    const old = JSON.parse((await db.doc('user_map_data/connector-a/data/design_canvas').get()).data().designCanvasJson);
    const args = { siteId: fixture.siteA, section: 'zones', featureId: 'roof-a', label: 'Existing classroom', expectedRevision: summary.revision, retryKey: 'roof-label', apply: false };
    await tool(client, 'update_feature', args);
    ok(JSON.stringify(old) === (await db.doc('user_map_data/connector-a/data/design_canvas').get()).data().designCanvasJson, 'preview has no write');
    const saved = await tool(client, 'update_feature', { ...args, apply: true });
    const replay = await tool(client, 'update_feature', { ...args, apply: true }); ok(saved.revision === replay.revision, 'write retries replay original receipt');
    await tool(client, 'update_feature', { ...args, retryKey: 'stale-change', apply: true }, true);
    const changed = JSON.parse((await db.doc('user_map_data/connector-a/data/design_canvas').get()).data().designCanvasJson);
    ok(JSON.stringify(changed[fixture.siteA].zones[0].points) === JSON.stringify(old[fixture.siteA].zones[0].points), 'saved geometry is identical');
    await tool(client, 'update_feature', { ...args, section: 'items', featureId: 'tank-a', retryKey: 'species-rename', expectedRevision: saved.revision, apply: true }, true);
    await tool(client, 'update_site_notes', { siteId: fixture.siteA, notes: 'Original file reviewed in a synthetic test.', expectedUpdatedAt: 1, apply: true, retryKey: 'notes' });
    await tool(client, 'update_site_notes', { siteId: fixture.siteA, notes: 'Conflict', expectedUpdatedAt: 1, apply: true, retryKey: 'notes-conflict' }, true);
    await tool(client, 'get_organization_production', { organizationId: 'org-b' }, true);
    // Use the specifically authorised local source only against synthetic emulator records.
    const original = process.env.CONNECTOR_TEST_ORIGINAL;
    if (!original) throw Error('Set CONNECTOR_TEST_ORIGINAL to the explicitly authorised bounded source photograph.');
    const bytes = fs.readFileSync(original), sha = digest(bytes);
    const upload = await tool(client, 'prepare_upload', { siteId: fixture.siteA, retryKey: 'original-photo', name: 'historical-test-original.jpg', mime: 'image/jpeg', size: bytes.length, sha256: sha, source: { kind: 'local_file', reference: 'Authorised Ubhejane historical archive photograph; synthetic test attachment only', authorisation: 'Rory authorised this bounded source file for connector testing; real site records remain untouched.' } });
    await tool(client, 'finish_upload', { uploadId: upload.uploadId }, true);
    const bad = await fetch(upload.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: Buffer.from('not the photo') }); ok(bad.status === 422, 'wrong bytes rejected');
    const preparationPath = '/tmp/imbewu-connector-upload-fixture.json';
    fs.writeFileSync(preparationPath,JSON.stringify(upload),{mode:0o600});
    const transfer = require('node:child_process').execFileSync(process.execPath,[require('node:path').join(__dirname,'../plugins/imbewu-field/skills/field-work/scripts/transfer-original.mjs'),original,preparationPath],{env:{...process.env,IMBEWU_CONNECTOR_EMULATOR:'1'},encoding:'utf8'});
    ok(JSON.parse(transfer).status === 'bytes_received','packaged helper transfers the exact authorised original');
    fs.unlinkSync(preparationPath);
    const finished = await tool(client, 'finish_upload', { uploadId: upload.uploadId }); ok(finished.status === 'complete', 'original imported only after verification');
    await tool(client, 'finish_upload', { uploadId: upload.uploadId });
    const inspection = await tool(client,'inspect_site_photo',{assetId:finished.assetId});
    const comparison=await tool(client,'compare_site_photos',{siteId:fixture.siteA,assetIds:[finished.assetId]});
    assert.deepEqual(comparison.photos[0].camera,inspection.camera);
    await tool(client,'compare_site_photos',{siteId:fixture.siteB,assetIds:[finished.assetId]},true);
    ok(inspection.source==='verified attachment' && !inspection.saved,'read original metadata without saving a location');
    const attachment = await tool(client, 'get_attachment', { assetId: finished.assetId });
    const downloaded = Buffer.from(await (await fetch(attachment.downloadUrl)).arrayBuffer()); ok(digest(downloaded) === sha && downloaded.equals(bytes), 'download equals original byte for byte');
    const rendered = await client.callTool({name:'get_attachment',arguments:{assetId:finished.assetId,preview:true}});
    const preview = rendered.content.find(block=>block.type==='image');
    ok(preview?.mimeType==='image/jpeg' && !rendered.structuredContent.downloadUrl,'the assistant receives visible pixels without an original link');
    const smallPhoto=Buffer.from(preview.data,'base64');
    if(process.env.IMBEWU_TEST_PHOTO_PATH) fs.writeFileSync(process.env.IMBEWU_TEST_PHOTO_PATH,smallPhoto,{mode:0o600});
    const info=await require('sharp')(smallPhoto).metadata();
    ok(info.width<=1280 && info.height<=1280 && !info.exif && !info.xmp && !info.iptc && !info.icc,'preview has bounded dimensions and no embedded private metadata');
    ok(rendered.structuredContent.sha256===sha && info.width===rendered.structuredContent.width && info.height===rendered.structuredContent.height,'preview identifies the exact original');
    const afterPreview=Buffer.from(await (await fetch(attachment.downloadUrl)).arrayBuffer());
    ok(afterPreview.equals(bytes),'asking for a preview cannot change the original');
    const currentDesign = await tool(client, 'get_design', { siteId: fixture.siteA });
    const registration = await tool(client, 'prepare_photo_registration', { siteId: fixture.siteA, assetId: finished.assetId, expectedRevision: currentDesign.revision, controls: [{source:[0,0],target:[0,0]},{source:[4000,0],target:[960,0]},{source:[0,3000],target:[0,640]}], note: 'Synthetic corner fit for connector testing, not an alignment claim about the real historical site.', retryKey: 'test-registration' });
    ok(registration.status === 'needs-visual-review' && registration.rmsPixels < 1e-8, 'registration persists as an explicitly unverified historical draft');
    const registrations = await tool(client, 'list_photo_registrations', { siteId: fixture.siteA }); ok(registrations.registrations.length === 1, 'historical draft is discoverable after save');
    const aligned = await tool(client, 'get_site_imagery', { siteId:fixture.siteA, source:'registered-photo',
      registrationId:registrations.registrations[0].id, expectedRevision:currentDesign.revision });
    assert.equal(aligned.sha256,sha);
    assert.equal(aligned.revision,currentDesign.revision);
    assert.equal(aligned.status,'needs-visual-review');
    for (const [axis, expected] of [['x',[1,0,0]],['y',[0,1,0]]]) {
      assert.equal(aligned.photoToStudio[axis].length,3);
      assert(aligned.photoToStudio[axis].every((n,i) => Math.abs(n-expected[i]) < 1e-8),
        'the full-frame photo and drawing agree at all control points');
    }
    ok((await tool(client, 'get_design', { siteId: fixture.siteA })).revision === currentDesign.revision, 'registration never moves the saved design');
    await db.doc('render_jobs/connector-progress-fixture').set({ uid: 'connector-a', siteId: fixture.siteA, status: 'running', engine: 'gemini', sheets: [{key:'base',label:'Existing Site',status:'running'}] });
    // An unrelated garden must not fill a whole page or leak its cursor to a selected garden.
    const unrelated = db.batch();
    for(let i=0;i<55;i++){
      const other = {uid:'connector-a',siteId:fixture.siteB};
      unrelated.set(db.doc('render_jobs/000-other-'+i),other);
      unrelated.set(db.doc('assistant_assets/000-other-'+i),other);
    }
    await unrelated.commit();
    const jobs=await tool(client,'list_render_jobs',{siteId:fixture.siteA});
    ok(jobs.jobs.length===1 && jobs.jobs[0].id==='connector-progress-fixture' && !jobs.nextCursor,'map history is paged within this garden');
    const localPage=await tool(client,'list_attachments',{siteId:fixture.siteA});
    ok(localPage.assets.length===1 && !localPage.nextCursor,'originals in another garden cannot hide this garden’s first photo');
    const cleanup=db.batch();
    for(let i=0;i<55;i++)for(const name of ['render_jobs','assistant_assets'])cleanup.delete(db.doc(name+'/000-other-'+i));
    await cleanup.commit();
    const running = await tool(client, 'get_render_job', { jobId: 'connector-progress-fixture' }); ok(running.status === 'running' && !running.finalMapVerified, 'async job accurately reports running');
    await db.doc('render_jobs/connector-progress-fixture').update({ status: 'complete', sheets: [{key:'base',label:'Existing Site',status:'done',outputPath:'renders/connector-a/connector-progress-fixture/output-base.png'}] });
    const completed = await tool(client, 'get_render_job', { jobId: 'connector-progress-fixture' }); ok(completed.status === 'unverified' && completed.workerStatus === 'complete' && !completed.finalMapVerified, 'worker completion never claims final visual approval');
    const assets = await tool(client, 'list_attachments', { siteId: fixture.siteA }); ok(assets.assets.length === 1 && assets.assets[0].source.authorisation.includes('Rory authorised'), 'provenance persists');
    const same = await tool(client, 'prepare_upload', { siteId: fixture.siteA, retryKey: 'same-original-again', name: 'same.jpg', mime: 'image/jpeg', size: bytes.length, sha256: sha, source: { kind: 'local_file', reference: 'Same test original', authorisation: 'Bounded test fixture' } }); ok(same.deduplicated && same.assetId === finished.assetId, 'content dedup prevents duplicate attachment');
    const b = await oauth(users['connector-b']); const clientB = await connect(b);
    const designRef = db.doc('user_map_data/connector-a/data/design_canvas');
    const savedJson = (await designRef.get()).data().designCanvasJson;
    const withNotes = JSON.parse(savedJson);
    const privateNote = { id: 'a_private', points: [[0, 0], [1, 1]], text: 'Synthetic private sketch' };
    withNotes[fixture.siteA].mapSketchNotes = [privateNote];
    try {
      await tool(clientB, 'get_attachment', { assetId: finished.assetId }, true);
      await designRef.update({ designCanvasJson: JSON.stringify(withNotes) });
      const views = { siteId: fixture.siteA, section: 'positions' };
      assert.deepEqual((await tool(client, 'get_design', views)).mapSketchNotes, [privateNote]);
      const inspect = { ...views, section: 'review' };
      const aReview = await tool(client, 'get_design', inspect);
      const bReview = await tool(clientB, 'get_design', inspect);
      assert.ok(aReview.available && bReview.available);
      assert.notEqual(aReview.revision, bReview.revision);
      assert.ok(!JSON.stringify(aReview).includes(privateNote.text));
      assert.deepEqual((await tool(clientB, 'get_design', views)).mapSketchNotes, [],
        'matching site coordinates do not expose another account’s sketch');
    } finally {
      await designRef.update({ designCanvasJson: savedJson });
      await clientB.close();
    }
    const nonce = digest(a.access_token);
    await db.doc(`assistant_access/${nonce}`).update({ expiresAt: Date.now() - 1 });
    const expired = await request('/mcp', { jsonrpc: '2.0', id: 2, method: 'tools/list' }, a.access_token); ok(expired.res.status === 401, 'expired access refused');
    const refresh = await request('/token', { grant_type: 'refresh_token', client_id: a.clientId, refresh_token: a.refresh_token, resource }); assert.equal(refresh.res.status, 200, JSON.stringify(refresh.value)); checks++;
    const renewed = await connect(refresh.value); try { ok((await tool(renewed, 'get_profile')).id === profile.id, 'refresh keeps stable profile identity'); } finally { await renewed.close(); }
    const reused = await request('/token', { grant_type: 'refresh_token', client_id: a.clientId, refresh_token: a.refresh_token, resource }); ok(reused.res.status === 400, 'refresh replay rejected');
    ok((await fetch(attachment.downloadUrl)).status === 401, 'revocation stops earlier file links');
  } finally { await client.close(); }
  for (const who of ['connector-ngo', 'connector-funder']) {
    const tokens = who === 'connector-ngo'
      ? await oauth(users[who], 'field:read field:write field:org field:visits field:programme field:assessments field:questionnaires field:network', [fixture.siteA], ['field:write','field:org','field:visits','field:programme','field:assessments','field:questionnaires','field:network'])
      : await oauth(users[who]);
    const c = await connect(tokens);
    try {
      if (who === 'connector-funder') {
        const portfolio=await tool(c,'get_funder_report');
        const printed=await tool(c,'get_funder_report',{format:'html'});
        ok(printed.status==='draft' && printed.html.includes('<!doctype html>') &&
          printed.html.includes('Published sites counted</dt><dd>1</dd>') &&
          !/org-a|synthetic garden|private notes|<script/i.test(printed.html) && !printed.programmes,
          'printable brief includes only the approved published aggregates');
        ok(portfolio.programmes.length===1 && portfolio.programmes[0].summary.sites===1 && !JSON.stringify(portfolio).includes('synthetic garden'),'portfolio limits exposure to enabled aggregates');
      }
      if (who !== 'connector-funder') await tool(c,'get_funder_report',{format:'html'},true);
      if (who === 'connector-ngo') {
        await tool(c,'prepare_programme_report',{organizationId:'org-a'});
        await tool(c,'get_network_summary',{});
        await tool(c,'get_organisation_questionnaire_summary',{});
        await tool(c,'get_assessment_summary',{organizationId:'org-a'});
        const visits = await tool(c,'prepare_field_visit_report',{});
        ok(visits.counts.visits===0 && visits.counts.assignedParticipants===0, 'an empty team reports no recorded visits');
      } else {
        await tool(c,'prepare_field_visit_report',{},true);
      }
      const result = await tool(c, 'get_organization_production', { organizationId: 'org-a' });
      if (who === 'connector-funder') ok(!('sites' in result) && result.summary.sites === 1 && !JSON.stringify(result).includes('Private'), 'funder receives published aggregate only');
      else ok(result.sites.length === 2, 'authorised NGO sees own production observations');
      await tool(c, 'get_organization_production', { organizationId: 'org-b' }, true);
    } finally { await c.close(); }
  }
  const extras = ['field:create','field:records','field:costs','field:learning'];
  const copilot = await connect(await oauth(users['connector-a'],['field:read',...extras].join(' '),[],extras));
  try {
    const brief = {name:'Synthetic market garden',goals:'Improve access',pin:{lat:-31,lon:30}};
    const draft = await tool(copilot,'prepare_new_site',brief);
    const apply = {...brief,previewId:draft.previewId,apply:true,retryKey:'approved-site-one'};
    const place = await tool(copilot,'create_site',apply);
    ok(place.siteId===(await tool(copilot,'create_site',apply)).siteId,'create replays a stable receipt');
    ok((await tool(copilot,'list_sites')).sites.length===0,'new private garden does not grant itself access');
    const reconnected = await connect(await oauth(users['connector-a'],'field:read',[place.siteId]));
    try {
      ok((await tool(reconnected,'get_site',{siteId:place.siteId})).place.name===brief.name,'new grant reads the selected new site');
      await require('./connector-farm-report-flow.cjs')({
        user: users['connector-a'], otherUser: users['connector-b'], client:copilot, deniedClient:reconnected, tool, ok, db
      });
      await require('./connector-record-export-test.cjs')({
        user: users['connector-a'], otherUser: users['connector-b'], client:copilot, deniedClient:reconnected, tool, ok, db
      });
    } finally {await reconnected.close();}
    const period={from:'2025-01-01T00:00:00Z',through:'2025-01-31T23:59:59Z'};
    const expense={item:'Box',amountCents:1250,category:'other',spentAt:'2025-01-10T12:00:00Z'};
    const quote=await tool(copilot,'plan_budget',{lines:[{item:'Box',quantity:1,unitCents:1250}]});
    const preview=await tool(copilot,'prepare_expense',expense);
    ok((await tool(copilot,'get_spending_summary',period)).entries===0,'budgets and previews never enter the ledger');
    const entry={...expense,previewId:preview.previewId,apply:true,retryKey:'cost-one'};
    await tool(copilot,'record_expense',entry);
    await tool(copilot,'record_expense',entry);
    ok((await tool(copilot,'get_spending_summary',period)).totalCents===quote.totalCents,'one approved entry matches the receipt');
    await tool(copilot,'get_sales_summary',period);
    await tool(copilot,'get_harvest_summary',period);
    await tool(copilot,'get_my_learning');
  } finally { await copilot.close(); }
  // Share the existing viewer across both privacy tests to stay within the SDK token quota.
  const readonly = await oauth(users['connector-a'], 'field:read',[fixture.siteA,fixture.siteB]);
  await require('./connector-authoring-test.cjs')({user:users['connector-a'],fixture,oauth,connect,tool,ok,db,readonly});
  const deniedOperator = await oauth(users['connector-a'], 'field:read field:operator'); ok(deniedOperator.decision.res.status === 403, 'profile cannot grant operator scope');
  const owner = await oauth(users['connector-owner'], 'field:read field:operator'); const operator = await connect(owner);
  try {
    const tools = await operator.listTools(); ok(tools.tools.some(t => t.name === 'get_platform_health'), 'custom-claim owner discovers diagnostics');
    const initial = await tool(operator, 'get_platform_health');
    const change = { enabled: !initial.enabled, expectedEnabled: initial.enabled, retryKey: 'owner-switch', apply: false };
    await tool(operator, 'set_ai_map_kill_switch', change);
    ok(((await db.doc('app_config/renders').get()).data()?.enabled === true) === initial.enabled, 'owner preview cannot change the global switch');
    const saved = await tool(operator, 'set_ai_map_kill_switch', { ...change, apply: true });
    const replay = await tool(operator, 'set_ai_map_kill_switch', { ...change, apply: true });
    ok(JSON.stringify(saved) === JSON.stringify(replay), 'owner retry returns the same receipt rather than applying twice');
    ok((await tool(operator, 'get_platform_health')).enabled === !initial.enabled, 'the applied owner switch is read back from app configuration');
    await tool(operator, 'set_ai_map_kill_switch', { ...change, retryKey: 'stale-owner-switch', apply: true }, true);
    await tool(operator, 'set_ai_map_kill_switch', { enabled: initial.enabled, expectedEnabled: !initial.enabled, retryKey: 'restore-owner-switch', apply: true });
    ok((await tool(operator, 'get_platform_health')).enabled === initial.enabled, 'the test restores its initial emulator switch state');
  } finally { await operator.close(); }
  const ownerReadOnly = await oauth(users['connector-owner'], 'field:read'); const ownerReader = await connect(ownerReadOnly);
  try { await tool(ownerReader, 'get_platform_health', {}, true); } finally { await ownerReader.close(); }
  const reader = await connect(readonly);
  try { await tool(reader, 'update_site_notes', { siteId: fixture.siteA, notes: 'Forbidden', expectedUpdatedAt: 1, apply: true, retryKey: 'readonly' }, true); } finally { await reader.close(); }
  const wide = await oauth(users['connector-a']);
  const narrow = await request('/token', {grant_type:'refresh_token',client_id:wide.clientId,refresh_token:wide.refresh_token,scope:'field:read',resource});
  assert.equal(narrow.res.status,200); const narrowClient = await connect(narrow.value);
  try { await tool(narrowClient,'update_site_notes',{siteId:fixture.siteA,notes:'Forbidden downscope',expectedUpdatedAt:1,apply:true,retryKey:'narrow'},true); } finally { await narrowClient.close(); }
  const disabled = await oauth(users['connector-b']); await auth.updateUser('connector-b',{disabled:true});
  const disabledResponse = await request('/mcp',{jsonrpc:'2.0',id:11,method:'tools/list'},disabled.access_token); ok(disabledResponse.res.status===401,'disabled account loses connector access');
  await auth.updateUser('connector-b',{disabled:false});
  const wrongTenant = await oauth(users['connector-b']); await db.doc('profiles/connector-b').update({ org_id: 'org-c' });
  const changedOrg = await request('/mcp', { jsonrpc: '2.0', id: 3, method: 'tools/list' }, wrongTenant.access_token); ok(changedOrg.res.status === 401, 'tenant move forces reconnect');
  // Reuse this final farmer sign-in for the browser fixture. A separate login
  // would make the replay check hit the SDK's 50-request limit instead of
  // checking rejection of an already used code.
  const fresh = await require('./connector-access-test.cjs')({users,fixture,request,oauth,connect,tool,ok,readonly,db});
  assert.ok(fresh.access_token && fresh.consentUrl);
  const account = await request('/account', null, users['connector-a'].idToken);
  const connection = account.value.connections.find(c => !c.revoked);
  const nativeDisconnect = await request('/disconnect', { id: connection.id }, users['connector-a'].idToken); ok(nativeDisconnect.res.status === 200, 'native account can disconnect own grant');
  // A mentor with read-only garden access can also discuss their assigned
  // team. Share one login to keep the suite under the SDK token rate limit.
  const standalone = await seed('connector-studio', 'mentor', 'org-course');
  const learner = await seed('connector-course-learner', 'student', 'org-course');
  await db.doc('field_teams/org-course/mentors/'+standalone.id).set({mentorId:standalone.id, farmerIds:[learner.id]});
  const studioRef=db.doc('user_map_data/connector-studio/data/design_canvas');
  const studioDesign=JSON.parse((await studioRef.get()).data().designCanvasJson);
  studioDesign[fixture.siteA].items[0].status='proposed';
  await studioRef.set({designCanvasJson:JSON.stringify(studioDesign)});
  const studioClient=await connect(await oauth(standalone, 'field:read field:cohort field:visit-write field:visit-list field:visit-edit', [fixture.siteA], ['field:cohort','field:visit-write','field:visit-list','field:visit-edit']));
  try {
    await tool(studioClient,'get_training_cohort_summary',{});
    const match = await tool(studioClient,'find_visit_participant',{name:'Synthetic connector-course-learner'});
    const input = {participantRef:match.participantRef,retryKey:randomBytes(20).toString('hex'),
      visit:{date:'2026-01-03',observations:'Synthetic observation from the assigned mentor.'}};
    const review = await tool(studioClient,'prepare_field_visit',input);
    ok(review.status==='preview','mentor can preview a new visit without writing it');
    const saved = await tool(studioClient,'record_field_visit',{...input,confirmed:true,reviewToken:review.reviewToken});
    ok(saved.status==='recorded','confirmed mentor visit is recorded for the assigned participant');
    const own = await tool(studioClient,'list_field_visits',{});
    ok(own.visits.length===1 && own.visits[0].visitId===saved.visitId && own.visits[0].participantRef===match.participantRef,'mentor finds the saved visit again by its private reference');
    const change = {visitId:saved.visitId,retryKey:randomBytes(20).toString('hex'),changes:{focus:['soil']}};
    const changeReview = await tool(studioClient,'prepare_visit_update',change);
    const changed = await tool(studioClient,'update_field_visit',{...change,confirmed:true,reviewToken:changeReview.reviewToken});
    ok(changed.status==='updated','confirmed correction is saved to the mentor\'s own visit');
    const plan=await tool(studioClient,'get_design',{siteId:fixture.siteA});
    await require('./connector-drawing-test.cjs')({tool,ok,studioClient,fixture,studioRef,studioDesign,plan});
    // Stand in for the open app, which claims a request and reports what it shows.
    const screen=studioRef.parent.doc('live_assistant');
    const stopScreen=screen.onSnapshot(snap=>{
      const row=snap.data();
      if(row?.status!=='waiting')return;
      const command=JSON.parse(row.command);
      const state={page:'studio',siteId:fixture.siteA,step:command.step??'base',background:'satellite',imageShown:true,layers:['water'],
        panels:command.panels??'shown',view:null,selected:[],onScreen:true};
      void screen.set({...row,status:'done',reply:JSON.stringify({ok:true,state})});
    });
    try{
      const moved=await tool(studioClient,'control_live_app',{siteId:fixture.siteA,step:'water',panels:'hidden'});
      ok(moved.done&&moved.showing.step==='water'&&moved.showing.panels==='hidden','one request moves the open app');
      ok((await tool(studioClient,'get_live_app')).showing.siteId===fixture.siteA,'the open app reports what it shows');
      await tool(studioClient,'control_live_app',{siteId:fixture.siteB},true);
    }finally{stopScreen();}
    const options=await tool(studioClient,'compare_garden_layouts',{siteId:fixture.siteA,expectedRevision:plan.revision,options:[{moves:[{itemId:'tank-a',x:0.65,y:0.30}]}]});
    ok(!options.saved && !!options.reviewUrl,'proposed symbol gets a review link only');
  } finally {await studioClient.close();}
  for (const name of ['docs/ASSISTANT-TOOL-AUDIT.md','plugins/imbewu-field/skills/field-work/SKILL.md']) {
    const doc = fs.readFileSync(require('node:path').join(__dirname, '..', name), 'utf8');
    for (const action of advertised) assert.ok(doc.includes('`'+action+'`'), name+' must cover '+action);
  }
  assert.deepEqual([...advertised].filter(name=>!exercised.has(name)).sort(),[...MAP_TOOLS,...PORTFOLIO_TOOLS,...OWNER_TOOLS].filter(name=>advertised.has(name)).sort(),'every advertised MCP tool needs at least one successful call, here or in the --maps, --network or --owner-records run');
  for (const [name,n] of [...exercised.entries()].sort()) console.log(['TOOL',name,n,'sign-in required','unknown argument rejected'].join(' | '));
  fs.writeFileSync('/tmp/imbewu-connector-test-browser.json', JSON.stringify({ user: users['connector-a'], consentUrl: fresh.consentUrl, resource, fixture }), { mode: 0o600 });
  console.log(JSON.stringify({ checks, tools:exercised.size, outcome: 'passed', fixture: 'isolated Firebase auth/firestore/storage emulators', original: 'bounded authorised JPG, exact bytes verified', productionWrites: 0 }));
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => db.terminate());
