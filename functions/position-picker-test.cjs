const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('./node_modules/typescript');

// Evaluate just the picker source in memory so these offline tests need no
// Firebase, function build, browser, or access to any saved garden.
const filename = require('node:path').join(__dirname, 'src/connector/position-picker.ts');
const javascript = ts.transpileModule(readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const exportsForTest = {};
vm.runInNewContext(javascript, { exports: exportsForTest, Buffer, require(id) {
  if (id === './policy') return { fail: (message, status) => { throw Object.assign(new Error(message), { status }); } };
  return require(id);
} }, { filename });
const { positionPicker } = exportsForTest;

const revision = 'ab'.repeat(32);
const drawing = {
  bounds: { left: 40, top: 100, width: 800, height: 480 }, counts: { items: 1, zones: 1, lines: 1 },
  svg: `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="640" viewBox="0 0 880 640" role="img">
<title>Synthetic Design Studio drawing</title><rect width="100%" height="100%" fill="#faf8f0"/>
<text x="40" y="42" fill="#173a28" font-family="sans-serif" font-size="25">Synthetic garden drawing</text>
<text x="40" y="72" fill="#537355" font-family="sans-serif" font-size="15">Drawing coordinates only</text>
<rect x="40" y="100" width="800" height="480" fill="#fffefa" stroke="#adb5a6"/>
<polygon points="120,196 440,196 440,388 120,388" fill="#1d5e8320" stroke="#1d5e83" stroke-width="3" stroke-dasharray="7 4"/>
<polyline points="200,436 680,436" fill="none" stroke="#206d8b" stroke-width="4" stroke-dasharray="7 4"/>
<circle cx="440" cy="340" r="8" fill="#f8fbf6" stroke="#1d5e83" stroke-width="2"/>
</svg>`,
};
const items = [{ itemId: 'planned-tree', label: 'Proposed orchard tree', x: 0.5, y: 0.5 }];
const traces = [
  { section: 'zones', featureId: 'planned-bed', label: 'Proposed growing area', points: [[0.1,0.2],[0.5,0.2],[0.5,0.6],[0.1,0.6]] },
  { section: 'lines', featureId: 'planned-pipe', label: 'Water pipe route', points: [[0.2,0.7],[0.8,0.7]] },
];
const html = positionPicker(drawing, items, revision, { traces });
if (process.env.IMBEWU_TEST_PICKER_PATH) writeFileSync(process.env.IMBEWU_TEST_PICKER_PATH, html, { mode: 0o600 });

class Element {
  constructor(tagName) {
    this.namespaceURI = 'http://www.w3.org/2000/svg';
    this.tagName = tagName;
    this.value = '';
    this.attributes = {};
    this.events = {};
    this.children = [];
    this.style = {};
  }
  addEventListener(name, callback) { this.events[name] = callback; }
  add(option) { this.append(option); }
  append(element) { this.children.push(element); }
  replaceChildren() { this.children = []; }
  setAttribute(name, value) { this.attributes[name] = value; }
  getScreenCTM() {
    return { inverse: () => ({ a: 2, d: 2, e: -200, f: -120 }) };
  }
  emit(event, data = {}) { return this.events[event]({ preventDefault() {}, ...data }); }
  focus() { this.focused = true; }
  select() { this.selected = true; }
}
function browser(documentHtml) {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, new Element(id));
    return elements.get(id);
  };
  element('data').textContent = documentHtml.match(/<script type="application\/json" id="data">([^<]*)<\/script>/)[1];
  const script = documentHtml.match(/<script>([\s\S]+)<\/script>/)[1];
  const svg = element('svg');
  const copied = [];
  const context = {
    document: { getElementById: element, querySelector: () => svg, createElementNS: (_namespace, name) => new Element(name) },
    Option: class { constructor(text, value) { this.text = text; this.value = value; } },
    DOMPoint: class { constructor(x,y) { this.x = x; this.y = y; } matrixTransform(m) { return {x:m.a*this.x+m.e,y:m.d*this.y+m.f}; } },
    navigator: { clipboard: { writeText: async text => { copied.push(text); } } },
  };
  vm.runInNewContext(script, context);
  return { element, copied, context, svg,
    choose(id, value) { element(id).value = String(value); element(id).emit('change'); },
    tap(x,y) { svg.emit('click',{ clientX: (drawing.bounds.left + drawing.bounds.width*x + 200)/2,
      clientY: (drawing.bounds.top + drawing.bounds.height*y + 120)/2 }); },
    key(key, shiftKey = false) { svg.emit('keydown', { key, shiftKey }); },
    result() { return element('selection').value ? JSON.parse(element('selection').value) : null; },
  };
}

test('the existing centre selection stays compatible and three-argument files have no trace data', () => {
  const page = browser(positionPicker(drawing, items, revision));
  assert.equal(page.element('trace-controls').hidden, true);
  assert.equal(page.element('mode').disabled, true);
  assert.equal(JSON.parse(page.element('data').textContent).traces, undefined);
  page.choose('symbol', 0);
  page.key('ArrowRight');
  assert.deepEqual(page.result(), { intent: 'preview', expectedRevision: revision, itemId: 'planned-tree', at: {x:0.51,y:0.5} });
  page.tap(0.7,0.81);
  assert.deepEqual(page.result().at, {x:0.7,y:0.81});
  page.element('clear').emit('click');
  assert.equal(page.result(), null);
});

test('ordered area vertices use the saved drawing at browser zoom and undo drops the last corner', async () => {
  const page = browser(html);
  page.choose('mode', 'trace');
  page.choose('trace', 0);
  page.tap(0.23,0.31);
  page.tap(0.51,0.28);
  assert.equal(page.result(), null);
  page.tap(0.62,0.53);
  const preview = { expectedRevision: revision, traces: [{ section: 'zones', featureId: 'planned-bed',
    points: [{x:0.23,y:0.31},{x:0.51,y:0.28},{x:0.62,y:0.53}] }] };
  assert.deepEqual(page.result(), preview);
  const overlay = page.svg.children.find(child => child.tagName === 'g');
  assert.deepEqual(overlay.children.filter(child => child.tagName === 'text').map(label => label.textContent), ['1','2','3']);
  assert.ok(overlay.children.some(child => child.tagName === 'polygon' && child.attributes.fill !== 'none'));
  page.tap(0.23,0.31);
  page.tap(-0.02,0.7);
  assert.deepEqual(page.result(), preview, 'repeat and out-of-frame selections cannot change the confirmed order');
  await page.element('copy').emit('click');
  assert.deepEqual(JSON.parse(page.copied[0]), preview);
  page.element('undo').emit('click');
  assert.equal(page.result(), null);
  page.tap(0.55,0.57);
  page.element('clear-trace').emit('click');
  assert.equal(page.result(), null);
  assert.equal(page.element('undo').disabled, true);
});

test('paths support keyboard entry and a new feature starts a new selection', async () => {
  const page = browser(positionPicker(drawing, [], revision, { traces }));
  assert.equal(page.element('trace-controls').hidden, false);
  page.choose('trace', 1);
  page.key('Enter');
  page.key('ArrowDown');
  assert.equal(page.result(), null, 'moving the cursor does not append a point');
  page.key('Enter');
  assert.deepEqual(page.result(), { expectedRevision: revision, traces: [{ section: 'lines', featureId: 'planned-pipe',
    points: [{x:0.2,y:0.7},{x:0.2,y:0.71}] }] });
  page.context.navigator.clipboard.writeText = async () => { throw new Error('clipboard unavailable'); };
  await page.element('copy').emit('click');
  assert.equal(page.element('details').open, true);
  assert.equal(page.element('selection').selected, true);
  page.choose('trace', 0);
  assert.equal(page.result(), null);
});

test('the offline document includes only mapped drawing choices and retains its strict script policy', () => {
  const unsafe = { ...traces[0], label: '</script><img src=x onerror=alert(1)>', privateSource: 'PRIVATE SOURCE' };
  const document = positionPicker(drawing, items, revision, { traces: [unsafe], siteId: 'site:-31.12345,29.98765' });
  assert.doesNotMatch(document, /<img src=x|PRIVATE SOURCE|31\.12345|29\.98765/);
  const script = document.match(/<script>([\s\S]+)<\/script>/)[1];
  assert.ok(document.includes("default-src 'none'; script-src 'sha256-" + createHash('sha256').update(script).digest('base64') + "'"));
  assert.doesNotMatch(script, /\b(fetch|localStorage|sessionStorage|XMLHttpRequest)\b/);
});
