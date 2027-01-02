import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createVersionSaver, versionEditUrl } from '../lib/studio-version-edit.ts';
import { addVersion, readVersionIndex, replaceVersion, type VersionEntry } from '../lib/design-versions.ts';

const siteId = 'site:-29.00000,31.00000';
const frame = { centerLng:31, centerLat:-29, zoom:18, imgW:960, imgH:640, mPerPx:0.4 };
const plan = { siteId, frame, rev:1, step:'base' as const, updatedAt:'2026-01-01T00:00:00.000Z', items:[], zones:[], lines:[] };
const entry: VersionEntry = { id:'a'.repeat(64), siteId, placeId:'place', name:'2019 Base Map', createdAt:'2026-01-01T00:00:00.000Z',
  revision:'c'.repeat(64), rev:1, sourceRevision:'c'.repeat(64), author:'studio', items:0, zones:0, lines:0 };
const tick = () => new Promise(resolve => setImmediate(resolve));

test('edits made during a write go out together, one write at a time', async () => {
  const writes: { held: string; rev: number }[] = [];
  let release!: () => void;
  const saver = createVersionSaver(entry, plan, async (held, state) => {
    writes.push({ held: held.revision, rev: state.rev! });
    await new Promise<void>(resolve => { release = resolve; });
    return { ...held, revision: String(writes.length).repeat(64), rev: state.rev! };
  });
  const first = saver.save(plan)!;
  assert.equal(first.rev, 2);
  saver.save(first);
  saver.save({ ...first, rev: 3 });
  assert.equal(writes.length, 1);
  assert.equal(saver.pending(), true);
  release(); await tick();
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[1], { held: '1'.repeat(64), rev: 4 });
  release(); await tick();
  assert.equal(saver.pending(), false);
  assert.equal(saver.status().kind, 'saved');
  assert.equal(saver.entry().revision, '2'.repeat(64));
});

test('a failed write keeps the edit and can be tried again', async () => {
  let online = false;
  const saver = createVersionSaver(entry, plan, async held => {
    if (!online) throw Error('offline');
    return held;
  });
  saver.save(plan); await tick();
  assert.deepEqual(saver.status(), { kind:'failed', message:'offline' });
  assert.equal(saver.pending(), true);
  online = true;
  await saver.retry();
  assert.equal(saver.status().kind, 'saved');
  assert.equal(saver.pending(), false);
});

test('moving between steps writes nothing', () => {
  let writes = 0;
  const saver = createVersionSaver(entry, plan, async held => { writes++; return held; });
  saver.keep({ ...plan, step:'water' });
  assert.equal(writes, 0);
  assert.equal(saver.state().step, 'water');
});

test('saving replaces one version and leaves the others alone', () => {
  const other = { ...entry, id:'b'.repeat(64), name:'Future' };
  const saved = addVersion(addVersion([], entry, JSON.stringify(plan)).index.entries, other, JSON.stringify(plan));
  const next = { ...entry, revision:'d'.repeat(64), rev:2 };
  const result = replaceVersion(saved.index.entries, next, JSON.stringify({ ...plan, rev:2 }));
  assert.deepEqual(readVersionIndex(result.index, siteId, 'place'), [other, next]);
  assert.throws(() => replaceVersion([other], next, JSON.stringify({ ...plan, rev:2 })));
});

test('the editing link drops the viewer settings', () => {
  assert.equal(versionEditUrl('https://example.test/design?lat=1&lon=2&versionId=x&flight=y', 'z'), '/design?lat=1&lon=2&editVersion=z');
  assert.equal(versionEditUrl('https://example.test/design?lat=1&editVersion=z', null), '/design?lat=1');
});

test('the editor stores edits in one place, and a version never reaches the working drawing', () => {
  const page = readFileSync(new URL('../app/design/page.tsx', import.meta.url), 'utf8');
  assert.equal(page.match(/persistCanvasState\(/g)?.length, 3, 'its definition, persistEdit and the guarded frame migration');
  assert.match(page, /if \(!editVersion\) return persistCanvasState\(state\);/);
  assert.match(page, /if \(editVersion \|\| contentCountOf\(s\) === 0/);
  assert.match(page, /if \(editVersion\) versionSaver\.current\?\.keep\(next\);\s+else withSelfSaveFlag\(\(\) => saveCanvasNavigation\(next\)\);/);
  assert.match(page, /if \(editVersion\) \{\s+cloudSettled\.current = true;/);
});
