type SummaryRow = { section: string; metric: string; unit: string; value: number; currency: string; coverage: string };

function cell(value: string | number): string {
  const text = String(value);
  // Quoting alone does not stop spreadsheets from executing a text cell.
  const safe = typeof value === 'string' && /^[\s\uFEFF]*[=+@-]/u.test(text) ? "'" + text : text;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function recordSummaryCsv(rows: readonly SummaryRow[], from: string, through: string): string {
  const header = ['section','metric','unit','value','currency','from_inclusive','through_inclusive','coverage'];
  return [header, ...rows.map(row=>[row.section,row.metric,row.unit,row.value,row.currency,from,through,row.coverage])]
    .map(row=>row.map(cell).join(',')).join('\r\n') + '\r\n';
}
