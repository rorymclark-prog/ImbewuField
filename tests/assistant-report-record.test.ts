import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesReportPin,reportShareDocument } from '../lib/assistant-report-record.ts';

test('a saved report belongs to exactly one unchanged place at its own pin', () => {
  const place = {id:'place_1',lat:-29,lon:30};
  const site = 'site:-29.00000,30.00000';
  assert.ok(matchesReportPin([place], place.id, site));
  assert.ok(!matchesReportPin([{ ...place, lon:31 }], place.id, site));
  assert.ok(!matchesReportPin([{ ...place, id:'recreated' }], place.id, site));
  assert.ok(!matchesReportPin([place,{ ...place,id:'other' }], place.id, site));
  assert.ok(!matchesReportPin([place,{ ...place,lon:31 }], place.id, site));
  assert.ok(!matchesReportPin([], place.id, site));
  assert.ok(!matchesReportPin([{ ...place,lat:120 }], place.id, 'site:120.00000,30.00000'));
  assert.ok(!matchesReportPin([place], place.id, 'site:-29,30'));
  assert.ok(!matchesReportPin(null, place.id, site));
});

test('a place ID cannot address a different private collection or a map document', () => {
  assert.equal(reportShareDocument('a-b_3'), 'assistant-report-a-b_3');
  assert.notEqual(reportShareDocument('design_canvas'), 'design_canvas');
  for(const key of ['', '../data/other', 'a/b', null, false, 'x'.repeat(161)]) {
    assert.equal(reportShareDocument(key),null);
  }
});
