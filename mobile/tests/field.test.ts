import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { readFarms, parseEntry, prefix, synchronise, type Entry } from '../field.ts';
import { openJournal } from '../store.ts';

const note: Entry = {
  id: '12345678-9abc-4def-89ab-012345678901',
  time: Date.now(),
  category: 'weather',
  note: 'Wind near the gate',
  farm: { id: 'east', name: 'East' },
  gps: { lat: -30, lon: 25 },
  jpeg: '/9j/AA==',
};
function journal(db: DatabaseSync, owner = 'a') {
  return openJournal(
    {
      run: (sql, ...args) => {
        db.prepare(sql).run(...args);
      },
      rows: <T>(sql: string, ...args: (string | number)[]) => db.prepare(sql).all(...args) as T[],
    },
    owner,
  );
}
test('An offline photo and GPS note survive restart without leaking to another account or the local profile', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'field-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'journal.db');
  const first = new DatabaseSync(path);
  const a = journal(first);
  a.save(note);
  a.replaceFarms([note.farm!]);
  first.close();
  const next = new DatabaseSync(path);
  for (const other of ['b', 'local']) {
    assert.equal(journal(next, other).total(), 0);
    assert.deepEqual(journal(next, other).farms(), []);
  }
  assert.deepEqual(journal(next).pending(), [note]);
  assert.deepEqual(journal(next).farms(), [note.farm]);
  next.close();
});

test('Retry after lost acknowledgement adds one copy on the second device, never losing a conflicting local entry', async () => {
  const db = new DatabaseSync(':memory:');
  const local = journal(db);
  local.save(note);
  const remote = new Map<string, Entry>();
  let drop = true;
  const port = {
    ...local,
    async push(e: Entry) {
      remote.set(prefix + e.id, e);
      if (drop) throw Error('lost acknowledgement');
    },
    farms: async () => [],
    async *pull() {
      if (!drop) for (const [key, data] of remote) yield { key, data };
    },
  };
  await assert.rejects(synchronise(port, () => true));
  assert.equal(local.total(true), 1);
  drop = false;
  await synchronise(port, () => true);
  assert.equal(local.total(true), 0);
  assert.equal(remote.size, 1);
  const second = journal(db, 'second-device');
  await synchronise({ ...port, ...second, farms: port.farms }, () => true);
  assert.deepEqual(second.read(), [{ ...note, sent: true }]);
  assert.throws(() => second.receive({ ...note, note: 'changed' }));
  assert.deepEqual(second.read(), [{ ...note, sent: true }]);
  db.close();
});

test('Signing out while a write is in flight leaves it pending for the original account', async () => {
  const db = new DatabaseSync(':memory:');
  const local = journal(db);
  local.save(note);
  let current = true;
  await synchronise(
    {
      ...local,
      async push() {
        current = false;
      },
      async farms() {
        assert.fail();
      },
      async *pull() {
        assert.fail();
      },
    },
    () => current,
  );
  assert.equal(local.total(true), 1);
  db.close();
});

test('A malformed cloud row cannot replace a local note or hide later valid rows', async () => {
  const db = new DatabaseSync(':memory:');
  const local = journal(db);
  await assert.rejects(
    synchronise(
      {
        ...local,
        async push() {
          assert.fail();
        },
        async farms() {
          return [];
        },
        async *pull() {
          yield { key: 'wrong', data: { ...note, note: 'bad' } };
          yield { key: prefix + note.id, data: note };
        },
      },
      () => true,
    ),
  );
  assert.equal(local.read()[0].note, note.note);
  db.close();
});

test('An older farm cannot return after deletion, but a deliberate re-add can', () => {
  const p = { id: 'a', name: 'Old', lat: -29, lon: 30, savedAt: '2026-01-01' };
  const deleted = { a: Date.parse('2026-01-02') };
  assert.deepEqual(readFarms({ places: [p], deleted }), []);
  assert.deepEqual(readFarms({ places: [{ ...p, updatedAt: deleted.a + 1, name: 'New' }, p], deleted }), [
    { id: 'a', name: 'New' },
  ]);
});
test('Reject unsafe or unusable observations before local save and after download', () => {
  for (const fields of [
    { gps: { lat: 91, lon: 0 } },
    { farm: {} },
    { note: ' ', jpeg: null },
    { id: '../places' },
    { category: 'toString' },
    { jpeg: 'a'.repeat(500000) },
  ]) {
    assert.throws(() => parseEntry({ ...note, ...fields }));
  }
});
