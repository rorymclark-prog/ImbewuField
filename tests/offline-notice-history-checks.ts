import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// D8 offline notice (grower course field-readiness review, 18 December 2026): offline, a page never
// opened on this phone now goes to the saved offline page, which names it, instead of opening Home
// under the requested address. The wave 25 layer pins app/sw.js/route.ts byte-exact; this layer keeps
// the exact wave 25 bytes as a fixture (wave 25 and every older owner see their predecessor through
// it), pins the live file byte-exact itself and holds the named markers that distinguish the two.
const root = fileURLToPath(new URL('../', import.meta.url));
const sha = (v: string | Uint8Array) => createHash('sha256').update(v).digest('hex');
const read = (file: string) => readFileSync(resolve(root, file));
type Row = { beforePath: string; beforeSha256: string; afterSha256: string; afterBytes: number; gone: string[]; arrived: string[] };
const files: Record<string, Row> = {
  'app/sw.js/route.ts': {
    beforePath: 'tests/fixtures/sw-route-before-offline-notice.ts.txt',
    beforeSha256: '7e817605f2143a2769109e584797ac8bc63ebb2a2600cb7d09254e7859f705e5',
    afterSha256: '19eccfa64328a90e5c12b3a3c282392029491e6db7f91fcee223cc319728a6ce',
    afterBytes: 137704,
    // Nothing is removed: the Home fallback stays for a phone without a saved offline page.
    gone: [],
    // Absent from the wave 25 file, present in this one.
    arrived: [
      'function offlineNotice(url) {',
      '.then(function (hit) { return hit || offlineNotice(url); })',
      "'/offline?unavailable=' + encodeURIComponent(url.pathname + url.search)",
    ],
  },
};
const beforeFiles = new Map<string, Buffer>();
for (const [file, row] of Object.entries(files)) {
  const before = read(row.beforePath);
  assert.equal(sha(before), row.beforeSha256, file + ': exact preserved offline-notice predecessor');
  beforeFiles.set(file, before);
}

// In-app example visits now request a public document for offline use. Pin the
// whole new worker, then undo only this insertion for the previous lesson guards.
// The original notice digest still catches any unrelated change to the worker.
const exampleWorkerSha = '3486ea68f76c1bb326d1ba3f5fcbb2510151f41245d72b855deab53192648ec0';
const exampleHandler = `  if (event.data?.type === 'SAVE_EXAMPLE_PAGE') {
    // Only the public example, never a URL supplied by the caller. Reuse an
    // existing document and check its startup assets before publishing it.
    event.waitUntil((async function () {
      const cache = await caches.open(RUNTIME_CACHE);
      await cachePage(cache, '/example', await cache.match('/example'), false);
    })().catch(function () {}));
    return;
  }
`;
function beforeExample(file: string, value: Buffer): Buffer {
  if (file !== 'app/sw.js/route.ts') return value;
  assert.equal(sha(value), exampleWorkerSha, file + ': complete worker with example saving');
  const source = value.toString();
  assert.equal(source.split(exampleHandler).length, 2, file + ': exactly one public example handler');
  return Buffer.from(source.replace(exampleHandler, ''));
}

let lastSuccessfulSignature = '';
export function ensureOfflineNoticeCurrent(): void {
  const signature = Object.entries(files).flatMap(([file, row]) => [file, row.beforePath]).map(file => {
    const s = statSync(resolve(root, file), { bigint: true, throwIfNoEntry: false });
    return s ? [file, s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].join(':') : file + ':absent';
  }).join('|');
  if (signature === lastSuccessfulSignature) return;
  for (const [file, row] of Object.entries(files)) {
    const before = read(row.beforePath);
    assert.equal(sha(before), row.beforeSha256, file + ': offline-notice predecessor fixture may not change');
    const live = beforeExample(file, read(file));
    assert.equal(live.length, row.afterBytes, file + ': complete live offline-notice successor size');
    assert.equal(sha(live), row.afterSha256, file + ': complete live offline-notice successor, including every unlisted byte');
    const a = before.toString(), b = live.toString();
    for (const marker of row.gone) {
      assert.ok(a.includes(marker), file + ': offline notice removed something the predecessor had: ' + marker);
      assert.ok(!b.includes(marker), file + ': offline-notice successor still carries: ' + marker);
    }
    for (const marker of row.arrived) {
      assert.ok(!a.includes(marker), file + ': offline-notice marker is new, not inherited: ' + marker);
      assert.ok(b.includes(marker), file + ': offline-notice successor carries: ' + marker);
    }
  }
  lastSuccessfulSignature = signature;
}

export function offlineNoticeOwnsSource(file: string): boolean {
  return Object.hasOwn(files, file);
}

/** Both verified worker versions map to their wave 25 predecessor. Other bytes pass through. */
export function offlineNoticeSourceBefore<T extends string | Uint8Array>(file: string, supplied: T): T {
  const row = files[file];
  if (!row) return supplied;
  ensureOfflineNoticeCurrent();
  const digest = sha(supplied);
  if (digest !== row.afterSha256 && !(file === 'app/sw.js/route.ts' && digest === exampleWorkerSha)) return supplied;
  const before = beforeFiles.get(file)!;
  return (typeof supplied === 'string' ? before.toString() : Buffer.from(before)) as T;
}
