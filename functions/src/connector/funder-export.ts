/** Render the already-filtered get_funder_report payload as a private HTML draft. */
export type FunderAreaSummary = {
  sites?: unknown;
  vegetableM2?: unknown;
  stapleM2?: unknown;
  combinedM2?: unknown;
  hectares?: unknown;
  firstObserved?: unknown;
  lastObserved?: unknown;
};

export type FunderBriefInput = {
  status?: unknown;
  programmes?: unknown;
  coverage?: unknown;
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

function summaryNumber(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? escapeHtml(String(value))
    : 'Not recorded';
}

function observedDate(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'Not recorded';
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
    ? escapeHtml(value)
    : 'Not recorded';
}

function areaRows(summary: FunderAreaSummary): string {
  const sites = typeof summary.sites === 'number' && Number.isFinite(summary.sites) && summary.sites >= 0
    ? summary.sites
    : null;
  const empty = sites === 0;
  const area = (value: unknown, unit: string) => {
    if (empty) return 'Not available';
    const text = summaryNumber(value);
    return text === 'Not recorded' ? text : text + ' <span>' + unit + '</span>';
  };
  const start = observedDate(summary.firstObserved), end = observedDate(summary.lastObserved);
  const dates = empty ? 'Not available' : start === end ? start : start + ' to ' + end;
  return `<dl class="metrics">
    <div><dt>Published sites counted</dt><dd>${sites === null ? 'Not recorded' : escapeHtml(String(sites))}</dd></div>
    <div><dt>Vegetable production area</dt><dd>${area(summary.vegetableM2, 'm&sup2;')}</dd></div>
    <div><dt>Staple production area</dt><dd>${area(summary.stapleM2, 'm&sup2;')}</dd></div>
    <div><dt>Combined production area</dt><dd>${area(summary.combinedM2, 'm&sup2;')}</dd></div>
    <div><dt>Area in hectares</dt><dd>${area(summary.hectares, 'ha')}</dd></div>
    <div><dt>Observation dates</dt><dd>${dates}</dd></div>
  </dl>`;
}

/**
 * Format only fields produced by get_funder_report's published-only projection.
 * The caller retains funder role and grant checks before calling this.
 */
export function funderBrief(input: FunderBriefInput): string {
  if (!input || typeof input !== 'object' || !Array.isArray(input.programmes)) {
    throw new TypeError('Expected a get_funder_report result with a programmes array.');
  }
  const programmes = input.programmes.map((programme, index) => {
    if (!programme || typeof programme !== 'object' || !programme.summary || typeof programme.summary !== 'object') {
      throw new TypeError(`Expected a summary for published programme ${index + 1}.`);
    }
    return `<section class="programme" aria-labelledby="programme-${index + 1}">
      <h2 id="programme-${index + 1}">Published programme aggregate ${index + 1}</h2>
      ${areaRows(programme.summary as FunderAreaSummary)}
    </section>`;
  }).join('\n');

  const reportBody = programmes || '<p class="empty">No published production-area observations are available in this report.</p>';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>ImbewuField · Funder production-area brief</title>
  <style>
    :root { color-scheme: light; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #173a28; background: #f5f7f3; }
    body { margin: 0; padding: 2rem 1rem; }
    main { max-width: 58rem; margin: auto; }
    header, .programme, .notice { background: #fff; border: 1px solid #d5dfd5; border-radius: 1rem; padding: 1.25rem 1.5rem; }
    header { border-top: .35rem solid #2c6843; }
    .eyebrow {color:#806234;font-size:.8rem;letter-spacing:.09em;font-weight:650;margin:0 0 .45rem}
    h1 { margin: 0 0 .4rem; font-size: clamp(1.5rem, 3vw, 2.2rem); }
    h2 { margin: 0 0 1rem; font-size: 1.2rem; }
    p { line-height: 1.55; }
    .status { display: inline-block; margin: .4rem 0 0; padding: .3rem .65rem; border-radius: 999px; background: #edf4ec; font-size: .9rem; font-weight: 650; }
    .notice { margin: 1rem 0; background: #f0f5f8; border-color: #ccdae2; }
    .programme { margin-top: 1rem; }
    .metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: .75rem; margin: 0; }
    .metrics div { padding: .8rem; border-radius: .65rem; background: #f5f7f3; }
    dt { color: #45584b; font-size: .9rem; }
    dd { margin: .3rem 0 0; font-size: 1.15rem; font-weight: 650; overflow-wrap: anywhere; }
    dd span { font-size: .85rem; font-weight: 500; }
    .empty { padding: 1rem; border-left: .25rem solid #8a692b; background: #fbf7eb; }
    footer { margin-top: 1.25rem; color: #45584b; font-size: .9rem; }
    @media print { :root { background: #fff; } body { padding: 0; } header, .programme, .notice { break-inside: avoid; } }
    @media (max-width:480px) {body{padding:.75rem}header,.programme,.notice{padding:1rem}.metrics{grid-template-columns:1fr}}
  </style>
</head>
<body>
  <main>
    <header>
      <p class="eyebrow">IMBEWUFIELD · PROGRAMME REPORT</p>
      <h1>Land under food production</h1>
      <p class="status">Unpublished draft</p>
    </header>
    <aside class="notice" aria-label="Scope and limitations">
      <strong>What the figures show</strong>
      <p>These figures cover published observations of planted area. They do not measure yield, income or impact.</p>
    </aside>
    ${reportBody}
    <footer><p>Keep this draft private until its scope and figures have been reviewed in ImbewuField.</p></footer>
  </main>
</body>
</html>`;
}
