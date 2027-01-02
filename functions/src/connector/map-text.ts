// Labels are plain text. A grower's site name and source credit must never become SVG markup.
export function label(
  x: number,
  y: number,
  text: string,
  size = 20,
  color = '#143e33',
  bold = false,
  anchor: 'start' | 'middle' | 'end' = 'start',
) {
  const clean = text
    .replace(/[^\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, ' ')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="sans-serif" font-size="${size}" fill="${color}" font-weight="${bold ? 'bold' : 'normal'}">${clean}</text>`;
}

// The whole garden can have more categories than any single sheet. Use the
// space above the footer, keeping a readable line height even on larger sites.
export function mapKeyRows(legend: { label: string; color: string; count: number; recorded: number; proposed: number }[], dense: boolean) {
  const first = dense ? 202 : 264;
  const last = 794;
  const minGap = 18;
  const capacity = Math.floor((last - first) / minGap) + 1;
  const overflow = legend.length > capacity;
  const visible = overflow ? capacity - 1 : legend.length;
  const gap = Math.min(35, Math.floor((last - first) / Math.max(1, visible - 1 + Number(overflow))));
  const size = Math.min(18, gap - 3);
  const known = legend.every(r => r.recorded + r.proposed === r.count);
  // One symbol can belong to both groups, e.g. nine recorded beds and one
  // proposed bed. Preserve the total if any records have unknown status.
  let svg = known
    ? label(1325, first - 23, 'Recorded', 15, '#143e33', true, 'end') +
      label(1418, first - 23, 'Proposed', 15, '#143e33', true, 'end')
    : label(1418, first - 23, 'Total', 15, '#143e33', true, 'end');
  legend.slice(0, visible).forEach((row, i) => {
    const y = first + i * gap;
    const swatch = size - 2;
    const chars = Array.from(row.label);
    const name = chars.length > 27 ? chars.slice(0, 26).join('') + '…' : row.label;
    svg += `<rect x="995" y="${y - swatch + 1}" width="${swatch}" height="${swatch}" rx="3" fill="${row.color}"/>` +
      label(1020, y, name, size);
    if (known) svg += label(1325, y, String(row.recorded || '–'), size, '#143e33', true, 'end');
    svg += label(1418, y, String((known ? row.proposed : row.count) || '–'), size, '#143e33', true, 'end');
  });
  if (overflow) svg += label(995, last, `+${legend.length - visible} categories in the full key`, 15);
  return svg;
}
