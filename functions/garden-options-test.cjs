// Exercise the real MCP schema, grant refresh and URL without contacting Firebase.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { connectorTools } = require('./lib/functions/src/connector/tools.js');
const { assertSite, hash } = require('./lib/functions/src/connector/policy.js');

test('compare_garden_layouts returns a private draft for the selected site only', async () => {
  const siteId = 'site:-30.00000,30.00000';
  const state = { siteId, frame:{ imgW: 800, imgH: 400 }, rev: 1, items:[
    { id:'ref', defId:'jojo_1000', x:.25, y:.25, status:'existing', note:'private text' },
    { id:'bed', defId:'veg_bed', x:.75, y:.25, status:'proposed' },
  ] };
  const ctx = { grantId:'connection', grant:{uid:'user',scopes:['field:read'],siteIds:[siteId]},profile:{} };
  const live = structuredClone(ctx);
  const store = {
    context: async () => structuredClone(live),
    requireSite: async (c,id) => { assertSite(c.grant,id); return {lat:-30,lon:30}; },
    map: (uid, key) => {
      assert.equal(uid, 'user');
      assert.equal(key, 'design_canvas');
      return { get: async () => ({ data: () => ({designCanvasJson: JSON.stringify({[siteId]:state})}) }) };
    },
  };
  const server = connectorTools(store, {}, ctx, 'https://app.example/api/assistant');
  const client = new Client({name:'review-test',version:'1'});
  const [a,b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(b);
    await client.connect(a);
    const name = 'compare_garden_layouts';
    assert.equal((await client.listTools()).tools.find(t=>t.name===name).annotations.readOnlyHint,true);
    const read = await client.callTool({name:'get_design',arguments:{siteId}});
    const args = {siteId,expectedRevision:read.structuredContent.revision,anchorId:'ref',options:[{moves:[{itemId:'bed',x:.25,y:.75}]}]};
    const call = (overrides = {}) => client.callTool({name, arguments:{...args,...overrides}});
    const result = await call();
    assert.ok(!result.isError, result.content[0].text);
    const resultData = result.structuredContent;
    assert.equal(resultData.saved,false);
    assert.equal(resultData.layouts[0].differences[0].changeToReferencePercent,-50);
    const url = new URL(resultData.reviewUrl);
    assert.equal(url.origin + url.pathname,'https://app.example/design');
    assert.equal(url.search,'?lat=-30&lon=30');
    assert.ok(url.hash.startsWith('#garden-options='));
    const body = Buffer.from(url.hash.split('=')[1],'base64url').toString();
    assert.doesNotMatch(body,/private text|user|jojo_1000/);
    const {request,stamp} = JSON.parse(body);
    assert.deepEqual(request,{anchorId:'ref',options:args.options});
    assert.equal(stamp,hash(JSON.stringify([1,'user',state,request])));
    assert.equal((await call({siteId:'unauthorised'})).isError,true);
    assert.equal((await call({apply:true})).isError,true);
    assert.equal((await call({anchorId: 'bed'})).isError,true);
    state.rev++;
    assert.match((await call()).content[0].text,/409/);
    live.grant.scopes = [];
    assert.match((await call()).content[0].text,/field:read/);
  } finally { await client.close(); await server.close(); }
});
