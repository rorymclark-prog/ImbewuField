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
