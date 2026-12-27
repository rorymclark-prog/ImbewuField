import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { APP_GUIDES } from '../lib/course-app-guides.ts';
import { STUDIES_PATHWAY_PAGES } from '../lib/studies-pathway-pack.ts';
import { unavailablePageFromSearch } from '../lib/offline-unavailable.ts';
import { actualOfflineUi } from './offline-ui-renderer.ts';

// Execute the shipped worker, with no browser HTTP cache. Checking only its URL list
// missed the real first-visit failure: HTML was present but the app's scripts were not.
const source = readFileSync(new URL('../app/sw.js/route.ts', import.meta.url), 'utf8');
const literal = source.slice(source.indexOf('const SW_SOURCE = ') + 18, source.indexOf('\nexport async function GET'));
function harness(failAsset = false) {
  const origin = 'https://field.test';
  const buckets = new Map<string, Map<string, Response>>();
  const listeners: Record<string, (event: any) => void> = {};
  let online = true, activated = false;
  const key = (value: any) => new URL(typeof value === 'string' ? value : value.url, origin).href;
  const html = '<html><script src="/_next/static/chunks/home.js"></script><link href="/_next/static/css/home.css" rel="stylesheet"></html>';
  const fetcher = async (value: any) => {
    if (!online) throw Error('No signal');
    const path = new URL(key(value)).pathname;
    if (path === '/example') return new Response(html.replace('home.js', 'example.js'), { headers: { 'content-type': 'text/html' } });
    if (failAsset && path.endsWith('example.js')) return new Response('missing', { status: 404 });
    if (failAsset && path.endsWith('home.js')) return new Response('missing', { status: 404 });
    if (path.endsWith('.js')) return new Response('window.booted = true');
    if (path.endsWith('.css')) return new Response('@font-face{src:url(../media/font.woff2)}');
    if (path.endsWith('.woff2')) return new Response('font');
    if (path.endsWith('.png') || path.endsWith('.json')) return new Response('asset');
    return new Response(html, { headers: { 'content-type': 'text/html' } });
  };
  const caches = {
    open: async (name: string) => {
      if (!buckets.has(name)) buckets.set(name, new Map());
      const rows = buckets.get(name)!;
      return {
        match: async (request: any) => rows.get(key(request))?.clone(),
        put: async (request: any, response: Response) => { rows.set(key(request), response.clone()); },
        // Lesson migrations use the standard per-cache enumeration/deletion methods too.
        keys: async () => [...rows.keys()].map(url => new Request(url)),
        delete: async (request: any) => rows.delete(key(request)),
        add: async (request: any) => { const r = await fetcher(request); if (!r.ok) throw Error('bad'); rows.set(key(request), r); },
      };
    },
    keys: async () => [...buckets.keys()],
    delete: async (name: string) => buckets.delete(name),
    match: async (request: any) => {
      for (const rows of buckets.values()) { const r = rows.get(key(request)); if (r) return r.clone(); }
    },
  };
  const worker = vm.runInNewContext(literal, { BUILD_ID: 'new', APP_GUIDES, STUDIES_PATHWAY_PAGES });
  // bug-08's navigation timeout races fetch against setTimeout; unref so a timer that loses the
  // race (the mock fetcher above always resolves immediately) cannot hold the test process open.
  const timers = { setTimeout: (fn: () => void, ms: number) => { const t = global.setTimeout(fn, ms); t.unref?.(); return t; }, clearTimeout: global.clearTimeout };
  vm.runInNewContext(worker, { URL, Response, Map, Set, fetch: fetcher, caches, ...timers,
    self: { location: { origin }, addEventListener: (name: string, cb: any) => { listeners[name] = cb; },
      skipWaiting: async () => { activated = true; }, clients: { claim: async () => {} } },
  });
  async function lifecycle(name: string) {
    const work: Promise<any>[] = [];
    listeners[name]({ waitUntil: (p: Promise<any>) => work.push(p) });
    await Promise.all(work);
  }
  async function request(path: string, navigate = false) {
    let response: Promise<Response> | undefined;
    const background: Promise<any>[] = [];
    listeners.fetch({ request: { url: key(path), method: 'GET', mode: navigate ? 'navigate' : 'cors' },
      respondWith: (p: Promise<Response>) => { response = p; }, waitUntil: (p: Promise<any>) => background.push(p) });
    const result = await response;
    await Promise.all(background);
    return result;
  }
  async function message(type: string, paths: string[]) {
    const work: Promise<any>[] = [], replies: any[] = [];
    listeners.message({ data: { type, paths }, ports: [{ postMessage: (value: any) => replies.push(value) }], waitUntil: (p: Promise<any>) => work.push(p) });
    await Promise.all(work);
    return replies;
  }
  return { lifecycle, request, message, caches, buckets, offline: () => { online = false; }, activated: () => activated };
}

test('one in-app example visit saves a real document without downloading it for every Home visitor', async () => {
  const h = harness();
  await h.lifecycle('install');
  await h.lifecycle('activate');
  assert.equal(await h.caches.match('/example'), undefined);
  // A Next.js transition does not issue a document navigation. An unrelated
  // path in the message must never turn this into a private page downloader.
  await h.message('SAVE_EXAMPLE_PAGE', ['/private']);
  assert.equal(await h.caches.match('/private'), undefined);
  assert.ok(await h.caches.match('/_next/static/chunks/example.js'));
  h.offline();
  const response = (await h.request('/example', true))!;
  assert.equal(response.status, 200);
  assert.match(await response.text(), /example\.js/);
});

test('missing example scripts cannot leave behind a falsely saved report', async () => {
  const h = harness(true);
  await h.message('SAVE_EXAMPLE_PAGE', []);
  assert.equal(await h.caches.match('/example'), undefined);
});

test('a requested guide saves its page and dependencies and reopens with no network', async () => {
  const h = harness();
  await h.lifecycle('install');
  const path = APP_GUIDES[0].href;
  const result = await h.message('PREPARE_FIELD_PAGES', [path]);
  assert.ok(result.some(p => p.path === path && p.ready && !p.error));
  h.offline();
  assert.match(await (await h.request(path, true))!.text(), /home.js/);
  const shell = await h.caches.open('imbewufield-shell-new');
  await shell.delete('/_next/static/media/font.woff2');
  const incomplete = await h.message('FIELD_PAGE_STATUS', [path]);
  assert.equal(incomplete.find(p => p.path === path).ready, false, 'evicting a CSS dependency must remove readiness');
});

test('unknown guide paths are not downloaded or reported ready', async () => {
  const h = harness();
  const result = await h.message('PREPARE_FIELD_PAGES', ['/student/guides/not-a-guide']);
  assert.equal(result.filter(p => p.path).length, 0);
});

test('requested Finance and Design reading pages reopen offline, and a missing startup file retracts readiness', async () => {
  const h = harness();
  await h.lifecycle('install');
  const pages = ['/student/finance/f1-1', '/student/design/d4-1'];
  const prepared = await h.message('PREPARE_FIELD_PAGES', pages);
  for (const path of pages) assert.ok(prepared.some(p => p.path === path && p.ready && !p.error), `${path} should prepare`);
  h.offline();
  for (const path of pages) assert.match(await (await h.request(path, true))!.text(), /home.js/);
  const shell = await h.caches.open('imbewufield-shell-new');
  await shell.delete('/_next/static/media/font.woff2');
  const incomplete = await h.message('FIELD_PAGE_STATUS', pages);
  for (const path of pages) assert.equal(incomplete.find(p => p.path === path).ready, false, `${path} must not claim offline readiness without its CSS dependency`);
});

test('a deliberately downloaded Finance workbook is served from the course cache offline', async () => {
  const h = harness();
  const cache = await h.caches.open('imbewu-course-v1');
  await cache.put('/finance-course/workbooks/f2.pdf', new Response('finance workbook'));
  h.offline();
  assert.equal(await (await h.request('/finance-course/workbooks/f2.pdf'))!.text(), 'finance workbook');
});

test('saved guide audio respects its revision and plays without background network work', async () => {
  const h = harness();
  const cache = await h.caches.open('imbewu-course-v1');
  await cache.put('/app-guide-audio/mapping/prepare.mp3?v=old', new Response('old recording'));
  await cache.put('/app-guide-audio/mapping/prepare.mp3?v=new', new Response('current recording'));
  await cache.put('/studies-guides/sketch-the-site.jpg', new Response('shared illustration'));
  h.offline();
  assert.equal(await (await h.request('/app-guide-audio/mapping/prepare.mp3?v=new'))!.text(), 'current recording');
  await assert.rejects(h.request('/app-guide-audio/mapping/prepare.mp3?v=unavailable'), /No signal/);
  assert.equal(await (await h.request('/studies-guides/sketch-the-site.jpg'))!.text(), 'shared illustration');
});

test('first installation can reopen home and fetch its JS, CSS and fonts without network', async () => {
  const h = harness();
  await h.lifecycle('install');
  assert.equal(h.activated(), true);
  await h.lifecycle('activate');
  h.offline();
  assert.match(await (await h.request('/home', true))!.text(), /home.js/);
  assert.match(await (await h.request('/_next/static/chunks/home.js'))!.text(), /booted/);
  assert.match(await (await h.request('/_next/static/css/home.css'))!.text(), /font-face/);
  assert.equal(await (await h.request('/_next/static/media/font.woff2'))!.text(), 'font');
});

test('a failed startup asset prevents activation and keeps the previous working shell', async () => {
  const h = harness(true);
  const old = await h.caches.open('imbewufield-shell-old');
  await old.put('/home', new Response('working previous version'));
  await assert.rejects(h.lifecycle('install'), /Startup asset unavailable/);
  assert.equal(h.activated(), false);
  assert.equal(await (await old.match('/home'))!.text(), 'working previous version');
  assert.equal(await (await h.caches.open('imbewufield-shell-new')).match('/home'), undefined);
});

test('updates preserve one old build and lesson downloads while preferring the new startup page', async () => {
  const h = harness();
  for (const name of ['imbewufield-shell-ancient', 'imbewufield-runtime-ancient', 'imbewufield-shell-old', 'imbewufield-runtime-old', 'imbewu-course-v1']) {
    const cache = await h.caches.open(name);
    await cache.put('/home', new Response(name));
  }
  await h.lifecycle('install'); await h.lifecycle('activate'); h.offline();
  assert.ok(!h.buckets.has('imbewufield-shell-ancient'));
  assert.ok(!h.buckets.has('imbewufield-runtime-ancient'));
  assert.ok(h.buckets.has('imbewufield-shell-old'));
  assert.ok(h.buckets.has('imbewufield-runtime-old'));
  assert.ok(h.buckets.has('imbewu-course-v1'));
  // D8 (field-readiness review, 18 December 2026): this line used to expect Home's HTML for a page
  // never opened on the phone. That WAS the defect: the grower saw Home under their page's address.
  // The build's offline page is saved here, so the unsaved page now goes to it and is named there.
  const unsaved = (await h.request('/unvisited', true))!;
  assert.equal(unsaved.status, 302);
  assert.equal(unsaved.headers.get('location'), 'https://field.test/offline?unavailable=%2Funvisited');
  assert.match(await (await h.request('/home', true))!.text(), /home.js/);
});

test('offline, a page never opened goes to the saved offline page, which names it', async () => {
  const h = harness();
  await h.lifecycle('install'); await h.lifecycle('activate');
  // Opened once with signal: it must still reopen as itself without signal.
  await h.request('/records', true);
  h.offline();
  for (const [path, encoded] of [['/cropplan', '%2Fcropplan'], ['/journal', '%2Fjournal'], ['/design?site=a&tab=beds', '%2Fdesign%3Fsite%3Da%26tab%3Dbeds']]) {
    const response = (await h.request(path, true))!;
    assert.equal(response.status, 302, path);
    assert.equal(response.headers.get('location'), 'https://field.test/offline?unavailable=' + encoded, path);
  }
  // The offline page itself is never redirected, whatever its query, or it would loop.
  for (const path of ['/offline', '/offline?unavailable=%2Fcropplan', '/offline?x=1']) {
    const response = (await h.request(path, true))!;
    assert.equal(response.status, 200, path);
    assert.match(await response.text(), /home.js/, path);
  }
  const reopened = (await h.request('/records', true))!;
  assert.equal(reopened.status, 200);
  assert.match(await reopened.text(), /home.js/);
});

test('offline, without a saved offline page the older Home fallback is kept', async () => {
  const h = harness();
  await h.lifecycle('install'); await h.lifecycle('activate');
  for (const rows of h.buckets.values()) for (const url of [...rows.keys()]) if (new URL(url).pathname === '/offline') rows.delete(url);
  h.offline();
  const response = (await h.request('/unvisited', true))!;
  assert.equal(response.status, 200);
  assert.match(await response.text(), /home.js/);
});

test('worker activation retires replaced Reading and Market cards while preserving other saved downloads', async () => {
  const h = harness();
  const course = await h.caches.open('imbewu-course-v1');
  const old = ['st', 've', 'ts'].flatMap(language => Array.from({ length: 21 }, (_, index) =>
    `/course-decks/reading-landscape/${language}/slide-${String(index + 1).padStart(2, '0')}.webp`));
  assert.equal(new Set(old).size, 63);
  const queryVariants = [
    `${old[0]}?revision=old`,
    `${old[62]}?revision=old`,
  ];
  const kept = [
    '/course-decks/reading-landscape/en/slide-01.jpg',
    '/course-decks/reading-landscape/zu/slide-01.jpg',
    '/course-audio/reading-landscape/en/slide-01.mp3',
    '/course-audio/reading-landscape/st/slide-01.mp3',
    // The final paired batch also replaces Market ST6; preserve an unrelated
    // Seeds still while explicitly checking ST6 retirement and its later replacement.
    '/course-decks/seeds-sovereignty/st/slide-06.webp',
    '/course-decks/market-community/ve/slide-01.webp',
  ];
  const marketReplaced = [
    '/course-decks/market-community/st/slide-06.webp',
    '/course-decks/market-community/st/slide-06.webp?revision=old',
    '/course-decks/market-community/st/slide-01.webp',
    '/course-decks/market-community/ts/slide-07.webp?revision=old',
  ];
  for (const path of [...old, ...queryVariants, ...marketReplaced, ...kept]) await course.put(path, new Response(path));

  await h.lifecycle('activate');

  for (const path of [...old, ...queryVariants, ...marketReplaced]) {
    assert.equal(await course.match(path), undefined, `${path} must be retired on activation`);
  }
  for (const path of kept) assert.ok(await course.match(path), `${path} must remain downloaded`);
  assert.ok(await course.match('/course-decks/reading-landscape/.regional-stills-20261003'),
    'activation records the migration so a later install does not sweep newly chosen slides');

  await course.put(old[1], new Response('replacement chosen after activation'));
  await course.put('/course-decks/market-community/st/slide-06.webp', new Response('current Market replacement'));
  await h.lifecycle('activate');
  assert.equal(await (await course.match(old[1]))!.text(), 'replacement chosen after activation',
    'the shipped worker’s later activation must respect the one-time marker');
  assert.equal(await (await course.match('/course-decks/market-community/st/slide-06.webp'))!.text(),
    'current Market replacement', 'the new migration must not evict a later selected Market card');
});

test('the offline page names only a same-origin page it was sent from', () => {
  const origin = 'https://field.test';
  assert.equal(unavailablePageFromSearch('?unavailable=%2Fcropplan', origin), '/cropplan');
  assert.equal(unavailablePageFromSearch('?unavailable=%2Fdesign%3Fsite%3Da', origin), '/design?site=a');
  for (const hostile of ['', '?x=1', '?unavailable=', '?unavailable=https%3A%2F%2Fevil.test%2F', '?unavailable=%2F%2Fevil.test',
    '?unavailable=%2F%5Cevil.test', '?unavailable=javascript%3Aalert(1)', '?unavailable=%2Foffline', '?unavailable=cropplan']) {
    assert.equal(unavailablePageFromSearch(hostile, origin), null, hostile);
  }
});

test('the saved offline page names the unsaved page, and offers to open it once signal returns', async () => {
  const offline = await actualOfflineUi('en', { online: false, search: '?unavailable=%2Fcropplan' });
  try {
    const notice = offline.renderer.root.findByProps({ 'aria-label': 'Page not saved on this device' });
    assert.equal(notice.props.lang, 'en');
    assert.match(offline.text(), /is not saved on this device/);
    assert.match(offline.text(), /Next time you have signal, open it once/);
    const link = notice.findByType('a');
    assert.equal(link.props.href, '/cropplan');
    assert.match(offline.text(), /Try again/);
    await offline.online(true);
    assert.match(offline.text(), /You are connected again/);
    assert.match(offline.text(), /Open /);
    assert.doesNotMatch(offline.text(), /is not saved on this device/);
  } finally { await offline.dispose(); }
  for (const search of ['', '?unavailable=https%3A%2F%2Fevil.test%2F', '?unavailable=%2Foffline']) {
    const h = await actualOfflineUi('en', { online: false, search });
    try {
      assert.equal(h.renderer.root.findAllByProps({ 'aria-label': 'Page not saved on this device' }).length, 0, search);
    } finally { await h.dispose(); }
  }
});
