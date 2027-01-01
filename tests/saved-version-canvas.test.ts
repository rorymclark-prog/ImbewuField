import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { compileActualComponent } from './account-ui-renderer.ts';
import { DESIGN_LAYER_KEYS } from '../lib/design-elements.ts';
import { designBaseMode, activeBaseMPerPx, scaledMPerPx } from '../lib/design-canvas.ts';
import { analysisView } from '../lib/analysis-layers.ts';
import { frameKey } from '../lib/studio-photo-history.ts';

const frame = { centerLng:31, centerLat:-29, zoom:18, imgW:960, imgH:640, mPerPx:0.4 };
const siteId = 'site:-29.00000,31.00000';
const plan = { siteId, frame, rev:1, step:'water', updatedAt:'2026-01-01', items:[], zones:[], lines:[] };
const another = { ...plan, frame:{...frame, zoom:19, mPerPx:0.2}, rev:2, zones:[{id:'zone-5', zone:5, points:[[0.1,0.1],[0.2,0.1],[0.2,0.2]]}] };
const AnalysisSwitches = () => null;
const sharedScope = {activeBaseMPerPx,scaledMPerPx,analysisView,AnalysisSwitches,largestStudioRing:()=>null,studioContours:()=>({note:'Synthetic contour guide'})};
const first = { id:'a'.repeat(64), siteId, name:'2019', rev:1, revision:'c'.repeat(64) };
const second = { id:'b'.repeat(64), siteId, name:'Future', rev:2, revision:'d'.repeat(64) };

test('switching a saved drawing keeps the original and uses read-only canvas props', async () => {
  const original = JSON.stringify(plan), calls:any[] = [], address:string[] = [];
  const location = {href:'https://example.test/design?flight=photo'};
  const Canvas = () => null;
  const scope = { ...sharedScope, React, ...React, DESIGN_LAYER_KEYS, designBaseMode, frameKey, DesignCanvas:Canvas,
    listStudioVersions:async () => [first,second], openStudioVersion:async (_uid:string, entry:any) => entry.id === second.id ? another : plan,
    window:{location,history:{state:{__NA:true},replaceState:(state:any,_t:any,url:string) => { assert.equal(state,null,'Next must receive a native history update, not its own router state'); address.push(url); location.href = new URL(url, location.href).href; }}}, URL };
  const Viewer = compileActualComponent('components/design/SavedVersionCanvas.tsx','SavedVersionCanvas',scope);
  let renderer!:ReactTestRenderer;
  await act(async () => { renderer = create(React.createElement(Viewer,{initial:{entry:first,plan},user:{uid:'owner'},flight:'photo',selected:(v:any)=>calls.push(v),close:()=>{}})); });
  const select = renderer.root.findByProps({'aria-label':'Choose saved design'});
  await act(async () => { select.props.onChange({target:{value:second.id}}); });
  const canvas = renderer.root.findByType(Canvas);
  assert.equal(canvas.props.state.rev,2);
  assert.deepEqual(canvas.props.historySession.registrationFrame, another.frame);
  assert.equal(canvas.props.state.zones[0].id,'zone-5');
  canvas.props.onChange({...another,rev:99});
  assert.equal(JSON.stringify(plan),original);
  assert.equal(another.rev,2);
  assert.equal(canvas.props.selectedId,null);
  assert.equal(canvas.props.readOnly,true);
  assert.equal(calls[0].entry.id,second.id);
  assert.match(address.at(-1)!, /flight=photo/);
  assert.match(address.at(-1)!, new RegExp('versionId='+second.id));
  canvas.props.historySession.onFlightChange('another-photo');
  assert.match(address.at(-1)!, /flight=another-photo/);
  assert.match(address.at(-1)!, new RegExp('versionId='+second.id));
  const water = renderer.root.findAllByType('button').find(b => b.children.includes('water'))!;
  await act(async () => water.props.onClick());
  assert.equal(renderer.root.findByType(Canvas).props.activeLayers.water,false);
  assert.equal(water.props['aria-pressed'],false);
  assert.equal(water.props.style.background,'white');
  await act(async () => water.props.onClick());
  assert.equal(water.props['aria-pressed'],true);
  assert.equal(water.props.style.background,'#174b39');
  await act(async () => water.props.onClick());
  const controls = renderer.root.findByType(AnalysisSwitches);
  assert.equal(controls.props.roofFrame.state.rev,2);
  const startView = controls.props.view;
  await act(async()=>controls.props.change({...startView,sector:true,water:true,contours:true}));
  const analyzed = renderer.root.findByType(Canvas).props;
  assert.equal(analyzed.activeLayers.sector,true);
  assert.equal(analyzed.activeLayers.contours,true);
  assert.equal(analyzed.analysis.water,true);
  assert.equal(analyzed.activeLayers.water,false,'map features and water analysis are independent');
  assert.equal(startView.sector,false,'saved viewer changes only its own analysis preference');
  assert.equal(JSON.stringify(plan),original);
  await act(async () => renderer.unmount());
});

test('a satellite background is shown only when its coordinate frame matches the saved version', async () => {
  const Canvas = () => null;
  const scope = { ...sharedScope, React, ...React, DESIGN_LAYER_KEYS, designBaseMode, frameKey, DesignCanvas:Canvas,
    listStudioVersions:async () => [first], openStudioVersion:async () => plan,
    window:{location:{href:'https://example.test/design'},history:{state:null,replaceState:()=>{}}}, URL };
  const Viewer = compileActualComponent('components/design/SavedVersionCanvas.tsx','SavedVersionCanvas',scope);
  let renderer!:ReactTestRenderer;
  const props = {initial:{entry:first,plan},user:{uid:'owner'},flight:'',selected:()=>{},close:()=>{}};
  await act(async () => { renderer = create(React.createElement(Viewer,{...props,currentFrame:{...frame,satDataUrl:'safe-image'}})); });
  assert.equal(renderer.root.findByType(Canvas).props.frame.satDataUrl,'safe-image');
  await act(async () => renderer.update(React.createElement(Viewer,{...props,currentFrame:{...frame,centerLng:32,satDataUrl:'wrong-image'}})));
  assert.equal(renderer.root.findByType(Canvas).props.frame.satDataUrl,null);
  await act(async () => renderer.unmount());
});

test('a saved-design access prompt uses a modal and keeps the requested return address', async () => {
  const dialog = {open:false, showModal(){this.open=true}, close(){this.open=false}};
  const Link = ({href,children}:any) => React.createElement('a',{href},children);
  const Access = compileActualComponent('components/design/SavedVersionAccess.tsx','SavedVersionAccess',{React,...React,Link});
  let renderer!:ReactTestRenderer, closed=0;
  await act(async () => { renderer = create(React.createElement(Access,{loading:false,signedIn:false,loginHref:'/login?from=saved',close:()=>closed++}), {createNodeMock:element => element.type === 'dialog' ? dialog : null}); });
  assert.equal(dialog.open,true);
  assert.equal(renderer.root.findByType('a').props.href,'/login?from=saved');
  await act(async () => renderer.root.findByType('button').props.onClick());
  assert.equal(closed,1);
  await act(async () => renderer.unmount());
  assert.equal(dialog.open,false);
});

test('returning from a saved design synchronises the router and never reopens a stale version link', () => {
  const page = readFileSync(new URL('../app/design/page.tsx', import.meta.url), 'utf8');
  const versionActions = page.slice(page.indexOf('  function openFullVersion('), page.indexOf('  const phoneRivierOverview'));
  assert.equal((versionActions.match(/window\.history\.replaceState\(null,/g) ?? []).length, 3);
  assert.doesNotMatch(versionActions, /replaceState\(window\.history\.state/);
  const close = versionActions.slice(versionActions.indexOf('function closeFullVersion'), versionActions.indexOf('function closeVersions'));
  assert.match(close, /setVersions\(null\)/);
  assert.match(close, /setFullVersion\(null\)/);
  assert.match(close, /searchParams\.delete\('versionId'\)/);
  assert.match(page, /versionLink !== new URLSearchParams\(window\.location\.search\)\.get\('versionId'\)/);
});

test('working drawing shortcuts cannot edit behind the saved design modal', () => {
  const page = readFileSync(new URL('../app/design/page.tsx', import.meta.url), 'utf8');
  const shortcuts=page.slice(page.indexOf('  // Desktop keyboard shortcuts for the canvas'),page.indexOf('  // Step navigation must NOT push an undo entry'));
  assert.match(shortcuts,/const onKey = \(e: KeyboardEvent\) => \{\s*\/\/[^\n]*\n\s*\/\/[^\n]*\n\s*if \(document\.querySelector\('dialog\[open\]'\)\) return;/);
  assert.ok(shortcuts.indexOf("querySelector('dialog[open]')")<shortcuts.indexOf('handleUndo()'));
});

test('the preview fixture is isolated from accounts and uses the real read-only canvas', async () => {
  const page=readFileSync(new URL('../app/design/saved-version-review/page.tsx',import.meta.url),'utf8');
  assert.match(page,/process\.env\.VERCEL_ENV !== 'preview'\) notFound\(\)/);
  const fixturePage=readFileSync(new URL('../app/design/saved-version-review/review.tsx',import.meta.url),'utf8');
  assert.match(fixturePage,/synthetic review must never request an account token/i);
  assert.doesNotMatch(fixturePage,/firebase\/|\/api\/assistant|fetch\(/);
  const canvas=readFileSync(new URL('../components/design/DesignCanvas.tsx',import.meta.url),'utf8');
  assert.match(canvas,/const canMoveLayers = .*=> !readOnly &&/);
  assert.match(canvas,/if \(!readOnly && tool === 'select' && \(e\.shiftKey/);
  assert.match(canvas,/opacity=\{readOnly \|\| owned \|\|/);
  assert.match(canvas,/opacity=\{\(readOnly \|\| owned \? 1 : LOCKED_OPACITY\)/);
  assert.match(canvas,/pointerEvents: !readOnly && owned \? 'auto' : 'none'/);
  const {first,second}=JSON.parse(readFileSync(new URL('./fixtures/saved-version-review.json',import.meta.url),'utf8'));
  const {mapMarks}=await import('../functions/src/connector/map-marks.ts');
  for(const [plan,counts] of [[first,{zones:1,planting:1}],[second,{zones:2,planting:3}]] as const){
    const original=JSON.stringify(plan);
    const projector=(x:number,y:number):[number,number]=>[x*plan.frame.imgW,y*plan.frame.imgH];
    const zones=mapMarks(plan,'zones',projector),planting=mapMarks(plan,'planting',projector);
    assert.equal(zones.count,counts.zones);assert.equal(planting.count,counts.planting);
    for(const z of plan.zones)assert.ok(zones.svg.includes('points="'+z.points.map(([x,y]:[number,number])=>projector(x,y).join(',')).join(' ')+'"'));
    for(const bed of plan.items)assert.ok(planting.svg.includes(' '+projector(bed.x,bed.y).join(' ')+')"'));
    for(const line of plan.lines)assert.ok(planting.svg.includes('points="'+line.points.map(([x,y]:[number,number])=>projector(x,y).join(',')).join(' ')+'"'));
    assert.equal(JSON.stringify(plan),original);
  }
});

test('split-screen preview uses a genuine narrow viewport and the layer controls can scroll', () => {
  const fixture = readFileSync(new URL('../app/design/saved-version-review/review.tsx',import.meta.url),'utf8');
  assert.match(fixture,/src="\/design\/saved-version-review\?garden=b"/);
  assert.match(fixture,/width:'min\(680px, 100%\)'/);
  const viewer=readFileSync(new URL('../components/design/SavedVersionCanvas.tsx',import.meta.url),'utf8');
  assert.match(viewer,/maxHeight:'min\(30vh, 156px\)',overflowY:'auto'/);
});

test('MCP never turns a building into a numbered zone or a proposal into recorded fencing', async () => {
  const {mapMarks}=await import('../functions/src/connector/map-marks.ts');
  const points=[[0,0],[1,0],[1,1]];
  const plan={frame:{imgW:100,imgH:100},items:[],
    zones:[{points,zone:4,feature:'house',status:'existing'},{points,zone:2,status:'proposed'},
      {points,zone:1,feature:'veg_garden',status:'existing'}],
    lines:['existing','proposed'].map(status=>({kind:'fence',status,points}))};
  const paint=(sheet:string)=>mapMarks(plan,sheet,(x,y)=>[x,y]);
  const zones=paint('zones');
  assert.equal(zones.legend.filter(x=>x.label.startsWith('Zone ')).length,1);
  assert.doesNotMatch(JSON.stringify(paint('whole').legend),/Zone 2/);
  for (const sheet of ['zones','water','planting','earthworks','sector']) {
    const view=paint(sheet);
    assert.equal(view.legend.find(x=>x.label==='Fence')?.count,1,sheet);
    assert.equal(view.legend.find(x=>x.label==='Fence')?.recorded,1);
    assert.equal((view.svg.match(/<polygon/g)??[]).length,Number(['sector','zones','planting'].includes(sheet)));
  }
  assert.doesNotMatch(JSON.stringify(paint('sector').legend), /Veg garden/);
  assert.match(JSON.stringify(paint('planting').legend), /Veg garden/);
  assert.equal(paint('structures').legend.find(x=>x.label==='Fence')?.count,2);
});

test('a busy whole-garden key keeps the last categories and separates recorded beds from proposed beds', async () => {
  const { mapKeyRows } = await import('../functions/src/connector/map-text.ts');
  const rows = Array.from({ length: 31 }, (_, i) => ({
    label: i === 30 ? 'Pump & Filter' : 'Feature ' + i,
    color: '#143e33', recorded: 9, proposed: 1, count: 10,
  }));
  const svg = mapKeyRows(rows, true);
  assert.match(svg, />Pump &amp; Filter</);
  assert.equal(svg.match(/>9<\/text>/g)?.length, rows.length);
  assert.equal(svg.match(/>1<\/text>/g)?.length, rows.length);
  const ys = Array.from(svg.matchAll(/<rect x="995" y="(\d+)"/g), m => Number(m[1]));
  assert.equal(ys.length, rows.length);
  assert.ok(ys.every((y, i) => y < 800 && (!i || y - ys[i - 1] >= 18)));
  const unknown = mapKeyRows([{ ...rows[0], recorded: 0 }], false);
  assert.match(unknown, />Total</);
  assert.match(unknown, />10</);
  assert.doesNotMatch(unknown, />Proposed</);
  const longer = mapKeyRows([...rows, ...rows], true);
  const hidden = Number(longer.match(/\+(\d+) categories/)?.[1]);
  assert.equal((longer.match(/<rect /g)?.length ?? 0) + hidden, rows.length * 2);
});
