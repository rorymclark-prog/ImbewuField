import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { featureNames, renameFeatures } from '../functions/src/connector/feature-names.ts';

const ring = [[0.1, 0.1], [0.4, 0.1], [0.4, 0.4], [0.1, 0.4]];
const base = () => ({
  zones: [
    { id: 'yard', zone: 0, feature: 'patio', status: 'existing', name: 'Level platform', points: ring, sourceNote: '2019 flight' },
    { id: 'orchard', zone: 2, feature: 'orchard', status: 'existing', name: 'Mangoes', points: ring },
    { id: 'effort', zone: 3, points: ring },
  ],
  lines: [{ id: 'fence', kind: 'fence', status: 'existing', points: [[0, 0], [1, 1]] }],
});

test('a recorded yard can be given its proper name without touching its shape or evidence', () => {
  const state = base();
  const changes = renameFeatures(state, [{ section: 'zones', featureId: 'yard', label: 'Yard & parking' },
    { section: 'lines', featureId: 'fence', label: 'Front fence' }]);
  const expected: any = base();
  expected.zones[0].name = 'Yard & parking';
  expected.lines[0].name = 'Front fence';
  assert.deepEqual(state, expected);
  assert.deepEqual(changes.map(row => [row.before, row.after]), [['Level platform', 'Yard & parking'], [null, 'Front fence']]);
});

test('a rename cannot relabel planted ground, guess at a feature or save nothing', () => {
  const attempt = (...names: any[]) => () => renameFeatures(base(), names);
  const yard = { section: 'zones', featureId: 'yard', label: 'Yard' };
  assert.throws(attempt({ ...yard, featureId: 'orchard' }), /species/);
  assert.throws(attempt({ ...yard, featureId: 'effort' }), /species/);
  assert.throws(attempt({ ...yard, featureId: 'missing' }), /section and ID/);
  assert.throws(attempt({ ...yard, section: 'lines' }), /section and ID/);
  assert.throws(attempt(yard, { ...yard, label: 'Parking' }), /once/);
  assert.throws(attempt({ ...yard, label: 'Level platform' }), /unchanged/);
  for (const bad of [[], [{ ...yard, label: '  ' }], [{ ...yard, label: 'a\nb' }], [{ ...yard, section: 'items' }], [{ ...yard, points: ring }]])
    assert.equal(featureNames.safeParse(bad).success, false);
});

test('pale paving keeps a slim solid outline with a dark edge on an aerial photo', () => {
  const canvas = readFileSync(new URL('../components/design/DesignCanvas.tsx', import.meta.url), 'utf8');
  const start = canvas.indexOf('data-ground-casing');
  assert.ok(start > 0);
  const edge = canvas.slice(start, canvas.indexOf('/>', start));
  const line = canvas.slice(canvas.indexOf('<polygon', start), canvas.indexOf('/>', canvas.indexOf('<polygon', start)));
  assert.match(edge, /stroke=\{CONTOUR_CASING\}/);
  assert.doesNotMatch(edge, /strokeDasharray/, 'the yard is a recorded area, never a dashed query mark');
  const width = (text: string) => Number(text.match(/strokeWidth=\{chrome\((?:feat \? )?([\d.]+)/)![1]);
  assert.ok(width(edge) > width(line), 'the edge has to show on both sides of the line drawn over it');
  assert.ok(width(edge) <= 5, 'the outline stays slim');
});
