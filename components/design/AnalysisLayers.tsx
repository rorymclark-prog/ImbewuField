'use client';

import { layoutCanvasLabels, type CanvasLabelOut } from '@/lib/canvas-labels';
import { Check } from 'lucide-react';

import { RoofDrainage, type WaterEdit } from './RoofDrainage';
import { drainageTargets } from '../../functions/src/connector/roof-drainage';
import { useId, useState } from 'react';
import { layerNames, noonOffset, type AnalysisView } from '@/lib/analysis-layers';
import { analysisMark, readMapSketchNotes } from '@/lib/map-sketch';
import { designBaseMode, ringAreaOf, type DesignCanvasState } from '@/lib/design-canvas';
import { ELEMENTS_BY_ID } from '@/lib/design-elements';
import { authoritativeHouseFootprints, sameFootprint } from '@/lib/house-footprints';
import { computeContourLines, contourExtent } from '@/lib/contours';
import { CONTOUR_CASING, CONTOUR_CASING_EXTRA, CONTOUR_CORE, CONTOUR_CORE_MAJOR } from '@/lib/contour-cartography';
import type { SectorModel } from '@/lib/sector';
import { deriveSolar, isValidEarthLatitude } from '@/lib/solar';

type Pair = [number,number];
type RoofFrame = { state:DesignCanvasState; w:number; h:number; mPerPx:number; house?:Pair[] };

function tracedRoofs({state,w,h,mPerPx,house=[]}:RoofFrame) {
  return authoritativeHouseFootprints(state,{house}).map(points=>{
    const zone=state.zones.find(z=>z.feature==='house' && sameFootprint(z.points,points));
    const area=ringAreaOf(points)*w*h*mPerPx*mPerPx;
    return {points,roofId:zone?.id,status:zone?.status,area:area>0 && Number.isFinite(area) ? Number(area.toFixed(1))+' m²' : 'scale needed'};
  });
}

export interface AnalysisControls {
  waterEdit?: WaterEdit;
  roofFrame?: RoofFrame;
  readOnly?: boolean;
  terrainNote?: string;
  view: AnalysisView;
  change: (view:AnalysisView) => void;
  lat: number;
}

export function AnalysisSwitches({view,change,lat,roofFrame,terrainNote,waterEdit,readOnly}:AnalysisControls) {
  const [previous, remember] = useState<AnalysisView>();
  const update = (patch:Partial<AnalysisView>) => { remember(view); change({...view,...patch}); };
  const solar = isValidEarthLatitude(lat) ? deriveSolar(lat) : null;
  const sun = solar?.[view.season];
  const roofs = view.water && roofFrame ? tracedRoofs(roofFrame) : [];
  const roofKeys=roofFrame ? drainageTargets(roofFrame.state).roofs : [];
  const any = layerNames.some(k=>view[k]);
  return <section aria-label="Site analysis" style={{width:'100%',flex:'0 0 100%',boxSizing:'border-box',padding:10,
    background:'#f1f5ed',color:'#19382f',borderRadius:12,fontSize:13,lineHeight:1.45}}>
    <strong>Site analysis</strong>
    <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:4,margin:'6px 0'}}>
      {layerNames.map(key=><button type="button" key={key} aria-pressed={view[key]}
        onClick={()=>update({[key]:!view[key]})} style={{flex:1,minHeight:42,padding:'4px 7px',border:'1px solid #296350',
          borderRadius:9,background:view[key]?'#174b39':'white',color:view[key]?'white':'#153e30',fontWeight:700,fontSize:13}}>
        {view[key] ? <Check aria-hidden size={14} strokeWidth={3} style={{verticalAlign:'-2px',marginRight:3}}/> : null}{{sector:'Sector',water:'Water',shade:'Shade',contours:'Contours'}[key]}
      </button>)}
    </div>
    {any && <>
      <label style={{display:'flex',alignItems:'center',gap:6}}>Opacity
        <input style={{flex:1,width:70,minWidth:50}} type="range" min={10} max={100} value={view.opacity}
          onChange={e=>update({opacity:Number(e.target.value)})}/>{view.opacity}%
      </label>
      {view.contours && <div>{terrainNote ?? 'Modelled contour direction only. Check levels on site.'}</div>}
      {view.sector && <div>Wind and fire are estimates. Check local conditions.</div>}
      {view.water && <div>
        {roofs.length ? <>Roof footprints (approx.)<div style={{overflowWrap:'anywhere',fontWeight:600}}>
          {roofs.map(r=>(roofKeys.find(k=>k.id===r.roofId)?.code ?? 'Base roof')+' '+r.area+(r.status==='proposed'?' proposed':'')).join(' · ')}
        </div></> : 'No traced roof footprints.'} Check gutters, tanks and overflow on site.
        {roofFrame && <RoofDrainage key={roofFrame.state.siteId} state={roofFrame.state} editor={waterEdit}/>}
      </div>}
      {view.shade && <div>
        <label>Solar noon <select style={{color:'#183b30',background:'white',padding:6,fontSize:16}} value={view.season}
          onChange={e=>update({season:e.target.value as AnalysisView['season']})}>
          <option value="winter">Winter</option><option value="equinox">Equinox</option><option value="summer">Summer</option>
        </select></label>
        <div>{sun && sun.shadowRatio !== null ? 'Shadow per metre of height · '+Number(sun.shadowRatio.toFixed(3))+' m'
          : 'No noon shadow estimate available.'}</div>
        <label>Test height (m) <input aria-label="Test height in metres" style={{width:75,fontSize:16,padding:5,color:'#183b30',background:'white'}}
          type="number" step="any" min="0" placeholder="Height" value={view.height} onChange={e=>update({height:e.target.value})}/></label>
        <div>One trial height for all outlined roofs and shade trees. Level ground, north up. Clear to hide projections.</div>
      </div>}
      <div>{!readOnly && 'Use Pen to mark a check. '}A ? marks a question. Dashed outlines show proposals.</div>
    </>}
    <div style={{display:'flex',gap:12}}>
      {any && <button type="button" style={{minHeight:36,color:'inherit',textDecoration:'underline'}} onClick={()=>update({sector:false,water:false,shade:false,contours:false})}>Hide analysis</button>}
      {previous && <button type="button" style={{minHeight:36,color:'inherit',textDecoration:'underline'}} onClick={()=>update(previous)}>Previous view</button>}
    </div>
  </section>;
}

// The roof and tank references share the same space as the building names.
// Give the canvas their actual anchors before placing any names, including
// when the farmer has hidden the ordinary labels but kept Water on.
export function waterReferences(frame: RoofFrame, scale: number) {
  const { state, w, h } = frame;
  const targets = drainageTargets(state);
  const keys = new Map([...targets.roofs, ...targets.tanks].map(t => [t.id, t.code]));
  const anchor = (text: string, cx: number, cy: number) => ({
    id: 'water:' + text, text, cx, cy, iconR: 0, gap: 0, pinned: true,
    w: (text.length * 11 + 4) * scale, h: 20 * scale, scale,
  });
  const result = [];
  for (const { roofId, points } of tracedRoofs(frame)) {
    const code = roofId && keys.get(roofId);
    if (!code || !points.length) continue;
    result.push(anchor(code, points.reduce((n,p) => n+p[0],0)*w/points.length,
      points.reduce((n,p) => n+p[1],0)*h/points.length));
  }
  for (const item of state.items) {
    const code = keys.get(item.id);
    if (!code || ELEMENTS_BY_ID[item.defId]?.category !== 'water') continue;
    const y = item.y * h;
    result.push(anchor(code, Math.max(15*scale, Math.min(w-15*scale, item.x*w)),
      y < 36*scale ? y+22*scale : y-22*scale));
  }
  return result;
}

export function AnalysisInk({state,view,model,w,h,mPerPx,house,references,positions}:RoofFrame & {
  view:AnalysisView; model:SectorModel|null;
  references?: ReturnType<typeof waterReferences>;
  positions?: ReadonlyMap<string, CanvasLabelOut>;
}) {
  if (!layerNames.some(k=>view[k])) return null;
  const sun = model?.solar[view.season];
  const northUp = designBaseMode(state)==='satellite';
  const shift = view.shade && sun && northUp ? noonOffset(sun,view.height,mPerPx) : null;
  const points = (ps:Pair[])=>ps.map(([x,y])=>x*w+','+y*h).join(' ');
  const water='#005c95', shade='#523980';
  const scale=Math.min(w,h)/640;
  const roofs=tracedRoofs({state,w,h,mPerPx,house});
  // The compact version preview has no surrounding Studio label pass.
  const codes = references ?? (view.water ? waterReferences({state,w,h,mPerPx,house},scale) : []);
  const placed = positions ?? new Map(layoutCanvasLabels(codes, 3*scale).map(p => [p.id, p]));
  const label = (x:number,y:number,text:string) => <text x={x} y={y} textAnchor="middle" fill="#102f2c" stroke="white"
    strokeWidth={3*scale} paintOrder="stroke" fontWeight="bold" fontSize={13*scale}>{text}</text>;
  return <g pointerEvents="none" opacity={view.opacity/100} data-analysis="true">
    {(view.shade || view.water) && roofs.map((z,index)=>{
      return <g key={index}>
        <title>{'Roof footprint ≈ '+z.area}</title>
        {shift!==null && shift!==0 && <g fill={shade} opacity=".42">
          {/* Project the walls as well as the roof so low winter sun cannot leave a gap. */}
          <polygon transform={'translate(0 '+shift+')'} points={points(z.points)}/>
          {z.points.map(([x,y],j)=>{
            const [a,b]=z.points[(j+1)%z.points.length];
            return <polygon key={j} points={points([[x,y],[a,b],[a,b+shift/h],[x,y+shift/h]])}/>;
          })}
        </g>}
        <polygon points={points(z.points)} fill={view.water?water:shade} fillOpacity=".12" stroke={view.water?water:shade}
          strokeWidth={2*scale} strokeDasharray={z.status==='proposed'?'6 3':undefined}/>
      </g>;
    })}
    {view.water && state.lines.filter(l=>['pipe','drip','swale','greywater'].includes(l.kind)).map(l=>
      <polyline key={l.id} points={points(l.points)} fill="none" stroke={water} strokeWidth={3*scale}
        strokeDasharray={l.status==='proposed'?'6 3':undefined}/>)}
    {(view.water || view.shade) && state.items.map(i=>{
      const def=ELEMENTS_BY_ID[i.defId];
      const wet=view.water && def?.category==='water';
      if (!wet && !(view.shade && def?.castsShade)) return null;
      const x=i.x*w,y=i.y*h;
      return <g key={i.id}>
        <circle cx={x} cy={y} r={10*scale} stroke={wet?water:shade} strokeWidth={2.5*scale} fill="none"
          strokeDasharray={i.status==='proposed'?'6 3':undefined}/>
        {!wet && shift!==null && <path d={'M'+x+' '+y+'v'+shift} stroke={shade} strokeWidth={4*scale}/>}
      </g>;
    })}
    {view.water && codes.map(({id, text, cx, cy, scale: size}) => {
      const pos = placed.get(id);
      if (!pos) return null;
      return <g key={id}>
        {Math.abs(pos.y-cy) > 0.01 && <line x1={cx} y1={cy} x2={pos.x} y2={pos.y}
          stroke={water} strokeWidth={size} />}
        <text data-water-reference={text} x={pos.x} y={pos.y} textAnchor="middle" dominantBaseline="central"
          fill="#102f2c" stroke="white" strokeWidth={3*size} paintOrder="stroke"
          fontWeight="bold" fontSize={13*size}>{text}</text>
      </g>;
    })}
    {view.shade && label(w/2,h-18*scale,!northUp?'Check north and scale on this base':!sun || sun.shadowRatio===null?'No noon estimate':
      'Noon · '+view.season+' · '+(shift===null?Number(sun.shadowRatio.toFixed(3))+' m per metre':Number((Math.abs(shift)*mPerPx).toFixed(2))+' m trial shadow'))}
    {readMapSketchNotes(state.mapSketchNotes).map(note=>{
      const mark=analysisMark(note);
      if (!mark || !view[mark.layer]) return null;
      const ps=mark.points, [x,y]=ps[0], [a,b]=ps[ps.length-2], [c,d]=ps[ps.length-1];
      const color={sector:'#86410b',water,shade}[mark.layer];
      const Shape=mark.shape==='area'?'polygon':'polyline';
      const title='? '+mark.topic+' · '+mark.label;
      const short=title.length>30?title.slice(0,29)+'…':title;
      const pad=Math.min(w/2,short.length*4.5*scale);
      return <g key={note.id}>
        <Shape points={points(ps)} stroke={color} strokeWidth={3*scale} strokeDasharray="6 3"
          fill={mark.shape==='area'?color:'none'} fillOpacity=".22"/>
        {mark.shape==='arrow' && <path d="M0 0L-13 -6L-13 6Z" fill={color}
          transform={'translate('+c*w+' '+d*h+') rotate('+Math.atan2((d-b)*h,(c-a)*w)*180/Math.PI+') scale('+scale+')'}/>}
        {label(Math.max(pad,Math.min(w-pad,x*w)),Math.max(15*scale,y*h-6*scale),short)}
      </g>;
    })}
  </g>;
}

export function studioContours(state:DesignCanvasState,boundary:Pair[],slope:number|undefined,
  aspect:number|undefined,mPerPx:number,w:number,h:number) {
  const ring=contourExtent(boundary,state.lines);
  const northUp=designBaseMode(state)==='satellite';
  const data=computeContourLines(slope ?? NaN, aspect ?? NaN, northUp ? ring : [],mPerPx,w,h);
  const note=!northUp ? 'Use a north-up satellite base for contour guides.'
    : !ring.length ? 'Contours need a boundary or one closed recorded fence.'
    : data.status==='unavailable' ? 'Contours need site elevation, direction and map scale.'
    : data.tooFlat ? 'Slope estimate too flat for contour guides. Check levels on site.'
    : 'Modelled contours · '+data.intervalM+' m vertical interval · verify levels on site';
  return {...data,ring,note};
}

export function ContourInk({guide:contours,state,imgW,imgH,opacity}:{
  guide:ReturnType<typeof studioContours>;state:DesignCanvasState;imgW:number;imgH:number;opacity:number;
}) {
  const id=useId();
  if (!contours.lines.length) return null;
  const pixels=(ring:Pair[])=>ring.map(([x,y])=>x*imgW+','+y*imgH).join(' ');
  // A regional slope cannot describe a graded platform or the ground under a roof.
  return <g pointerEvents="none" opacity={opacity/100}>
    <defs><mask id={id} maskUnits="userSpaceOnUse" x={0} y={0} width={imgW} height={imgH}>
      <polygon fill="white" points={pixels(contours.ring)}/>
      {state.zones.filter(z=>z.feature==='house'||z.feature==='patio').map(z=>
        <polygon key={z.id} fill="black" points={pixels(z.points)}/>)}
    </mask></defs>
    <g mask={'url(#'+id+')'}>
            {/* Drawn as a CASED line — dark casing first, bright core over it. The old single
                #8B5A2B stroke measured 1.00:1 against red-brown South African soil: not subtle,
                literally the same brightness as the ground. No flat colour can fix that (farm
                imagery runs from canopy shadow to bright roof, so something always matches);
                the casing is what guarantees the line survives whatever it crosses. Full audit
                in lib/contour-cartography.ts. */}
            {([CONTOUR_CASING, CONTOUR_CORE] as const).map((stroke, pass) =>
              contours.lines.map((ln, i) => (
                <line
                  key={`${pass}-${i}`}
                  x1={ln.a[0] * imgW}
                  y1={ln.a[1] * imgH}
                  x2={ln.b[0] * imgW}
                  y2={ln.b[1] * imgH}
                  stroke={pass === 1 && ln.elevM === 0 ? CONTOUR_CORE_MAJOR : stroke}
                  strokeWidth={(ln.elevM === 0 ? 2 : 1.2) + (pass === 0 ? CONTOUR_CASING_EXTRA : 0)}
                  strokeOpacity={pass === 0 ? 0.5 : 0.95}
                  strokeLinecap="round"
                  strokeDasharray={ln.elevM === 0 ? undefined : '5 4'}
                />
              )),
            )}
    </g>
  </g>;
}
