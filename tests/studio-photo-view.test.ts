import test from 'node:test';
import assert from 'node:assert/strict';
import { photoViewKey, readPhotoView } from '../lib/studio-photo-history.ts';

test('a folded photo panel and a hidden layer are independent across a remount', () => {
  for (const open of [false, true]) for (const visible of [false, true]) {
    const view = { id: 'a'.repeat(64), opacity: 42, visible, open, top: false };
    const stored = JSON.stringify({ ...view, url: 'blob:stale', token: 'ignored' });
    assert.deepEqual(readPhotoView(stored, ''), view);
  }
});

test('another garden, signed-in user or flight link cannot inherit this photo setting', () => {
  const keys = [['a','b',''], ['b','b',''], ['a','c',''], ['a','b','flight'], ['a:b','c',''], ['a','b:c','']];
  assert.equal(new Set(keys.map(([uid, site, requested]) => photoViewKey(uid, site, requested))).size, keys.length);
});

test('corrupt tab settings fall back to the requested flight with visible controls', () => {
  const flight = 'f'.repeat(64);
  const initial = { id: flight, opacity: 100, visible: true, open: true, top: true };
  for (const raw of [null, '{', '[]', 'null', ...[{id:123}, {opacity:-1}, {opacity:101}, {visible:'no'},
    {top:0}, {open:null}].map(patch => JSON.stringify({...initial, ...patch}))]) {
    assert.deepEqual(readPhotoView(raw, flight), initial);
  }
  assert.equal(readPhotoView(null, '').open, false);
});
