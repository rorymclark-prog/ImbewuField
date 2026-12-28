import { createHash } from 'crypto';
import type { exportDrawing } from './design-drawing';
import { fail } from './policy';

type Choice = { itemId: string; label: string; x: number; y: number };

// This script has no account session or save path. A tap names a proposed centre
// in the saved frame, independent of browser zoom, screen size or page scroll.
const behaviour = `
const el = id => document.getElementById(id);
const { choices, bounds, revision } = JSON.parse(el('data').textContent);
const svg = document.querySelector('svg');
const select = el('symbol');
const note = el('note');
const output = el('selection');
let destination = null;
const result = el('result');
const digits = n => Number(n.toFixed(6));
const coords = p => [digits(p.x), digits(p.y)].join(', ');
const point = p => ({ cx: bounds.left + p.x * bounds.width, cy: bounds.top + p.y * bounds.height });
function mark(tag, attrs) {
  const shape = document.createElementNS(svg.namespaceURI, tag);
  for (const [k,v] of Object.entries(attrs)) shape.setAttribute(k, v);
  svg.append(shape);
  return shape;
}
const current = mark('circle', {r:15, fill:'#087a6730', stroke:'#076552', 'stroke-width':3});
const path = mark('line', {stroke:'#963e17', 'stroke-width':3, 'stroke-dasharray':'7 5'});
const target = mark('circle', {r:11, fill:'#ca602b', stroke:'white', 'stroke-width':3});
function set(node, attrs) {
  for (const [k,v] of Object.entries(attrs)) node.setAttribute(k, v);
}
function clearTarget() {
  path.style.display = target.style.display = 'none';
  destination = null;
  el('details').open = false;
  output.value = '';
  result.hidden = true;
  el('copy').textContent = 'Copy selection';
}
function reset() {
  clearTarget();
  const choice = choices[select.value];
  current.style.display = choice ? '' : 'none';
  if (!choice) {
    note.textContent = choices.length ? 'Choose a planned item first.' : 'This drawing has no standalone planned items available to move.';
    return;
  }
  set(current, point(choice));
  note.textContent = 'The green ring marks the current centre. Tap the drawing or use the arrow keys to choose a new centre.';
}
choices.forEach((row,i) => select.add(new Option((i+1) + '. ' + row.label + '  (' + coords(row) + ')', String(i))));
select.disabled = !choices.length;
select.addEventListener('change',reset);
el('clear').addEventListener('click',reset);
svg.addEventListener('click', event => {
  const choice = choices[select.value];
  if (!choice) return;
  const local = new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse());
  const x = (local.x-bounds.left)/bounds.width, y = (local.y-bounds.top)/bounds.height;
  place(choice,x,y);
});
svg.setAttribute('tabindex','0');
svg.setAttribute('aria-label','Garden drawing. Use the arrow keys to choose a new centre.');
svg.addEventListener('keydown', event => {
  const choice = choices[select.value];
  const directions = {ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
  if (!choice || !Object.hasOwn(directions,event.key)) return;
  event.preventDefault();
  const [dx,dy] = directions[event.key];
  const base = destination || choice;
  place(choice, digits(base.x + dx/100), digits(base.y + dy/100));
});
function place(choice,x,y) {
  clearTarget();
  if (!(x>=0 && x<=1 && y>=0 && y<=1)) {
    note.textContent = 'Choose a point inside the drawing frame.';
    return;
  }
  const at = {x:digits(x),y:digits(y)};
  if (coords(at) === coords(choice)) {
    note.textContent = 'Choose a different centre.';
    return;
  }
  destination = at;
  const a = point(choice), b = point(at);
  set(target,b);
  set(path,{x1:a.cx,y1:a.cy,x2:b.cx,y2:b.cy});
  path.style.display = target.style.display = '';
  note.textContent = 'From ' + coords(choice) + ' to ' + coords(at) + '. The orange dot is your proposed centre.';
  output.value = JSON.stringify({intent:'preview',expectedRevision:revision,itemId:choice.itemId,at});
  result.hidden = false;
}
el('copy').addEventListener('click', async () => {
  const text = output.value;
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    if (output.value === text) el('copy').textContent = 'Copied';
  } catch {
    el('copy').textContent = 'Select and copy the text below';
    el('details').open = true;
    output.focus();
    output.select();
  }
});
reset();
`;

export function positionPicker(drawing: ReturnType<typeof exportDrawing>, items: Choice[], revision: string) {
  // Put only eligible centres and their IDs into the data block. User labels
  // never become markup or executable script, even when they contain end tags.
  const choices = items.map(({ itemId, label, x, y }) => ({ itemId, label, x, y }));
  const data = JSON.stringify({ choices, bounds: drawing.bounds, revision }).replaceAll('<', '\\u003c');
  const hash = createHash('sha256').update(behaviour).digest('base64');
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Choose a position · ImbewuField</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#153e32;background:#f7f6f0;font:1rem/1.45 system-ui,sans-serif}
main{max-width:980px;margin:auto;padding:clamp(.65rem,2vw,2rem)}
h1{font-size:clamp(1.45rem,3vw,2rem);line-height:1.15;margin:.3rem 0}p{margin:.45rem 0 .8rem}
small{font-weight:700;color:#795124;letter-spacing:.08em}label{display:block;font-weight:650}
select,button,textarea{width:100%;padding:.65rem;border-radius:.5rem;border:1px solid #9fae9e;font:inherit;background:white;color:inherit}
.controls{display:grid;grid-template-columns:1fr auto;gap:.45rem;align-items:end}
select{min-width:0}button{width:auto;cursor:pointer}#copy{background:#15523f;color:white;font-weight:600}
svg{display:block;width:100%;height:auto;cursor:crosshair;user-select:none;border:1px solid #c9c9b9;border-radius:.5rem}
#result{margin:0 0 .75rem;padding:.75rem;border-left:4px solid #b45425;background:#fff}
textarea{margin-top:.45rem;font: .8rem/1.35 ui-monospace,monospace;overflow-wrap:anywhere;resize:vertical}
summary{cursor:pointer;margin-top:.7rem;font-size:.9rem}
@media(max-width:739px){main{display:flex;flex-direction:column}section{display:contents}#note{min-height:4.4em;margin-bottom:.35rem}#result{order:1;margin-top:.65rem}}
@media(min-width:740px){main{display:grid;grid-template-columns:minmax(0,1fr) 18rem;gap:1rem;align-items:start}
header{grid-column:1/-1}section{grid-column:2;grid-row:2;position:sticky;top:.75rem}svg{grid-column:1;grid-row:2}}
</style></head>
<body><main><header><small>IMBEWUFIELD · PRIVATE PREVIEW</small>
<h1>Choose a new position</h1>
<p>Pick a planned item, then tap where you want it to go. This drawing stays on your device. Nothing is saved to your garden.</p></header>
<section><label for="symbol">Planned item</label>
<div class="controls"><select id="symbol"><option value="">Choose an item</option></select><button id="clear" type="button">Reset</button></div>
<p role="status" id="note">Open this file in a browser to select a position.</p>
<div id="result" hidden><p>Paste this selection into your chat for a preview. Review the move before approving it.</p>
<button type="button" id="copy">Copy selection</button>
<details id="details"><summary>Selection details</summary><textarea id="selection" aria-label="Position for the assistant" readonly rows="6"></textarea></details></div></section>
${drawing.svg}
</main><script type="application/json" id="data">${data}</script><script>${behaviour}</script></body></html>`;
  if (Buffer.byteLength(html) > 256 * 1024) fail('This drawing is too large for the position picker. Use Studio.', 413);
  return html;
}
