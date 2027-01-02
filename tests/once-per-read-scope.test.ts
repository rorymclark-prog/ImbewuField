import assert from 'node:assert/strict';
import test from 'node:test';
import { oncePerReadScope, withSlidesWebpCheckedScope } from './slides-webp-history-checks.ts';

test('outside a read scope a shared check runs every time', () => {
  let runs = 0;
  oncePerReadScope('outside', () => { runs++; });
  oncePerReadScope('outside', () => { runs++; });
  assert.equal(runs, 2);
});

test('a relied-on check runs on first use and again as the outermost scope closes', () => {
  let relied = 0, single = 0;
  withSlidesWebpCheckedScope(() => {
    withSlidesWebpCheckedScope(() => {
      for (let i = 0; i < 3; i++) oncePerReadScope('relied', () => { relied++; });
      oncePerReadScope('single', () => { single++; });
    });
    assert.equal(relied, 1);
  });
  assert.equal(relied, 2);
  assert.equal(single, 1);
});

test('a change after the first look fails the read, for a check and for a reading', () => {
  let changed = false;
  assert.throws(() => withSlidesWebpCheckedScope(() => {
    const check = () => { assert.equal(changed, false, 'protected bytes'); };
    oncePerReadScope('check', check);
    oncePerReadScope('check', check);
    changed = true;
  }), /protected bytes/);
  let size = 1;
  assert.throws(() => withSlidesWebpCheckedScope(() => {
    oncePerReadScope('reading', () => ({ size }));
    oncePerReadScope('reading', () => ({ size }));
    size = 2;
  }), /reading: changed while it was being read/);
});

test('a failure is never remembered and nothing survives the scope', () => {
  let runs = 0;
  const failing = () => { runs++; throw new Error('no'); };
  withSlidesWebpCheckedScope(() => {
    assert.throws(() => oncePerReadScope('failing', failing));
    assert.throws(() => oncePerReadScope('failing', failing));
  });
  assert.equal(runs, 2);
  let passes = 0;
  for (let i = 0; i < 2; i++) withSlidesWebpCheckedScope(() => oncePerReadScope('passing', () => { passes++; }));
  assert.equal(passes, 2);
});
