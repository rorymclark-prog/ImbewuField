import test from 'node:test';
import assert from 'node:assert/strict';
import { compareFlightNames, flightLabel, photoViewKey, readPhotoView } from '../lib/studio-photo-history.ts';

test('flight buttons keep the calendar day and never manufacture a date from an invalid filename', () => {
  assert.equal(flightLabel('before_2019-07-07.png'), '7 Jul 2019');
  assert.equal(flightLabel('2020-02-29.jpg'), '29 Feb 2020');
  for (const name of ['north view.jpg', '2022-02-29.jpg', '02020-01-012.png']) assert.equal(flightLabel(name), name);
});

test('before, during and after flights appear in calendar order with undated views last', () => {
  const names = ['after_2022-01-03.png', 'before_2019-07-07.png', 'during_2020-06-07.png', 'a.png'];
  assert.deepEqual([...names].sort(compareFlightNames), [names[1], names[2], names[0], names[3]]);
});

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
