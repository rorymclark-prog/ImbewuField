import { fail } from './policy';

type Point = [number, number];
type Part = {
  status?: string;
  feature?: string;
  kind?: string;
  defId?: string;
  points?: Point[];
  x?: number;
  y?: number;
};

const labels: Record<string, string> = {
  veg_garden: 'Growing area', bedpath: 'Bed path', shade_house: 'Shade house', other_water: 'Water feature',
  veg_bed: 'Vegetable bed', pump_filter: 'Pump and filter',
};

// The exported file can open on its own. Never interpolate user markup, URLs,
// coordinates from a basemap, or the source notes into it.
function plain(value: unknown, limit: number) {
  const clean = typeof value === 'string' ? value.replace(/[^\p{L}\p{M}\p{N} .,'’()-]/gu, ' ').replace(/\s+/gu, ' ').trim() : '';
  return clean.length <= limit ? clean : Array.from(clean).slice(0,limit-1).join('') + '…';
}

export function animatePlan(name: string, rows: Part[], frame: {imgW: number; imgH: number}) {
  const n = rows.length;
  if (!n || n > 12) fail('Choose 1 to 12 stops for one animated plan. Split longer plans into chapters.');
  const w = frame?.imgW, h = frame?.imgH;
  if (![w,h].every(v => Number.isFinite(v) && v >= 1 && v <= 100000))
    fail('Check the Studio frame before animating this plan.');
  const points = rows.map(r => r.points ?? [[r.x!,r.y!] as Point]);
  if (points.reduce((sum,p) => sum+p.length,0)>500) fail('Choose fewer or simpler features for this animated plan.');
  const xs = points.flat().map(p => p[0]*w), ys = points.flat().map(p => p[1]*h);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const dx = Math.max(...xs)-x0, dy = Math.max(...ys)-y0;
  // A single symbol has no measurable footprint. Centre it without inventing one.
  const scale = Math.min(575/(dx||1),411/(dy||1));
  const xy = ([x,y]: Point): Point => [349+(x*w-x0-dx/2)*scale,323+(y*h-y0-dy/2)*scale];
  const base: string[] = [], pins: string[] = [], panels: string[] = [];
  const placed: Point[] = [];
  const duration = n*4, part = 100/n;
  const title = plain(name,33) || 'Garden plan';
  for(let i=0;i<n;i++) {
    const row=rows[i], pts=points[i].map(xy), polygon=!!row.points && !row.kind;
    const existing=row.status==='existing', proposed=row.status==='proposed';
    const color=existing?'#166151':proposed?'#9b481f':'#505d63';
    const status=existing?'Recorded':proposed?'Proposed':'Check status';
    const key=row.feature ?? row.kind ?? row.defId ?? '';
    const rawLabel=Object.prototype.hasOwnProperty.call(labels,key) ? labels[key] : plain(String(key).replace(/_/g,' '),20) || 'Map feature';
    const label=rawLabel[0].toUpperCase()+rawLabel.slice(1);
    const path=pts.map(([x,y])=>x.toFixed(2)+','+y.toFixed(2)).join(' ');
    const left=Math.min(...pts.map(p=>p[0])), right=Math.max(...pts.map(p=>p[0]));
    const top=Math.min(...pts.map(p=>p[1])), bottom=Math.max(...pts.map(p=>p[1]));
    const [cx,cy]=polygon ? [(left+right)/2,(top+bottom)/2] : pts[0];
    const timed=`class="focus" style="animation-delay:${i*4}s"`;
    if(row.points){
      const shape=polygon?'polygon':'polyline';
      const stroke=polygon?2:5;
      const markup=`<${shape} points="${path}" fill="${polygon?'url(#area)':'none'}" stroke="${color}" stroke-width="${stroke}" ${proposed?'stroke-dasharray="7 4"':''}/>`;
      if(polygon)base.unshift(markup);else base.push(markup);
      base.push(`<${shape} ${timed} points="${path}" fill="${polygon?'#ffe09b':'none'}" fill-opacity=".72" stroke="#d9992f" stroke-width="6"/>`);
    }
    let x=cx,y=cy;
    for(let k=0;k<64 && placed.some(([u,v])=>Math.hypot(u-x,v-y)<33);k++){
      const radius=36*(1+Math.floor(k/8));
      x=Math.max(51,Math.min(647,cx+radius*Math.cos(k*Math.PI/4)));
      y=Math.max(112,Math.min(532,cy+radius*Math.sin(k*Math.PI/4)));
    }
    placed.push([x,y]);
    const line=x!==cx||y!==cy?`<path d="M${cx} ${cy}L${x} ${y}" stroke="${color}" stroke-width="2"/>`:'';
    pins.push(`${line}<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)})"><circle ${timed} r="23" fill="none" stroke="#edb74a" stroke-width="7"/><circle r="14" fill="${color}" stroke="white" stroke-width="2"/><text y="5" text-anchor="middle" fill="white" font-size="14" font-weight="bold">${i+1}</text></g>`);
    panels.push(`<g transform="translate(692 ${112+i*Math.min(55,425/Math.max(1,n-1))})"><rect ${timed} x="-8" y="-19" width="330" height="35" rx="6" fill="#ffe09b"/><circle r="12" fill="${color}"/><text y="4" text-anchor="middle" font-size="13" fill="white">${i+1}</text><text x="21" y="5" font-weight="bold" font-size="16">${plain(label,20)}</text><text x="309" y="5" text-anchor="end" font-size="13" fill="${color}">${status}</text></g>`);
  }
  const ends = n===1 ? '100%' : part+'%,100%';
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 1040 648" font-family="Arial, sans-serif" fill="#17382e" role="img">
<title>${title} — selected garden features in tour order</title>
<desc>Numbered features from the current design. The highlight follows the list in order. Points are symbols.</desc>
<defs><pattern id="grid" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M25 0H0V25" fill="none" stroke="#dce4d9"/></pattern>
<pattern id="area" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#cadaaf"/><path d="M0 4H8" stroke="#acbf93"/></pattern></defs>
<style>.focus{opacity:0;animation:mark ${duration}s linear infinite}@keyframes mark{0%,${part*.88}%{opacity:1}${ends}{opacity:0}}@media(prefers-reduced-motion:reduce){.focus{animation:none}}</style>
<rect width="1040" height="648" fill="#fbfaf4"/><text x="30" y="53" font-family="Georgia, serif" font-size="${title.length>25 ? 23 : 31}" font-weight="bold">${title}</text><text x="1008" y="49" text-anchor="end" font-size="14" font-weight="bold">PRIVATE  /  DESIGN REVIEW</text>
<rect x="28" y="81" width="635" height="486" rx="9" fill="#eef2e8"/><rect x="28" y="81" width="635" height="486" rx="9" fill="url(#grid)"/>
<g stroke-linejoin="round" stroke-linecap="round">${base.join('')}</g>${pins.join('')}${panels.join('')}
<text x="31" y="603" font-size="17" font-weight="bold">Studio plan  /  ${n} selected ${n===1?'stop':'stops'}</text>
<text x="31" y="629" font-size="15">Symbols show positions only. Confirm locations on the ground. Recorded features may have changed.</text></svg>`;
  return {mimeType:'image/svg+xml',svg,secondsPerStop:4,loopSeconds:duration};
}
