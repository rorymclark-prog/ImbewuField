const assert = require('node:assert/strict');
const test = require('node:test');
const { visitReport } = require('./lib/functions/src/connector/visit-report');

class Snapshot {
  constructor(id, value) { this.id = id; this.value = value; this.exists = value !== undefined; }
  data() { return this.value; }
}

class Ref {
  constructor(db, name) { this.db = db; this.name = name; }
  collection(name) { return new Query(this.db, `${this.name}/${name}`); }
  async get() { return new Snapshot(this.name.split('/').at(-1), this.db.docs.get(this.name)); }
}

class Query {
  constructor(db, name, filters = [], max = Infinity) { this.db = db; this.name = name; this.filters = filters; this.max = max; }
  doc(id) { return new Ref(this.db, `${this.name}/${id}`); }
  where(field, operator, value) {
    assert.equal(operator, '==');
    return new Query(this.db, this.name, [...this.filters, [field, value]], this.max);
  }
  limit(max) { return new Query(this.db, this.name, this.filters, max); }
  async get() {
    const prefix = `${this.name}/`;
    const docs = [...this.db.docs.entries()]
      .filter(([name]) => name.startsWith(prefix) && !name.slice(prefix.length).includes('/'))
      .map(([name, value]) => new Snapshot(name.slice(prefix.length), value))
      .filter(doc => this.filters.every(([field, value]) => doc.data()?.[field] === value))
      .slice(0, this.max);
    return { docs, size: docs.length };
  }
}

class Db {
  constructor(docs) { this.docs = new Map(Object.entries(docs)); }
  collection(name) { return new Query(this, name); }
  async runTransaction(read, options) {
    assert.equal(options.readOnly, true);
    return read({ get: ref => ref.get(), getAll: (...refs) => this.getAll(...refs) });
  }
  async getAll(...refs) { return Promise.all(refs.map(ref => ref.get())); }
}

function fixture({ staleTeam = false, manager = false } = {}) {
  const docs = {
    'org_permissions/mentor-1': { people: false },
    'org_permissions/ngo-1': { people: true },
    'profiles/mentor-1': { role: 'mentor', org_id: 'org-1', full_name: 'PRIVATE MENTOR NAME' },
    'profiles/ngo-1': { role: 'ngo', org_id: 'org-1' },
    'profiles/farmer-1': { role: 'farmer', org_id: 'org-1', full_name: 'PRIVATE FARMER NAME' },
    'profiles/farmer-2': { role: 'student', org_id: 'org-1' },
    'profiles/outside-farmer': { role: 'farmer', org_id: 'org-2' },
    'field_teams/org-1/mentors/mentor-1': {
      mentorId: 'mentor-1', location: 'Private garden place', farmerIds: staleTeam ? ['missing-farmer'] : ['farmer-1'],
      guidance: 'PRIVATE TEAM GUIDANCE', updatedAt: '2001-01-01',
    },
    'field_teams/org-1/mentors/mentor-2': {
      mentorId: 'mentor-2', location: 'Private other place', farmerIds: ['farmer-2'],
      guidance: 'PRIVATE OTHER TEAM GUIDANCE', updatedAt: '2001-01-01',
    },
    'field_team_visits/mentor-1_visit-a': {
      orgId: 'org-1', mentorId: 'mentor-1', farmerId: 'farmer-1', date: '2001-01-02',
      notes: 'PRIVATE_VISIT_NOTE', observations: 'PRIVATE_OBSERVATION', location: 'PRIVATE_LOCATION',
      latitude: -28.12345, longitude: 30.12345, photoCount: 1,
      focus: ['water', 'soil'], agreedAction: 'PRIVATE_ACTION', followUpDate: '2001-01-02',
    },
    'field_team_visits/mentor-1_visit-b': {
      orgId: 'org-1', mentorId: 'mentor-1', farmerId: 'farmer-1', date: '2001-01-03',
      notes: 'PRIVATE_SECOND_NOTE', focus: ['water'], actionCompletedOn: '2001-01-03',
      actionOutcome: 'PRIVATE_OUTCOME', agreedAction: 'PRIVATE_SECOND_ACTION',
    },
    'field_team_visits/mentor-1_visit-unassigned': {
      orgId: 'org-1', mentorId: 'mentor-1', farmerId: 'farmer-2', date: '2001-01-02',
      notes: 'PRIVATE_UNASSIGNED_NOTE', focus: ['harvest'],
    },
    'field_team_visits/mentor-2_visit-c': {
      orgId: 'org-1', mentorId: 'mentor-2', farmerId: 'farmer-2', date: '2001-01-02',
      notes: 'PRIVATE_OTHER_TEAM_NOTE', focus: ['learning'],
    },
    'field_team_visits/outside_visit': {
      orgId: 'org-2', mentorId: 'mentor-1', farmerId: 'outside-farmer', date: '2001-01-02',
      notes: 'PRIVATE_FOREIGN_NOTE', focus: ['records'],
    },
  };
  if (!staleTeam && manager) docs['profiles/mentor-2'] = { role: 'mentor', org_id: 'org-1' };
  const profile = manager ? { role: 'ngo', org_id: 'org-1' } : { role: 'mentor', org_id: 'org-1' };
  const uid = manager ? 'ngo-1' : 'mentor-1';
  const db = new Db(docs);
  const store = { db };
  const context = { grant: { uid, orgId: 'org-1' }, profile };
  return { store, context };
}

test('mentor report uses current assigned subset, inclusive dates and shared visit totals only', async () => {
  const { store, context } = fixture();
  const report = await visitReport(store, context, { from: '2001-01-02', through: '2001-01-02', format: 'summary' });
  assert.deepEqual(report.counts, {
    assignedParticipants: 1, participantsVisited: 1, participantsWithoutVisit: 0, visits: 1,
    openActions: 1, dueOrOverdueActions: 1, completedActions: 0,
  });
  assert.deepEqual(report.focus, [{ focus: 'Water access & repairs', visits: 1 }, { focus: 'Soil health & compost', visits: 1 }]);
  assert.match(report.scope, /mentor team/);
  assert.doesNotMatch(JSON.stringify(report), /PRIVATE_|farmer-1|mentor-1|outside-farmer|PRIVATE_LOCATION|28\.12345|30\.12345/);
});

test('NGO manager needs people permission and sees only linked-organisation aggregates', async () => {
  const { store, context } = fixture({ manager: true });
  const report = await visitReport(store, context, { format: 'summary' });
  assert.equal(report.counts.assignedParticipants, 2);
  assert.equal(report.counts.visits, 4);
  assert.equal(report.counts.participantsVisited, 2);
  assert.doesNotMatch(JSON.stringify(report), /PRIVATE_|farmer-1|mentor-1|org-2/);

  store.db.docs.set('org_permissions/ngo-1', { people: false });
  await assert.rejects(visitReport(store, context, { format: 'summary' }), /people permission/);
});

test('stale assignments, invalid ranges and unauthorised roles fail without a partial report', async () => {
  const stale = fixture({ staleTeam: true });
  await assert.rejects(visitReport(stale.store, stale.context, { format: 'summary' }), /former or unlinked member/);
  const normal = fixture();
  await assert.rejects(visitReport(normal.store, normal.context, { from: '2001-01-04', through: '2001-01-02', format: 'summary' }), /valid visit date range/);
  await assert.rejects(visitReport(normal.store, { ...normal.context, profile: { role: 'farmer', org_id: 'org-1' } }, { format: 'summary' }), /mentor assignment or organisation people permission/);
});

test('a visit history beyond the complete-report bound fails instead of returning a partial total', async () => {
  const { store, context } = fixture();
  for (let index = 0; index <= 2000; index++) {
    store.db.docs.set(`field_team_visits/mentor-1_overflow-${index}`, {
      orgId: 'org-1', mentorId: 'mentor-1', farmerId: 'farmer-1', date: '2001-01-02', notes: 'Recorded visit',
    });
  }
  await assert.rejects(visitReport(store, context, { format: 'summary' }), /history is incomplete/);
});

test('printable HTML contains the same aggregate counts and no private visit material', async () => {
  const { store, context } = fixture();
  const result = await visitReport(store, context, { format: 'html' });
  assert.equal(result.mimeType, 'text/html;charset=utf-8');
  assert.match(result.html, /^<!doctype html>/i);
  assert.match(result.html, /Current assigned participants/);
  assert.match(result.html, /Other support may be unrecorded/);
  assert.doesNotMatch(result.html, /PRIVATE_|farmer-1|mentor-1|28\.12345|30\.12345|<script/i);
});

test('a role change since the chat connected blocks the prior report', async () => {
  const {store,context}=fixture({manager:true});
  store.db.docs.set('profiles/ngo-1', {role:'farmer',org_id:'org-1'});
  await assert.rejects(visitReport(store,context,{format:'summary'}),/role changed/);
});
