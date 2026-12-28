const assert = require('node:assert/strict');
const { test } = require('node:test');
const { projectAssessmentSummary } = require('./lib/functions/src/connector/assessment-summary.js');

const participantIds = Array.from({ length: 6 }, (_, index) => `PRIVATE_PARTICIPANT_${index}`);
function assessment(id, stage) {
  return {
    id, stage, participantIds, orgId: 'synthetic-assessment-org', title: 'Training review', project: 'Field programme',
    version: 1, state: 'closed', published: true, due: '2026-03-01',
    action: 'PRIVATE_FOLLOW_UP', actionOwner: 'PRIVATE_MANAGER',
  };
}

function response(a, participantId, growing_m2, water_reliable) {
  return {
    assessmentId: a.id, participantId, orgId: a.orgId, version: 1, consent: true, submittedAt: '2026-03-01',
    answers: { growing_m2, water_reliable, staff_help: '5', support_change: 'PRIVATE_FEEDBACK' },
  };
}

const before = assessment('baseline', 'baseline');
const after = assessment('done', 'closeout');
const initial = participantIds.map(id => response(before, id, '10', 'yes'));
const final = participantIds.map((id, index) => response(after, id, '20', index ? 'yes' : 'no'));

test('funders see consented aggregate measures, with small complementary cells and private ratings suppressed', () => {
  const withdrawn = { ...final[1], consent: false };
  const outside = { ...final[2], orgId: 'outside' };
  const obsolete = { ...final[3], version: 2 };
  const unassigned = { ...final[4], participantId: 'PRIVATE_OTHER' };
  const latest = { ...final[5], submittedAt: '2026-03-02' };
  const result = projectAssessmentSummary(after, [...final, withdrawn, outside, obsolete, unassigned, latest], true);
  assert.equal(result.assigned, 6);
  assert.equal(result.completed, 6);
  assert.equal(result.metrics.find(metric => metric.id === 'growing_m2').mean, 20);
  assert.equal(result.metrics.find(metric => metric.id === 'water_reliable').suppressed, true);
  assert.ok(!result.metrics.some(metric => metric.id === 'staff_help'));
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_|participantIds|nextSteps|actionOwner/);
});

test('comparison uses matched participants and withholds a small excluded complement from funders', () => {
  const query = rows => projectAssessmentSummary(after, rows, true, { assessment: before, rows: initial })
    .comparison.metrics.find(metric => metric.id === 'growing_m2');
  assert.deepEqual({ n: query(final).n, change: query(final).change }, { n: 6, change: 10 });
  const reduced = query(final.slice(1));
  assert.equal(reduced.suppressed, true);
  assert.equal(reduced.n, null);
  assert.equal(reduced.change, null);
});

test('authorised staff see private numerical summaries without written feedback', () => {
  const result = projectAssessmentSummary(after, final.slice(1, 2), false);
  assert.equal(result.metrics.find(metric => metric.id === 'growing_m2').mean, 20);
  assert.ok(result.metrics.some(metric => metric.id === 'staff_help'));
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_|participantIds|actionOwner/);
});
