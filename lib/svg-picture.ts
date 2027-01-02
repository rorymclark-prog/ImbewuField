'use client';

// A picture of the Studio canvas. Browsers refuse to read back a canvas that drew HTML inside an
// SVG, so the HTML name labels are redrawn as plain SVG text first.
import { MAX_LIVE_PICTURE } from './live-assistant';

const SVG = 'http://www.w3.org/2000/svg';
const FONT = 'Arial, Helvetica, sans-serif';

function make(name: string, values: Record<string, string | number>) {
  const node = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(values)) node.setAttribute(key, String(value));
  return node;
}

/** One HTML label as a dark pill with its text. Returns nothing for the rename and size editors. */
export function plainLabel(label: Element, measure: (text: string, size: number) => number): SVGElement | null {
  const text = label.textContent?.trim();
  if (!text || label.querySelector('input, textarea, button, select')) return null;
  const read = (name: string) => Number(label.getAttribute(name)) || 0;
  const styled = [...label.querySelectorAll<HTMLElement>('div')].find(node => node.style.fontSize);
  const size = parseFloat(styled?.style.fontSize ?? '') || 9;
  const room = read('width');
  let shown = text;
  while (shown.length > 2 && measure(shown, size) + 12 > room) shown = shown.slice(0, -2).trimEnd() + '…';
  const width = Math.min(room, measure(shown, size) + 12), height = size + 9;
  const cx = read('x') + room / 2, cy = read('y') + read('height') / 2;
  const group = make('g', {});
  group.append(make('rect', { x: cx - width / 2, y: cy - height / 2, width, height, rx: 8, fill: '#20190f', 'fill-opacity': 0.9 }));
  const words = make('text', { x: cx, y: cy + size * 0.35, 'text-anchor': 'middle', 'font-size': size, 'font-family': FONT, fill: '#F4EDD8' });
  words.textContent = shown;
  group.append(words);
  return group as SVGElement;
}

const asDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as string);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/** Base64 JPEG without its data URL prefix, small enough for one Firestore document. */
export async function svgPicture(svg: SVGSVGElement, width: number, height: number, credit?: string): Promise<string> {
  const canvas = document.createElement('canvas');
  const ink = canvas.getContext('2d');
  if (!ink) throw Error('No drawing surface.');
  const measure = (text: string, size: number) => { ink.font = `${size}px ${FONT}`; return ink.measureText(text).width; };
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute('xmlns', SVG);
  copy.setAttribute('width', String(width));
  copy.setAttribute('height', String(height));
  copy.setAttribute('font-family', FONT);
  for (const label of copy.querySelectorAll('foreignObject')) {
    const plain = plainLabel(label, measure);
    if (plain) label.replaceWith(plain); else label.remove();
  }
  for (const image of copy.querySelectorAll('image')) {
    const href = image.getAttribute('href') ?? image.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? '';
    if (href.startsWith('data:')) continue;
    try { image.setAttribute('href', await asDataUrl(await (await fetch(href)).blob())); } catch { image.remove(); }
  }
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
  try {
    const drawn = new Image();
    await new Promise<void>((resolve, reject) => {
      drawn.onload = () => resolve();
      drawn.onerror = () => reject(Error('The canvas could not be drawn.'));
      drawn.src = url;
    });
    for (const side of [1280, 960, 720]) {
      const scale = Math.min(1, side / Math.max(width, height));
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      ink.fillStyle = svg.style.background || '#FFFEFA';
      ink.fillRect(0, 0, canvas.width, canvas.height);
      ink.drawImage(drawn, 0, 0, canvas.width, canvas.height);
      if (credit) {
        const wide = measure(credit, 12) + 12;
        ink.fillStyle = '#142418';
        ink.fillRect(canvas.width - wide, canvas.height - 20, wide, 20);
        ink.fillStyle = '#ffffff';
        ink.fillText(credit, canvas.width - wide + 6, canvas.height - 6);
      }
      for (const quality of [0.85, 0.7]) {
        const jpeg = canvas.toDataURL('image/jpeg', quality).split(',')[1];
        if (jpeg && jpeg.length <= MAX_LIVE_PICTURE) return jpeg;
      }
    }
    throw Error('The picture is too large.');
  } finally { URL.revokeObjectURL(url); }
}
