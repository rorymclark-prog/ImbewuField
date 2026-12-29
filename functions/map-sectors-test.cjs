const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sectorDiagram } = require('./lib/functions/src/connector/map-sectors.js');

const analysis = { sun: { usable: false }, wind: { regionalSectors: [], localObservation: null } };
function chart(monthlyMm) {
  return sectorDiagram(analysis, { monthlyMm, source: 'Example', basis: 'Test' }).panel;
}

test('every month retains its reading when decimal rainfall is too wide for a vertical bar', () => {
  const values = [123.4, 101.2, 0, 0.01, 2, 53, 12, 99999.9, 3.5, 1e-8, 1e15, 54];
  const panel = chart(values);
  const rows = [...panel.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]+)<\/text>/g)];
  const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
  const readings = '123.4 101.2 0 0.0100 2 53 12 99,999.9 3.5 1.00e-8 1.00e+15 54'.split(' ');
  for (const [i, month] of months.entries()) {
    const [, x, y] = rows.find(row => row[3] === month);
    const next = rows.filter(row => row[2] === y && +row[1] > +x).sort((a, b) => a[1] - b[1])[0];
    assert.equal(next?.[3], readings[i], month);
  }
  assert.match(panel, />Source · Example</);
  assert.match(panel, />Basis · Test</);
});

test('dry months show zero and an incomplete series does not imply a dry year', () => {
  assert.equal(chart(Array(12).fill(0)).match(/>0<\/text>/g)?.length, 12);
  assert.equal(chart(Array(11).fill(0)), '');
});
