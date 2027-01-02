import test from 'node:test';
import assert from 'node:assert/strict';
import { addVersion, readVersion, readVersionIndex, versionKey, versionIndexKey, type VersionEntry } from '../lib/design-versions.ts';
import { versionForEditing } from '../lib/studio-version-restore.ts';
import { markPrompt, changeMapNote, finishSketch, type MapSketchNote } from '../lib/map-sketch.ts';
import type { DesignCanvasState } from '../lib/design-canvas.ts';

const siteId = 'site:-29.00000,31.00000';
const plan: DesignCanvasState = {
  siteId, rev: 3, updatedAt: '2026-03-01T00:00:00Z', step: 'water',
  frame: { centerLng:31, centerLat:-29, zoom:18, imgW:960, imgH:640, mPerPx:0.4 },
  items: [{ id:'tank', defId:'jojo_2500', x:0.2, y:0.3 }], lines:[], zones:[],
};
const entry: VersionEntry = {
  id:'a'.repeat(64), siteId, placeId:'one', name:'Original', createdAt:plan.updatedAt,
  revision:'b'.repeat(64), sourceRevision:'b'.repeat(64), rev:3, author:'studio', items:1, zones:0, lines:0,
};
const original = JSON.stringify(plan);
test('a later assistant layout can never evict a saved original or take over its identity', () => {
  const first = addVersion([], entry, original);
  const next = {...entry, id:'c'.repeat(64), author:'assistant' as const, name:'More shade'};
  const second = addVersion(first.index.entries,next,original);
  assert.deepEqual(readVersionIndex(second.index,siteId,'one'), [next,entry]);
  assert.deepEqual(first.index.entries,[entry]);
  assert.equal(readVersion(first.version,entry),original);
  assert.throws(() => addVersion(second.index.entries,entry,original));
  assert.throws(() => addVersion([],entry,JSON.stringify({...plan, notes:'x'.repeat(910000)})));
  assert.notEqual(versionIndexKey(siteId), versionKey(entry.id));
  assert.throws(() => versionKey('../design_canvas'));
});
test('refuse to restore when another place reuses coordinates or the snapshot metadata disagrees', () => {
  const {index,version} = addVersion([],entry,original);
  assert.throws(() => readVersionIndex(index,siteId,'recreated'));
  assert.throws(() => readVersionIndex(index,'other','one'));
  assert.throws(() => readVersion(version,{...entry,name:'Something else'}));
  for (const patch of [{siteId:'other'}, {rev:4}, {items:[]}])
    assert.throws(() => readVersion({...version,canvasJson:JSON.stringify({...plan,...patch})},entry));
  assert.throws(() => readVersion({...version,canvasJson:'{"items":[],"items":[]}'},entry));
});
test('restoring keeps the current sync clock and navigation and leaves the original immutable', () => {
  const current = {...plan, step:'review' as const, rev:13, items:[]};
  const next = versionForEditing(current,plan);
  assert.equal(next.rev,13);
  assert.equal(next.step,'review');
  assert.deepEqual(next.items,plan.items);
  assert.equal(JSON.stringify(plan),original);
  assert.deepEqual(current.items,[]);
});
test('switches reject other sites, calibration changes and projections clipping real features', () => {
  assert.throws(() => versionForEditing(plan,{...plan,siteId:'elsewhere'}));
  assert.throws(() => versionForEditing(plan,{...plan,scaleFactor:1.2}));
  assert.throws(() => versionForEditing(plan,{...plan,baseMode:'blank'}));
  assert.throws(() => versionForEditing(plan,{...plan,frame:{...plan.frame,centerLat:0}}),/outside/);
  const wider = {...plan, frame:{...plan.frame,imgW:1920}};
  const fitted = versionForEditing(wider,plan);
  assert.ok(Math.abs(fitted.items[0].x - .35) < 1e-8);
  assert.equal(fitted.frame.imgW,1920);
});

test('a copy restores when only the photo kept behind the satellite differs', () => {
  const customBase = { url:'https://example.test/drone.jpg', mPerPx:0.4 } as NonNullable<DesignCanvasState['customBase']>;
  const kept: DesignCanvasState = {...plan, baseMode:'satellite', customBase};
  assert.equal(versionForEditing(kept,plan).customBase, null);
  assert.deepEqual(versionForEditing(plan,kept).customBase, customBase);
  const shown: DesignCanvasState = {...kept, baseMode:'photo'};
  assert.throws(() => versionForEditing(shown,{...shown, customBase:{...customBase, url:'other'}}));
});

test('pencil notes follow the same ground as the plan when reopening a wider view', () => {
  const note: MapSketchNote = {id:'n', text:'Swale?', points:[[.2,.3],[.6,.7]]};
  const marked = changeMapNote(plan, plan, 'n', note);
  assert.equal(marked.lines.length, 0);
  assert.equal(marked.items, plan.items);
  assert.equal(plan.mapSketchNotes, undefined);
  const reopened = versionForEditing({...plan,frame:{...plan.frame,imgW:1920}}, marked);
  assert.deepEqual(reopened.mapSketchNotes?.[0].points[0], [reopened.items[0].x,reopened.items[0].y]);
  assert.equal(reopened.mapSketchNotes?.[0].text, note.text);
  assert.deepEqual(changeMapNote(marked, marked, 'n', null).mapSketchNotes, []);
  assert.throws(() => changeMapNote(marked, plan, 'n', note));
  assert.throws(() => changeMapNote({...plan,rev:4}, plan, 'n', note));
  assert.throws(() => changeMapNote({...plan,siteId:'elsewhere'}, plan, 'n', note));
  assert.throws(() => changeMapNote(plan, plan, 'n', {...note, text:'  '}));
});

test('a pen tap is not a line and long strokes retain their ends and turns', () => {
  assert.deepEqual(finishSketch([[.5,.5],[.5,.5]], 960,640), []);
  assert.deepEqual(finishSketch([[.5,.5],[1.5,.5]], 960,640), []);
  const path = Array.from({length:501}, (_,i): [number,number] => [i/500, i%2 ? .4 : .6]);
  const reduced = finishSketch(path,960,640);
  assert.ok(reduced.length <= 80 && reduced.length > 2);
  assert.deepEqual(reduced.at(-1),path.at(-1));
  assert.deepEqual(reduced[0],path[0]);
  assert.deepEqual(finishSketch([[0,0],[.5,0],[1,0],[1,1]],960,640), [[0,0],[1,0],[1,1]]);
});

import { reviewDesignLayout, reviewMapSketches } from '../lib/design-layout-review.ts';

test('a historical symbol, a proposed strip and a rotated drip line describe one growing space', () => {
  const box = (id:string, low:number, high:number) => ({
    id, feature:'veg_garden', points:[[low,low],[high,low],[high,high],[low,high]],
  });
  const garden = {
    frame:{ imgW:200, imgH:100, mPerPx:0.1 },
    zones:[box('cover',0.1,0.9),box('strip',0.3,0.7)],
    items:[
      { id:'stone', defId:'raised_bed', status:'existing', x:0.5, y:0.5, wM:1, hM:4, rot:90 },
      { id:'new', defId:'raised_bed', status:'proposed', x:0.15, y:0.15 },
      { id:'curved', defId:'keyhole_bed', x:0.75, y:0.75 },
    ],
    lines:[
      { id:'supply', kind:'pipe', points:[[0.5,0],[0.5,1]] },
      { id:'across', kind:'drip', status:'proposed', points:[[0.35,0.5],[0.65,0.5]] },
      { id:'miss', kind:'drip', status:'existing', points:[[0.5,0.25],[0.5,0.75]] },
      { id:'channel', kind:'swale', points:[[0,0.6],[1,0.6]] },
    ],
  };
  const saved = structuredClone(garden);
  const review = reviewDesignLayout(garden);
  assert.deepEqual(garden, saved);
  assert.ok('nestedPlots' in review);
  assert.deepEqual(review.nestedPlots,[{id:'strip', inside:['cover']}]);
  assert.deepEqual(review.bedChecks?.[0], {
    id:'stone',status:'existing',plotIds:['cover','strip'],check:'line-overlaps-symbol',
    drip:[{id:'across',status:'proposed'}],
  });
  assert.equal(review.bedChecks?.[1].check,'no-matching-line');
  assert.equal(review.bedChecks?.[2].check,'manual-review');
  assert.deepEqual(review.pipeLines,{existing:0,proposed:0,unknown:1});
  assert.deepEqual(review.earthworkOverlaps?.map(e=>e.zoneId),['cover','strip']);
  // Crossing just the short side does not meet Studio's length rule.
  // Turning a bed swaps which of two full-length lines runs along it.
  garden.items[0].rot = 0;
  const turned = reviewDesignLayout(garden);
  assert.ok('bedChecks' in turned);
  assert.ok('drip' in turned.bedChecks[0]);
  assert.deepEqual(turned.bedChecks[0].drip.map(d=>d.id), ['miss']);
});

test('a path can cross a fence and growing area without reaching a building or proving a gate', () => {
  const garden = {
    frame:{imgW:400,imgH:100,mPerPx:1},
    items:[{id:'west',x:0.05,y:0.5},{id:'north',x:0,y:0.4}],
    lines:[
      {id:'walk',kind:'path',points:[[0,0.5],[1,0.5]]},
      {id:'barrier',kind:'fence',points:[[0.2,0],[0.2,1]]},
    ],
    zones:[
      {id:'garden',feature:'veg_garden',points:[[0.3,0.2],[0.7,0.2],[0.5,0.8]]},
      {id:'house',feature:'house',points:[[0,0],[1,0],[0.5,0.25]]},
    ],
  };
  const result = reviewDesignLayout(garden);
  assert.ok('walks' in result);
  const path = result.walks[0];
  assert.equal(path?.start.nearestItemId,'north');
  assert.deepEqual(path?.buildingIds,[]);
  assert.deepEqual(path?.crossingIds,['barrier']);
  assert.deepEqual(path?.plotIds,['garden']);
  assert.equal(reviewDesignLayout({...garden, items:Array.from({length:400},(_,i)=>({id:String(i),x:0,y:0}))}).available,false);
});

test('numbered Pen strokes locate crossings, traces and enclosed areas on the whole drawing', () => {
  const drawing = {
    frame:{imgW:400,imgH:100,mPerPx:1},
    items:[{id:'close',x:0,y:0.4},{id:'far',x:0.05,y:0.5},{id:'end',x:1,y:0.5}],
    lines:[
      {id:'path',status:'existing',points:[[0.4,0],[0.4,1]]},
      {id:'pipe',status:'proposed',points:[[0.8,0.5],[0.6,0.5]]},
      {id:'offset',points:[[0.1,0.51],[0.9,0.51]]},
    ],
    zones:[{id:'plot',points:[[0.2,0.2],[0.8,0.2],[0.8,0.8],[0.2,0.8]]}],
  };
  const notes:MapSketchNote[] = [
    {id:'cross',text:'untrusted comment',points:[[0,0.5],[1,0.5]]},
    {id:'inside',text:'not a surveyed boundary',points:[[0.5,0.4],[0.6,0.4]]},
    {id:'bend',text:'turn back',points:[[0,0.3],[0.3,0.3],[0,0.4]]},
  ];
  const before = structuredClone({drawing,notes});
  const result = reviewMapSketches(drawing,notes);
  assert.ok(result.available && result.marks);
  assert.deepEqual(result.marks[0],{number:1,noteId:'cross',startNearestItemId:'close',endNearestItemId:'end',
    lines:[{id:'path',status:'existing'},{id:'pipe',status:'proposed'}],zones:[{id:'plot',status:'unknown'}]});
  assert.deepEqual(result.marks.slice(1).map(m => [m.number,m.lines,m.zones]),[
    [2,[],[{id:'plot',status:'unknown'}]],[3,[],[{id:'plot',status:'unknown'}]],
  ]);
  assert.ok(!JSON.stringify(result).includes(notes[0].text));
  assert.deepEqual({drawing,notes},before);
});

test('missing landmarks and oversized Pen results never imply a verified clear route', () => {
  const empty = {frame:{imgW:400,imgH:100,mPerPx:1},items:[],lines:[],zones:[]};
  const notes:MapSketchNote[] = [{id:'walk',text:'question',points:[[0,0],[1,1]]}];
  const emptyReview = reviewMapSketches(empty,notes);
  assert.equal(emptyReview.available,true);
  const mark = emptyReview.marks[0];
  assert.equal(mark?.startNearestItemId,null);
  assert.equal(mark?.endNearestItemId,null);
  const lines = Array.from({length:300},(_,i)=>({id:String(i).padStart(80,'a'),points:[[0,1],[1,0]]}));
  for (const rows of [lines, [...lines,...lines]]) {
    const result = reviewMapSketches({...empty,lines:rows},notes);
    assert.equal(result.available,false);
    assert.equal(Object.hasOwn(result,'marks'),false);
    assert.match(result.reason,/inspect paged/i);
  }
});

test('copying a Pen request keeps the saved mark separate from authority to draw or save', () => {
  const discuss = markPrompt('Workshop', 'mark-42', 'discuss', 'save now');
  assert.match(discuss, /map note mark-42/);
  assert.match(discuss, /Make no changes/);
  assert.doesNotMatch(discuss, /save now|apply=true/);
  for (const kind of ['driveway', 'path', 'swale', 'other'] as const) {
    const prompt = markPrompt('Workshop', 'mark-42', kind, 'orchard');
    assert.match(prompt, /get_design .*positions.*mark-42/);
    assert.ok(prompt.includes(kind === 'other' ? 'orchard' : kind));
    assert.match(prompt, /apply=false/);
    assert.match(prompt, /Do not save a version/);
    assert.match(prompt, /separate design option/);
    if (kind !== 'other') assert.doesNotMatch(prompt, /orchard/);
  }
  assert.equal(markPrompt('Workshop', 'mark-42', 'other', '  '), '');
  assert.match(markPrompt('Workshop', 'mark-42', 'driveway'), /area.*centreline.*width/);
  assert.match(markPrompt('Workshop', 'mark-42', 'swale'), /Do not assume it follows a contour/);
});

import { analysisView, noonOffset, windForOverlay, layerNames } from '../lib/analysis-layers.ts';
import { analysisLink, analysisMark, taggedText, layerForTopic, analysisTopics } from '../lib/map-sketch.ts';
import { deriveSectorModel } from '../lib/sector.ts';

test('all eight analysis views keep the chosen site and version separate from the drawing', () => {
  for (const lat of [-28, 17]) for (let mask=0; mask<8; mask++) {
    const layers = layerNames.filter((_,index)=>mask & (1<<index));
    const link = new URL(analysisLink('https://example.org',{lat,lon:30},layers,entry.id));
    assert.equal(link.searchParams.get('lat'),String(lat));
    assert.equal(link.searchParams.get('versionId'),entry.id);
    const view = analysisView(link.searchParams.get('analysis'));
    assert.deepEqual(layerNames.filter(k=>view[k]),layers);
    assert.equal(view.height,'');
  }
  assert.equal(analysisView('watermark,other').water,false);
  assert.equal(JSON.stringify(plan),original);
});

test('Pen checks round trip through versions without becoming structures or survey facts',()=>{
  const points:MapSketchNote['points']=[[0.2,0.3],[0.5,0.6]];
  for (const topic of analysisTopics) {
    const note={id:'review',points,text:taggedText(topic,'arrow','verify on site')};
    const updated=changeMapNote(plan,plan,note.id,note);
    const read=analysisMark(updated.mapSketchNotes![0]);
    assert.equal(read?.layer,layerForTopic(topic));
    assert.equal(read?.label,'verify on site');
    assert.deepEqual(read?.points,points);
    assert.deepEqual(updated.items,plan.items);
    assert.deepEqual(updated.zones,plan.zones);
    assert.equal(analysisMark({...note,text:'ordinary note'}),null);
    assert.equal(analysisMark({...note,text:taggedText(topic,'area','missing a corner')}),null);
  }
  assert.equal(layerForTopic('runoff'),'water');
  assert.equal(layerForTopic('dust'),'sector');
  assert.equal(layerForTopic('shade'),'shade');
  assert.equal(JSON.stringify(plan),original);
});

test('regional directions outrank conflicting means and seasonal shadow offsets reverse across hemispheres',()=>{
  const model=deriveSectorModel({climate:{windFromSummer:'ESE'}},-27.66,31.95);
  assert.equal(windForOverlay(model,'summer')?.fromLabel,'NE');
  assert.equal(model.windSummer?.fromLabel,'ESE');
  assert.equal(windForOverlay({...model,namedWind:[]},'summer'),null);
  assert.equal(windForOverlay(model,'winter')?.fromLabel,'SW');
  assert.equal(noonOffset(model.solar.winter,'',0.2),null);
  assert.ok(noonOffset(model.solar.winter,'2',0.2)!>0);
  assert.ok(noonOffset(deriveSectorModel(null,42,10).solar.winter,'2',0.2)!<0);
  assert.equal(noonOffset(model.solar.summer,'2',0),null);
});

import { contourExtent, computeContourLines } from '../lib/contours.ts';

test('closed fence runs can clip a terrain guide without moving a corner or becoming a property boundary',()=>{
  type Point=[number,number];
  const fence=(...points:Point[])=>({kind:'fence',status:'existing',points});
  const runs=[fence([0,0],[1,0]),fence([0,1],[1,1]),fence([1,1],[1,0]),fence([0,1],[0,0])];
  const before=structuredClone(runs);
  const ring=contourExtent([],runs);
  assert.deepEqual(ring,[[0,0],[1,0],[1,1],[0,1]]);
  assert.ok(computeContourLines(4,36,ring,0.2,960,640).lines.length>0);
  assert.deepEqual(contourExtent([],runs.slice(1)),[]);
  assert.deepEqual(contourExtent([],[...runs.slice(1),{...runs[0],status:'proposed'}]),[]);
  assert.deepEqual(contourExtent([],[...runs,fence([0,1],[1,0])]),[]);
  assert.deepEqual(contourExtent([],[...runs.slice(1),fence([0,0],[1,0.00001])]),[]);
  assert.deepEqual(contourExtent(ring.slice(0,3),runs),ring.slice(0,3));
  assert.deepEqual(runs,before);
});

test('contours can be requested on their own or with any set of analysis layers',()=>{
  for(let mask=0;mask<16;mask++){
    const layers=layerNames.filter((_,index)=>mask & (1<<index));
    const link=new URL(analysisLink('https://example.org',{lat:-28,lon:30},layers,entry.id));
    const view=analysisView(link.searchParams.get('analysis'));
    assert.deepEqual(layerNames.filter(k=>view[k]),layers);
    assert.equal(view.contours,layers.includes('contours'));
  }
  assert.equal(analysisView('contours').water,false);
});

import { putDrainage, readDrainage, linkWarning, type DrainageRecord } from '../functions/src/connector/roof-drainage.ts';

test('a removed tank or a proposed roof cannot silently become an observed connection',()=>{
  const row:DrainageRecord={id:'a',roof:'West side',period:'current',gutter:'unknown',downpipe:'partial',
    destination:'tank',tankId:'tank',evidence:'Test observation'};
  const state={items:[{id:'tank',defId:'jojo_5000'}],zones:[{id:'roof',feature:'house',status:'proposed'}]};
  const records=putDrainage(state,row,false);
  assert.deepEqual(readDrainage(JSON.parse(JSON.stringify(records))),[row]);
  assert.match(linkWarning({...state,items:[]},row),/tank/);
  assert.throws(()=>putDrainage(state,{...row,roofId:'roof'},false),/Proposed/);
  assert.throws(()=>putDrainage(state,{...row,date:'2026-02-31'},false));
  assert.throws(()=>putDrainage({...state,roofDrainage:[row,row]},row,true),/Unreadable/);
  assert.throws(()=>putDrainage({...state,items:[{id:'tank',defId:'tap'}]},row,false),/tank/);
  assert.deepEqual(readDrainage(undefined),[]);
  assert.equal(readDrainage([{...row,unexpected:'lost'}]),null);
});
