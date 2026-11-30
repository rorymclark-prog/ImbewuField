import { isJournalCategory, isJournalDate, journalCategory } from '../../field-journal';
import { randCentsLabel } from '../../format-figures';
import type { PhaseWorkPhase } from '../../phase-work-review';
import { phaseCostCategoryLabel, validPhaseCostReference, type PhaseCostReference } from './phase-handover-costs';

interface PhaseHandoverInput {
  readonly siteName: string;
  readonly sample: boolean;
  readonly phase: PhaseWorkPhase;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly selectedRecordIds: readonly string[];
  readonly costReferences?: readonly PhaseCostReference[];
  readonly costsChecked?: boolean;
}

function html(value: string): string {
  return value.replace(/[&<>"']/g, character =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]!));
}

function date(value: string): string {
  return `<time datetime="${html(value)}">${html(value)}</time>`;
}

/** Render a checked phase with explicitly selected observation and cost references. */
export function buildPhaseHandoverHtml(input: PhaseHandoverInput): string | null {
  const { phase, periodStart, periodEnd, sample, selectedRecordIds } = input;
  if (phase.evidence !== 'checked' || !isJournalDate(periodStart)
    || !isJournalDate(periodEnd) || periodStart > periodEnd) return null;

  const selected = new Set(selectedRecordIds);
  if (selected.size !== selectedRecordIds.length) return null;

  const matched = new Set<string>();
  const work: string[] = [];
  for (const feature of phase.features) {
    const rows: string[] = [];
    for (const { recordId, observedOn, category } of feature.observations) {
      if (!selected.has(recordId)) continue;
      if (!recordId || matched.has(recordId) || !isJournalDate(observedOn)
        || observedOn < periodStart || observedOn > periodEnd || !isJournalCategory(category)) return null;
      matched.add(recordId);
      rows.push(`<tr><td>${date(observedOn)}</td><td>${html(journalCategory(category).label)}</td><td>${html(recordId)}</td></tr>`);
    }
    work.push(`<article><h3>${html(feature.label)}</h3>
${rows.length ? `<table><caption>Included journal observations</caption>
<thead><tr><th scope="col">Observed on</th><th scope="col">Category</th><th scope="col">Record ID</th></tr></thead>
<tbody>${rows.join('')}</tbody></table>` : '<p class="quiet">No observation included.</p>'}</article>`);
  }
  if (matched.size !== selected.size) return null;

  const costs = input.costReferences ?? [];
  const costIds = new Set<string>();
  const costRows: string[] = [];
  for (const cost of costs) {
    if (!validPhaseCostReference(cost, periodStart, periodEnd) || costIds.has(cost.recordId)) return null;
    costIds.add(cost.recordId);
    costRows.push(`<tr><td>${date(cost.spentOn)}</td><td>${html(phaseCostCategoryLabel(cost.category))}</td><td>${html(randCentsLabel(cost.amount))}</td><td>${html(cost.recordId)}</td></tr>`);
  }
  const costSection = costRows.length ? `<section aria-labelledby="included-costs"><h2 id="included-costs">Selected costs</h2>
<p>The grower confirmed these expense records belong to this site and phase. The list covers only their selection.</p>
<table><caption>Selected Farm Records expenses in rand</caption>
<thead><tr><th scope="col">Expense date</th><th scope="col">Category</th><th scope="col">Amount</th><th scope="col">Record ID</th></tr></thead>
<tbody>${costRows.join('')}</tbody></table></section>` : '';
  const costLimit = costSection ? '' : input.costsChecked
    ? '<p>No expenses selected for this handover.</p>' : '<p>Cost evidence unavailable.</p>';

  const title = sample ? 'DEMO · Phase work handover' : 'Phase work handover';
  // The site chooser may append fixed-precision coordinates to disambiguate duplicate names.
  const siteLabel = input.siteName.replace(/(?: · -?\d{1,2}\.\d{5}, -?\d{1,3}\.\d{5})+$/, '').trim() || 'Saved site';
  const held = phase.heldCount > 0
    ? `<p>Linked journal records held for review in this phase <strong>${html(String(phase.heldCount))}</strong></p>` : '';
  const unchecked = phase.hasUncheckedReferences ? '<p>Some journal links have no verified site or phase.</p>' : '';

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${title}</title>
<style>
:root{font:16px/1.45 system-ui,sans-serif;color:#213428;background:#f6f7f3}
body{margin:0}main{max-width:48rem;margin:auto;padding:2rem 1.2rem;overflow-wrap:anywhere}
header{padding-bottom:1rem;border-bottom:3px solid #427052}
h1{font-family:Georgia,serif;font-size:clamp(1.9rem,7vw,2.7rem);line-height:1.1;margin:0 0 .55rem}
h2{font-size:1.15rem;margin:0}h3{font-size:1rem;margin:0}p{margin:.4rem 0}
dl{display:flex;flex-wrap:wrap;gap:.6rem 1.4rem;margin:.8rem 0 0}
dt{font-size:.85rem;color:#4c5c51;font-weight:650}dd{margin:0}
section{margin:1.25rem 0}article{border-top:1px solid #c6cfc4;padding:.6rem 0;margin-top:.5rem}
table{width:100%;border-collapse:collapse;text-align:start;font-size:.9rem}
caption{text-align:start;color:#4c5c51;margin:.25rem 0}th,td{text-align:start;padding:.28rem .5rem .28rem 0;vertical-align:top}
th{border-bottom:1px solid #c6cfc4}tbody tr+tr td{border-top:1px solid #e0e5de}
time{font-variant-numeric:tabular-nums;white-space:nowrap}.quiet{color:#4c5c51}
@page{size:A4 portrait;margin:15mm}
@media print{
  :root{background:#fff;font-size:10.5pt;line-height:1.35}main{max-width:none;padding:0}
  h1{font-size:23pt}section{margin:1rem 0}
  header,tr{break-inside:avoid}h2,h3,caption{break-after:avoid}
  thead{display:table-header-group}p{orphans:2;widows:2}
}
</style></head><body><main>
<header><h1>${title}</h1>
${sample ? '<p>Sample workspace</p>' : ''}
<dl><div><dt>Site</dt><dd>${html(siteLabel)}</dd></div><div><dt>Phase</dt><dd>${html(phase.title)}</dd></div>
<div><dt>${costSection ? 'Reporting period' : 'Observation period'}</dt><dd>${date(periodStart)} to ${date(periodEnd)} inclusive</dd></div></dl>
</header>
<section aria-labelledby="mapped-work"><h2 id="mapped-work">Planned work and observations</h2>
<p>Observations document what was recorded. Completion has not been assessed.</p>
${work.length ? work.join('') : '<p>No mapped work is available in this phase.</p>'}</section>
${costSection}
${costLimit || held || unchecked ? `<section aria-labelledby="evidence-limits"><h2 id="evidence-limits">Evidence limits</h2>
${costLimit}${held}${unchecked}</section>` : ''}
</main></body></html>`;
}
