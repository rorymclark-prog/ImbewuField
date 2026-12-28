import { createHash } from 'crypto';
import type { exportDrawing } from './design-drawing';
import { fail } from './policy';

type Choice = { itemId: string; label: string; x: number; y: number };
type TraceChoice = { section: 'lines' | 'zones'; featureId: string; label: string; points: [number, number][] };

// This script has no account session or save path. A tap names a point
// in the saved frame, independent of browser zoom, screen size or page scroll.
const behaviour = `
const el = id => document.getElementById(id);
const { choices, traces = [], bounds, revision } = JSON.parse(el('data').textContent);
const svg = document.querySelector('svg');
const select = el('symbol');
const traceSelect = el('trace');
const modeSelect = el('mode');
const note = el('note');
const output = el('selection');
let mode = 'centre';
let destination = null;
let vertices = [];
let cursor = null;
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
const traceLayer = mark('g', {'aria-hidden':'true', 'pointer-events':'none'});
function set(node, attrs) {
  for (const [k,v] of Object.entries(attrs)) node.setAttribute(k, v);
}
function clearSelection() {
  el('details').open = false;
  output.value = '';
  result.hidden = true;
  el('copy').textContent = 'Copy selection';
}
function clearTarget() {
  path.style.display = target.style.display = 'none';
  destination = null;
  clearSelection();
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
function inside(x,y) {
  return x>=0 && x<=1 && y>=0 && y<=1;
}
function traceMark(tag, attrs, value) {
  const shape = document.createElementNS(svg.namespaceURI, tag);
  set(shape, attrs);
  if (value) shape.textContent = value;
  traceLayer.append(shape);
}
function tracePoints(points) {
  return points.map(p => { const {cx,cy} = point(p); return cx + ',' + cy; }).join(' ');
}
function refreshTrace(message) {
  clearSelection();
  traceLayer.replaceChildren();
  const choice = traces[traceSelect.value];
  el('undo').disabled = vertices.length === 0;
  el('clear-trace').disabled = vertices.length === 0 && !cursor;
  if (!choice) {
    note.textContent = 'Choose a proposed path or area.';
    return;
  }
  const area = choice.section === 'zones';
  const saved = choice.points.map(([x,y]) => ({x,y}));
  traceMark(area ? 'polygon' : 'polyline', {points:tracePoints(saved), fill:'none', stroke:'#076552', 'stroke-width':4});
  const ready = vertices.length >= (area ? 3 : 2);
  if (vertices.length >= 2) {
    traceMark(area && ready ? 'polygon' : 'polyline', {points:tracePoints(vertices),
      fill:area && ready ? '#ca602b26' : 'none', stroke:'#963e17', 'stroke-width':4, 'stroke-dasharray':'7 5'});
  }
  vertices.forEach((p,index) => {
    const {cx,cy} = point(p);
    traceMark('circle', {cx,cy,r:17,fill:'#a64219',stroke:'white','stroke-width':3});
    traceMark('text', {x:cx,y:cy + 5.5,'text-anchor':'middle', fill:'white',
      'font-size':15,'font-weight':700,'font-family':'system-ui,sans-serif'}, String(index + 1));
  });
  if (cursor) traceMark('circle', {...point(cursor),r:20,fill:'none',stroke:'#6741a3','stroke-width':4});
  const enough = area ? 'Choose at least three corners. The last corner joins the first.' : 'Choose at least two points.';
  const count = vertices.length + (vertices.length === 1 ? ' point selected.' : ' points selected.');
  note.textContent = message || (vertices.length ? count : 'The green line shows the saved trace.')
    + ' ' + enough + ' Tap in order, or use the arrow keys and press Enter to add a point.';
  if (!ready) return;
  const {section,featureId} = choice;
  const points = vertices.map(({x,y}) => ({x,y}));
  output.value = JSON.stringify({expectedRevision:revision,traces:[{section,featureId,points}]});
  result.hidden = false;
}
function resetTrace() {
  vertices = [];
  cursor = null;
  refreshTrace();
}
function addVertex(x,y) {
  if (!traces[traceSelect.value]) return;
  if (!inside(x,y)) {
    note.textContent = 'Choose a point inside the drawing frame.';
    return;
  }
  const p = {x:digits(x),y:digits(y)};
  if (vertices.length >= 200) {
    note.textContent = 'The preview allows up to 200 points. Undo a point to change the trace.';
    return;
  }
  if (vertices.some(old => old.x === p.x && old.y === p.y)) {
    note.textContent = 'That point is already selected. For an area, the last point joins the first automatically.';
    return;
  }
  vertices.push(p);
  cursor = null;
  refreshTrace();
}
function showMode() {
  mode = modeSelect.value;
  const tracing = mode === 'trace';
  el('centre-controls').hidden = tracing;
  el('trace-controls').hidden = !tracing;
  el('centre-result').hidden = tracing;
  el('trace-result').hidden = !tracing;
  svg.setAttribute('aria-label', tracing
    ? 'Garden drawing. Use the arrow keys to position a point, then press Enter to add it.'
    : 'Garden drawing. Use the arrow keys to choose a new centre.');
  if (tracing) {
    clearTarget();
    current.style.display = 'none';
    resetTrace();
  } else {
    traceLayer.replaceChildren();
    reset();
  }
}
choices.forEach((row,i) => select.add(new Option((i+1) + '. ' + row.label + '  (' + coords(row) + ')', String(i))));
traces.forEach((row,i) => traceSelect.add(new Option((row.section === 'zones' ? 'Area ' : 'Path ') + (i+1) + ' · ' + row.label, String(i))));
select.disabled = !choices.length;
modeSelect.disabled = !choices.length || !traces.length;
modeSelect.value = traces.length && !choices.length ? 'trace' : 'centre';
modeSelect.addEventListener('change',showMode);
select.addEventListener('change',reset);
traceSelect.addEventListener('change',resetTrace);
el('clear').addEventListener('click',reset);
el('clear-trace').addEventListener('click',resetTrace);
el('undo').addEventListener('click',() => {
  vertices.pop();
  cursor = null;
  refreshTrace();
});
svg.addEventListener('click', event => {
  const matrix = svg.getScreenCTM();
  if (!matrix) return;
  const local = new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
  const x = (local.x-bounds.left)/bounds.width, y = (local.y-bounds.top)/bounds.height;
  if (mode === 'trace') addVertex(x,y);
  else if (choices[select.value]) place(choices[select.value],x,y);
});
svg.setAttribute('tabindex','0');
svg.addEventListener('keydown', event => {
  const directions = {ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
  if (mode === 'trace') {
    const choice = traces[traceSelect.value];
    if (!choice) return;
    const [x,y] = choice.points[0];
    const base = cursor || vertices[vertices.length-1] || {x,y};
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      addVertex(base.x,base.y);
    } else if (Object.hasOwn(directions,event.key)) {
      event.preventDefault();
      const [dx,dy] = directions[event.key];
      const step = event.shiftKey ? 0.001 : 0.01;
      const next = {x:digits(base.x + dx*step),y:digits(base.y + dy*step)};
      if (!inside(next.x,next.y)) return;
      cursor = next;
      refreshTrace('Point at ' + coords(cursor) + '. Press Enter to add it.');
    }
    return;
  }
  const choice = choices[select.value];
  if (!choice || !Object.hasOwn(directions,event.key)) return;
  event.preventDefault();
  const [dx,dy] = directions[event.key];
  const base = destination || choice;
  place(choice, digits(base.x + dx/100), digits(base.y + dy/100));
});
function place(choice,x,y) {
  clearTarget();
  if (!inside(x,y)) {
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
showMode();
`;

export function positionPicker(drawing: ReturnType<typeof exportDrawing>, items: Choice[], revision: string,
  options?: { traces: readonly TraceChoice[] }) {
  // Put only eligible features and drawing points into the data block. User labels
  // never become markup or executable script, even when they contain end tags.
  const choices = items.map(({ itemId, label, x, y }) => ({ itemId, label, x, y }));
  const traces = options?.traces.map(({ section, featureId, label, points }) => ({ section, featureId, label, points })) ?? [];
  const hasBothModes = choices.length > 0 && traces.length > 0;
  const title = traces.length ? 'Mark a change on the drawing' : 'Choose a new position';
  const intro = hasBothModes ? 'Choose a placement or trace, then mark the drawing.'
    : traces.length ? 'Choose a proposed path or area, then mark its replacement points in order.'
    : 'Pick a planned item, then tap where you want it to go.';
  const data = JSON.stringify({ choices, bounds: drawing.bounds, revision, ...(traces.length ? { traces } : {}) }).replaceAll('<', '\\u003c');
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
[hidden]{display:none!important}.picker-mode{margin-bottom:.75rem}
select,button,textarea{width:100%;padding:.65rem;border-radius:.5rem;border:1px solid #9fae9e;font:inherit;background:white;color:inherit}
.controls{display:grid;grid-template-columns:1fr auto;gap:.45rem;align-items:end}
select{min-width:0}select,button{min-height:44px}button{width:auto;cursor:pointer}button:disabled{opacity:.55;cursor:default}
.trace-actions{display:flex;flex-wrap:wrap;gap:.45rem;margin-top:.45rem}#copy{background:#15523f;color:white;font-weight:600}
svg{display:block;width:100%;height:auto;cursor:crosshair;user-select:none;border:1px solid #c9c9b9;border-radius:.5rem}
#result{margin:0 0 .75rem;padding:.75rem;border-left:4px solid #b45425;background:#fff}
textarea{margin-top:.45rem;font: .8rem/1.35 ui-monospace,monospace;overflow-wrap:anywhere;resize:vertical}
summary{cursor:pointer;margin-top:.7rem;font-size:.9rem}
@media(max-width:739px){main{display:flex;flex-direction:column}section{display:contents}#note{min-height:4.4em;margin-bottom:.35rem}#trace-controls:not([hidden])+#note{min-height:6.1em}#result{order:1;margin-top:.65rem}}
@media(min-width:740px){main{display:grid;grid-template-columns:minmax(0,1fr) 18rem;gap:1rem;align-items:start}
header{grid-column:1/-1}section{grid-column:2;grid-row:2;position:sticky;top:.75rem}svg{grid-column:1;grid-row:2}}
</style></head>
<body><main><header><small>IMBEWUFIELD · PRIVATE PREVIEW</small>
<h1>${title}</h1>
<p>${intro} This drawing stays on your device. Nothing is saved to your garden.</p></header>
<section><div class="picker-mode"${hasBothModes ? '' : ' hidden'}><label for="mode">Selection type</label>
<select id="mode"><option value="centre">Move a planned item</option><option value="trace">Redraw a proposed path or area</option></select></div>
<div id="centre-controls"><label for="symbol">Planned item</label>
<div class="controls"><select id="symbol"><option value="">Choose an item</option></select><button id="clear" type="button">Reset</button></div></div>
<div id="trace-controls" hidden><label for="trace">Proposed path or area</label>
<select id="trace"><option value="">Choose a path or area</option></select>
<div class="trace-actions"><button id="undo" type="button" disabled>Undo last point</button><button id="clear-trace" type="button" disabled>Clear points</button></div></div>
<p role="status" id="note">Open this file in a browser to select a position.</p>
<div id="result" hidden><p id="centre-result">Paste this selection into your chat for a preview. Review the move before approving it.</p>
<p id="trace-result" hidden>Paste these ordered points into the chat for this garden. Ask for a reshape preview using the included revision. Review the path or outline before any save.</p>
<button type="button" id="copy">Copy selection</button>
<details id="details"><summary>Selection details</summary><textarea id="selection" aria-label="Drawing coordinates for the assistant" readonly rows="6"></textarea></details></div></section>
${drawing.svg}
</main><script type="application/json" id="data">${data}</script><script>${behaviour}</script></body></html>`;
  if (Buffer.byteLength(html) > 256 * 1024) fail('This drawing is too large for the position picker. Use Studio.', 413);
  return html;
}
