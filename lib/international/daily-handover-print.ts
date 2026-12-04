import { cropByKey } from '../crop-catalog';
import { formatExactUnitDecimal } from '../length-units';
import { packingQuantityText } from './buyer-packing-week';
import type { DailyGardenPlan, dailyBuyerWindows, dailyPicking } from './daily-garden-handover';
import { addGrowerUtcDays } from './grower-planning';
import type { GardenHarvestDay } from './projects/garden-report-source';

export const handoverWindowStatus = {
  held: 'Some deliveries need review.',
  unavailable: 'Delivery evidence is incomplete.',
  missing: 'No checked delivery for this window.',
  zero: 'Checked delivery is zero.',
  'request-unknown': 'Requested quantity is unknown for this window.',
  below: 'Checked delivery is below the request.',
  above: 'Checked delivery is above the request.',
  matches: 'Checked delivery matches the request.',
} as const;

interface DailyPrint {
  site: string;
  day: string;
  plan: DailyGardenPlan;
  picking: ReturnType<typeof dailyPicking>;
  harvest: GardenHarvestDay | null;
  buyers: { windows: ReturnType<typeof dailyBuyerWindows>; salesComplete: boolean; allocationsComplete: boolean } | null;
}

const escape = (text: string) => text.replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] ?? character));
const cropName = (key: string) => cropByKey(key)?.name ?? 'Recorded crop';

function table(label: string, columns: readonly string[], rows: readonly (readonly string[])[], note: string) {
  return `<section><h2>${label}</h2>${rows.length ? `
<table><thead><tr>${columns.map(column => `<th scope="col">${column}</th>`).join('')}</tr></thead>
<tbody>${rows.map(([first, ...rest]) =>
  `<tr><th scope="row">${escape(first)}</th>${rest.map(cell => `<td>${escape(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}
${note ? `<p>${note}</p>` : ''}</section>`;
}

/** Present the already scoped views without adding source IDs, hidden quantities or new totals. */
export function buildDailyHandoverPrint({ site, day, plan, picking, harvest, buyers }: DailyPrint): string {
  const pickRows = picking.map(({ bed, cycle }) => [bed.label, cropName(cycle.cropKey),
    cycle.schedule.firstHarvestDate === day ? 'Planned first pick' : 'Within planned picking window',
    cycle.basis === 'worked-example' ? 'Worked example' : 'Accepted plan']);
  const harvestRows = (harvest?.rows ?? []).map(({ record, cropKey, link }) => [
    plan.beds.find(bed => bed.id === link.bedId)?.label ?? 'Mapped bed', cropName(cropKey),
    `${formatExactUnitDecimal(record.quantity)} ${record.unit === 'each' ? 'items' : record.unit}`,
  ]);
  const buyerRows = (buyers?.windows ?? []).flatMap(window => window.orders.map(order => [
    `${order.buyer} · ${order.crop}`,
    `${window.start} to ${addGrowerUtcDays(window.endExclusive, -1)}\n${packingQuantityText(order.requested, order.unit)} requested for the window`,
    order.allocations.map(line => line.status === 'checked'
      ? packingQuantityText(line.entry.quantity, line.entry.unit) : 'Needs review').join('\n')
      || (buyers?.allocationsComplete ? 'None recorded' : 'Unknown'),
    order.handovers.map(line => line.status === 'checked'
      ? packingQuantityText(line.entry.quantity, line.entry.unit) : 'Needs review').join('\n')
      || (buyers?.salesComplete ? 'None recorded' : 'Unknown'),
    handoverWindowStatus[order.review],
  ]));
  const buyerNote = !buyers ? 'Buyer orders and handovers could not be checked.'
    : !buyerRows.length ? 'No saved buyer request windows include this day.'
    : `Allocations and handovers shown here are for this day. Delivery status applies to the whole request window. A request window does not set a handover date.${
      !buyers.allocationsComplete ? ' Some harvest allocation evidence is unavailable.' : ''}${
      !buyers.salesComplete ? ' Some handover evidence is unavailable.' : ''}`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${plan.practice ? 'DEMO · ' : ''}Daily harvest and buyer handover</title>
<style>
@page{size:A4 portrait;margin:14mm}*{box-sizing:border-box}
body{margin:0 auto;max-width:52rem;padding:1.2rem;font:15px/1.35 system-ui,sans-serif;color:#21302a;background:#fff;overflow-wrap:anywhere}
h1{font:700 1.8rem/1.15 Georgia,serif;margin:0 0 .45rem}h2{font-size:1.1rem;margin:1.15rem 0 .35rem}p{margin:.45rem 0}
header{border-bottom:3px solid #38614c;padding-bottom:.5rem}header p{margin:.3rem 0}
table{width:100%;border-collapse:collapse;table-layout:fixed}thead{display:table-header-group}
th,td{text-align:left;vertical-align:top;padding:.34rem;border-bottom:1px solid #becac0;white-space:pre-line}
thead th{background:#edf3ed}tbody th{font-weight:600}tr{break-inside:avoid}
@media print{body{padding:0;max-width:none;font-size:10pt}header,h2{break-after:avoid}}
</style></head><body><main>
<header><h1>${plan.practice ? 'DEMO · ' : ''}Daily harvest and buyer handover</h1>
<p>${escape(site)} · <time datetime="${escape(day)}">${escape(day)}</time> (UTC)</p>
${plan.practice ? '<p>Fictional practice records.</p>' : ''}</header>
${table('Picking plan', ['Bed', 'Crop', 'Planned work', 'Basis'], pickRows,
    plan.incomplete ? 'Some picking dates could not be checked.' : pickRows.length ? '' : 'No dated picking work in the checked plan for this day.')}
${table('Checked harvest', ['Bed', 'Crop', 'Recorded quantity'], harvestRows,
    !harvest ? 'Linked harvest for this day is unknown.' : harvest.incomplete ? 'Some linked harvests could not be checked.'
      : harvestRows.length ? '' : 'No linked harvest records for this day.')}
${table('Buyer handovers', ['Buyer and crop', 'Request window', 'Allocated this day', 'Handed over this day', 'Window delivery status'], buyerRows, buyerNote)}
</main></body></html>`;
}
