const assert = require('node:assert/strict');

(async () => {
  const { funderBrief } = await import('./src/connector/funder-export.ts');
  const result = {
    status: 'draft',
    coverage: 'Published NGO production-area observations. No audited impact or financial claims.',
    programmes: [
      {
        organizationId: 'private-org-identifier',
        summary: {
          sites: 2,
          vegetableM2: 125.5,
          stapleM2: 840,
          combinedM2: 965.5,
          hectares: 0.09655,
          firstObserved: '2026-03-01',
          lastObserved: '2026-11-12',
          notes: 'PRIVATE NOTES MUST NOT EXPORT',
          names: ['Private Garden'],
          emails: ['grower@example.test'],
        },
      },
    ],
  };

  const html = funderBrief(result);
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<meta name="viewport"/);
  assert.match(html, /Unpublished draft/);
  assert.match(html, /Published programme aggregate 1/);
  for (const value of ['125.5', '840', '965.5', '0.09655', '2026-03-01', '2026-11-12']) {
    assert.ok(html.includes(value), `preserves source aggregate ${value}`);
  }
  for (const value of ['private-org-identifier', 'PRIVATE NOTES MUST NOT EXPORT', 'Private Garden', 'grower@example.test']) {
    assert.ok(!html.includes(value), `omits private field ${value}`);
  }
  assert.ok(!/<script\b/i.test(html), 'contains no scripts');
  assert.ok(!/\b(?:src|href)\s*=\s*["']https?:/i.test(html), 'contains no external references');

  const escaped = funderBrief({ programmes: [{ summary: { sites: 1, vegetableM2: 4, stapleM2: 0, combinedM2: 4, hectares: 0.0004, firstObserved: '2026-01-03', lastObserved: '2026-01-03' }, organizationId: '<img src=x onerror=alert(1)>' }], coverage: '<script>alert(1)</script>' });
  assert.ok(!escaped.includes('<img src=x'), 'does not render untrusted programme identifiers');
  assert.ok(!escaped.includes('alert(1)'), 'does not render untrusted coverage text');

  const missing = funderBrief({ status: 'draft', programmes: [{ summary: { sites: 1, vegetableM2: null, stapleM2: Number.NaN, combinedM2: undefined, hectares: -1, firstObserved: 'bad-date', lastObserved: null } }] });
  assert.ok((missing.match(/Not recorded/g) || []).length >= 5, 'marks missing and invalid values as not recorded');
  const zeroSites = funderBrief({ programmes: [{ summary: { sites: 0, vegetableM2: 0, stapleM2: 0, combinedM2: 0, hectares: 0, firstObserved: null, lastObserved: null } }] });
  assert.match(zeroSites, /Published sites counted<\/dt><dd>0/);
  assert.ok((zeroSites.match(/Not available/g) || []).length >= 4, 'does not turn an empty portfolio into measured zero area');
  const noProgrammes = funderBrief({ programmes: [] });
  assert.match(noProgrammes, /No published production-area observations are available/);
  assert.throws(() => funderBrief({}), /programmes array/);
  assert.throws(() => funderBrief({ programmes: [{ organizationId: 'bad' }] }), /summary/);

  console.log('funder export formatter: passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
