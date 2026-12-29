'use client';
import { useState, type CSSProperties } from 'react';
import { conditions, destinations, drainageTargets, linkWarning, periods, putDrainage, readDrainage,
  type Drainage, type DrainageRecord } from '../../functions/src/connector/roof-drainage';
import type { DesignCanvasState } from '@/lib/design-canvas';

export type WaterEdit = {
  locked:boolean;
  change:(update:(state:DesignCanvasState)=>DesignCanvasState, applied:()=>void, rejected:(reason:string)=>void)=>void;
};
const field:CSSProperties={width:'100%',minWidth:0,maxWidth:'100%',boxSizing:'border-box',minHeight:40,
  color:'#153e30',background:'#fff',fontSize:16,border:'1px solid #769889',borderRadius:7,padding:6};
const action:CSSProperties={...field,fontSize:14,fontWeight:700,cursor:'pointer'};
const empty:Drainage={roof:'',period:'current',gutter:'unknown',downpipe:'unknown',destination:'unknown',evidence:''};
const names={current:'Current',historical:'Historical',proposed:'Proposed'};
export function RoofDrainage({state,editor}:{state:DesignCanvasState;editor?:WaterEdit}) {
  const [draft,setDraft]=useState<{row:Drainage;id?:string;source:DesignCanvasState}>();
  const [busy,wait]=useState(false);
  const [message,tell]=useState('');
  const records=readDrainage(state.roofDrainage);
  if (!records) return <p>Water records could not be read. The originals are unchanged.</p>;
  const {roofs,tanks}=drainageTargets(state);
  const start=(saved?:DrainageRecord)=>{
    tell('');
    if (!saved) return setDraft({row:empty,source:state});
    const {id,...row}=saved;
    setDraft({id,row,source:state});
  };
  const update=(patch:Partial<Drainage>)=>{
    if (!draft) return;
    const row={...draft.row,...patch};
    if (row.destination!=='tank') { delete row.tankId; delete row.overflow; }
    for (const k of ['roofId','tankId','date','overflow'] as const) if (!row[k]?.trim()) delete row[k];
    setDraft({...draft,row});
  };
  const save=()=>{
    if (!editor || editor.locked || busy || !draft) return;
    const {row,id,source}=draft;
    const entry={...row,id:id || crypto.randomUUID()};
    wait(true);
    editor.change(prev=>{
      if (prev.siteId!==source.siteId || prev.rev!==source.rev || prev.updatedAt!==source.updatedAt ||
          JSON.stringify(prev.roofDrainage)!==JSON.stringify(source.roofDrainage))
        throw Error('The drawing changed. Cancel and reopen the record.');
      return {...prev,roofDrainage:putDrainage(prev,entry,!!id)};
    },()=>queueMicrotask(()=>{ wait(false); setDraft(undefined); tell('Water record saved in this drawing. Check the save indicator.'); }),
      reason=>queueMicrotask(()=>{wait(false);tell(reason);}));
  };
  const row=draft?.row;
  return <div style={{margin:'8px 0',paddingTop:8,borderTop:'1px solid #aebfb7',overflowWrap:'anywhere'}}>
    <strong>Roof to tank</strong>
    <div>Roof area shows potential catchment. Water reaching a tank depends on the connections.</div>
    {!records.length && <div>No connections recorded.</div>}
    {periods.map(period=>records.filter(r=>r.period===period).map(r=>{
      const warning=linkWarning(state,r);
      return <div key={r.id} style={{padding:8,marginTop:6,background:'white',borderRadius:8}}>
        <b>{names[period]} · {r.date || 'Undated'}</b>
        <div>{r.roof} {r.roofId && '('+(roofs.find(o=>o.id===r.roofId)?.label || 'roof missing')+')'}</div>
        <div>Gutter {r.gutter} · Downpipe {r.downpipe}</div>
        <div>Outlet · {r.tankId ? tanks.find(o=>o.id===r.tankId)?.label || 'tank missing' : r.destination}</div>
        {r.tankId && <div>Overflow · {r.overflow || 'unknown'}</div>}
        <div>Source · {r.evidence}</div>
        {warning && <strong>{warning}</strong>}
        {editor && !draft && <button type="button" disabled={editor.locked} style={action} onClick={()=>start(r)}>Edit record</button>}
      </div>;
    }))}
    {editor && !draft && <button type="button" disabled={editor.locked} style={{...action,marginTop:6}} onClick={()=>start()}>Add water record</button>}
    {editor && row && <fieldset disabled={busy} style={{display:'grid',gap:7,minWidth:0,padding:0,border:0,margin:'8px 0'}}>
      <legend>Record each side separately. Add a new record for a later repair.</legend>
      <label>Roof or side<input style={field} maxLength={100} value={row.roof} onChange={e=>update({roof:e.target.value})}/></label>
      <label>Mapped roof<select style={field} value={row.roofId||''} onChange={e=>update({roofId:e.target.value})}>
        <option value="">By name only</option>
        {roofs.map(r=><option key={r.id} value={r.id}>{r.label}</option>)}
      </select></label>
      <label>Record type<select style={field} value={row.period} onChange={e=>update({period:e.target.value as Drainage['period']})}>
        {periods.map(p=><option key={p} value={p}>{names[p]}</option>)}
      </select></label>
      <label>Year or date if known<input style={field} value={row.date||''} placeholder="YYYY or YYYY-MM-DD" maxLength={10} onChange={e=>update({date:e.target.value})}/></label>
      {(['gutter','downpipe','destination'] as const).map(k=><label key={k}>
        {{gutter:'Gutter',downpipe:'Downpipe',destination:'Where does it lead?'}[k]}
        <select style={field} value={row[k]} onChange={e=>update({[k]:e.target.value})}>
          {(k==='destination'?destinations:conditions).map(v=><option key={v} value={v}>{v}</option>)}
        </select></label>)}
      {row.destination==='tank' && <>
        <label>Receiving tank<select style={field} value={row.tankId||''} onChange={e=>update({tankId:e.target.value})}>
          <option value="">Choose a tank</option>
          {tanks.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}
        </select></label>
        {!tanks.length && <div>Map a tank first or leave the outlet unknown and describe it below.</div>}
        <label>Overflow destination if known<input style={field} maxLength={200} value={row.overflow||''} onChange={e=>update({overflow:e.target.value})}/></label>
      </>}
      <label>Source and observations<textarea style={field} rows={3} maxLength={400} value={row.evidence} onChange={e=>update({evidence:e.target.value})}/></label>
      <button style={{...action,background:'#174b39',color:'white'}} type="button" disabled={editor.locked || !row.roof.trim() || !row.evidence.trim() || (row.destination==='tank' && !row.tankId)} onClick={save}>Save water record</button>
      <button style={action} type="button" onClick={()=>{setDraft(undefined);tell('');}}>Cancel</button>
    </fieldset>}
    {message && <div role="status">{message}</div>}
  </div>;
}
