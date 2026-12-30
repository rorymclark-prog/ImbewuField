// Links describe observations on a drawing, never surveyed pipe routes. Keep a
// roof name even after a later design removes the polygon or moves a tank.
export const periods = ['current','historical','proposed'] as const;
export const conditions = ['unknown','working','broken','missing','partial'] as const;
export const destinations = ['unknown','tank','disconnected','elsewhere'] as const;
export type Drainage = {
  roof: string;
  period: typeof periods[number];
  gutter: typeof conditions[number];
  downpipe: typeof conditions[number];
  destination: typeof destinations[number];
  evidence: string;
  date?: string;
  roofId?: string;
  tankId?: string;
  overflow?: string;
};
export type DrainageRecord = Drainage & { id:string };
type Feature = {id?:unknown; feature?:unknown; defId?:unknown; status?:unknown; label?:unknown; name?:unknown};
type Drawing = {zones:Feature[]; items:Feature[]; roofDrainage?:unknown};
export const maxRecords = 100;
export const tankFeature = (item:Feature) => typeof item.defId === 'string' && /^jojo_\d+$/.test(item.defId);
export function drainageTargets(state:Drawing) {
  const options = (rows:Feature[], noun:string) => {
    const seen=new Set(), duplicates=new Set();
    for (const f of rows) {
      if (seen.has(f.id)) duplicates.add(f.id);
      seen.add(f.id);
    }
    return rows.flatMap((f,i)=>{
    if (typeof f.id !== 'string' || !f.id || duplicates.has(f.id)) return [];
    const detail = f.name || f.label || (typeof f.defId==='string' ? f.defId.replace('jojo_', '')+' L' : '');
    return [{id:f.id, code:noun[0]+(i+1), proposed:f.status==='proposed', label:noun[0]+(i+1)+' · '+noun+(detail?' · '+String(detail):'')+(f.status==='proposed'?' (proposed)':'')}];
    });
  };
  return {roofs:options(state.zones.filter(z=>z.feature==='house'),'Roof'),
    tanks:options(state.items.filter(tankFeature),'Tank')};
}
function validDate(value:string) {
  if (/^\d{4}$/.test(value)) return value!=='0000';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value+'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10)===value;
}
function valid(row:DrainageRecord) {
  const lengths = {id:80,roof:100,period:20,gutter:20,downpipe:20,destination:20,evidence:400,
    date:10,roofId:160,tankId:160,overflow:200};
  return row && typeof row==='object' && !Array.isArray(row) &&
    ['id','roof','period','gutter','downpipe','destination','evidence'].every(k=>Object.hasOwn(row,k)) &&
    Object.entries(row).every(([k,v])=>Object.hasOwn(lengths,k) && typeof v==='string' && v.trim().length>0 &&
      v.length<=lengths[k as keyof typeof lengths]) &&
    /^[a-zA-Z0-9_-]+$/.test(row.id) && periods.includes(row.period) && conditions.includes(row.gutter) &&
    conditions.includes(row.downpipe) && destinations.includes(row.destination) &&
    (!row.date || validDate(row.date)) &&
    (row.destination==='tank' ? !!row.tankId : !row.tankId && !row.overflow);
}
export function readDrainage(raw:unknown):DrainageRecord[] | null {
  if (raw===undefined) return [];
  if (!Array.isArray(raw) || raw.length>maxRecords || !raw.every(valid) ||
      new Set(raw.map(r=>r.id)).size!==raw.length) return null;
  return raw.slice();
}
export function linkWarning(state:Drawing, row:Drainage) {
  const targets=drainageTargets(state);
  const roof=targets.roofs.find(r=>r.id===row.roofId);
  const tank=targets.tanks.find(t=>t.id===row.tankId);
  if (row.roofId && !roof) return 'Check the roof link in this drawing.';
  if (row.tankId && !tank) return 'Check the tank link in this drawing.';
  if (row.period!=='proposed' && (tank?.proposed || roof?.proposed)) return 'Proposed features can only be linked to proposals.';
  return '';
}
export function putDrainage(state:Drawing, row:DrainageRecord, edit:boolean) {
  const records=readDrainage(state.roofDrainage);
  if (!records) throw Error('Unreadable water records. The originals have been preserved.');
  if (!valid(row)) throw Error('Give the roof, source and any known year or full date. Choose a mapped tank for a tank connection.');
  const warning=linkWarning(state,row);
  if (warning) throw Error(warning);
  const i=records.findIndex(r=>r.id===row.id);
  if (edit!==(i>=0)) throw Error('Water records changed. Reopen this drawing.');
  if (!edit && records.length>=maxRecords) throw Error('This drawing has reached the water record limit.');
  if (edit) records[i]=row;
  else records.push(row);
  return records;
}
