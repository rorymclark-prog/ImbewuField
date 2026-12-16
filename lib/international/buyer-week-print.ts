import { packingQuantityText, type PackingQuantity, type PackingWeek } from './buyer-packing-week';

export interface BuyerWeekPrint {
  readonly site: string;
  readonly buyer: string;
  readonly crop: string;
  readonly start: string;
  readonly through: string;
  readonly practice: boolean;
  readonly incompleteEvidence: boolean;
  readonly totals: readonly { label: string; value: string }[];
  readonly work: readonly { date: string; bed: string; task: string; basis: string }[];
  readonly entries: readonly { date: string; kind: string; quantity: string; status: string }[];
}

const html = (value: string) => value.replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] ?? character));

export function buildBuyerWeekPrint(week: BuyerWeekPrint): string {
  const totals = week.totals.map(({ label, value }) => `<div><dt>${html(label)}</dt><dd>${html(value)}</dd></div>`).join('');
  const tasks = week.work.map(row => `<tr><td>${html(row.date)}</td><td>${html(row.bed)}</td><td>${html(row.task)}</td><td>${html(row.basis)}</td></tr>`).join('');
  const records = week.entries.map(row => `<tr><td>${html(row.date)}</td><td>${html(row.kind)}</td><td>${html(row.quantity)}</td><td>${html(row.status)}</td></tr>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Weekly work and buyer summary</title><style>
@page{size:A4;margin:15mm}*{box-sizing:border-box}
body{margin:0 auto;max-width:850px;padding:24px;font:14px/1.45 system-ui,sans-serif;color:#21302a;background:#fff}
h1,h2,p,dl{margin:0}h1{font-size:25px;line-height:1.18}h2{font-size:16px;margin:24px 0 8px}
header{border-bottom:3px solid #38614c;padding-bottom:14px}header p{margin-top:6px}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(116px,1fr));gap:6px;margin-top:16px}
.source-evidence{margin-top:8px}
dl div{border:1px solid #b6c6bb;padding:7px}dt{font-size:12px}dd{margin:2px 0 0;font-weight:700}
table{width:100%;border-collapse:collapse;overflow-wrap:anywhere}thead{display:table-header-group}
th,td{border-bottom:1px solid #b6c6bb;padding:7px;text-align:left;vertical-align:top}
tr{break-inside:avoid}small{display:block;margin-top:16px} @media print{body{padding:0}}
</style></head><body><header><h1>Weekly work and buyer summary</h1><p>${html(week.site)} · ${html(week.start)} to ${html(week.through)}</p>
<p>${html(week.buyer)} · ${html(week.crop)}${week.practice ? ' · Fictional practice records' : ''}</p></header>
<dl>${totals}</dl>${week.incompleteEvidence ? '<p class="source-evidence">Some harvest or sale evidence is unavailable.</p>' : ''}<h2>Work on the mapped beds</h2>${tasks
    ? `<table><thead><tr><th>Date</th><th>Bed</th><th>Work</th><th>Basis</th></tr></thead><tbody>${tasks}</tbody></table>`
    : '<p>No checked work dates in this period.</p>'}
<h2>Buyer entries</h2>${records
    ? `<table><thead><tr><th>Date</th><th>Entry</th><th>Quantity</th><th>Evidence</th></tr></thead><tbody>${records}</tbody></table>`
    : '<p>No buyer entries are recorded for this week.</p>'}
<small>Harvested quantity is the linked crop subtotal in this garden. Delivery completeness is unknown.</small></body></html>`;
}
interface BuyerPackingPrint extends PackingWeek {
  readonly site: string;
  readonly start: string;
  readonly through: string;
  readonly practice: boolean;
  readonly incompleteEvidence: boolean;
}

/** Counts and approved labels only. The printable file carries no source identifiers. */
export function buildBuyerPackingPrint(week: BuyerPackingPrint): string {
  const rows = week.orders.map(order => {
    const amount = (value: number | string | null) => html(packingQuantityText(value, order.unit));
    const evidence = ({ checked, held }: PackingQuantity) =>
      `${amount(checked)}${held ? `<span class="held">${held} held for review</span>` : ''}`;
    return `<tr><th scope="row">${html(order.buyer)}<span>${html(order.crop)}</span></th>
<td>${amount(order.requested)}</td><td>${evidence(order.allocated)}</td><td>${evidence(order.delivered)}</td></tr>`;
  }).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${week.practice ? 'DEMO · ' : ''}Packing and handover sheet</title>
<style>
@page{size:A4 portrait;margin:15mm}*{box-sizing:border-box}
body{margin:0 auto;max-width:48rem;padding:1.4rem;font:16px/1.45 system-ui,sans-serif;color:#21302a;background:#fff;overflow-wrap:anywhere}
h1{font:700 2rem/1.12 Georgia,serif;margin:0 0 .4rem}p{margin:.45rem 0}
header{border-bottom:3px solid #38614c;padding-bottom:.7rem}header p{margin:.28rem 0}
table{width:100%;border-collapse:collapse;table-layout:fixed;margin-top:1rem}thead{display:table-header-group}
caption{text-align:left;font-weight:700;margin-bottom:.4rem}th,td{padding:.45rem .4rem;text-align:left;vertical-align:top;border-bottom:1px solid #becac0}
th:first-child{width:34%}thead th{background:#edf3ed}tbody th span,.held{display:block;font-weight:400;color:#4c5b51}
tr{break-inside:avoid}small{display:block;margin-top:.7rem;font-size:.9em}
@media print{body{max-width:none;padding:0;font-size:11pt}h1{font-size:22pt}header,caption{break-after:avoid}}
</style></head><body><main>
<header><h1>${week.practice ? 'DEMO · ' : ''}Packing and handover sheet</h1>
<p>${html(week.site)}</p><p>${html(week.start)} to ${html(week.through)} inclusive</p>
${week.practice ? '<p>Fictional practice orders</p>' : ''}</header>
<p>Quantities come from saved orders and checked records. The sheet does not establish packing readiness or delivery completion.</p>
${week.overlappingOrders ? `<p>Overlapping orders with different week boundaries are kept separate (${week.overlappingOrders}).</p>` : ''}
${week.incompleteEvidence ? '<p>Some harvest or sale evidence is unavailable.</p>' : ''}
<table><caption>Buyer orders for this period</caption><thead><tr><th scope="col">Buyer and crop</th>
<th scope="col">Requested</th><th scope="col">Checked allocation</th><th scope="col">Checked delivery</th>
</tr></thead><tbody>${rows}</tbody></table>
<small>Unknown means no quantity could be established. Held entries are excluded from the checked amounts.</small>
</main></body></html>`;
}
