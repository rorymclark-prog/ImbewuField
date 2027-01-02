import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import {
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  setDoc,
  Timestamp,
} from 'firebase/firestore/lite';
import { prefix, type Entry } from '../field.ts';
import { syncWithCloud } from '../remote.ts';
import { openJournal, type SQL } from '../store.ts';

const projectId = 'demo-imbewufield-native';
const emulator = /^(127\.0\.0\.1|localhost):(\d+)$/.exec(process.env.FIRESTORE_EMULATOR_HOST ?? '');
if (!emulator || Number(emulator[2]) < 1 || Number(emulator[2]) > 65535) {
  throw new Error('Run this test with FIRESTORE_EMULATOR_HOST pointing to a local Firestore emulator.');
}
const host = emulator[1];
const port = Number(emulator[2]);

function emulatorClient(uid: string) {
  const app = initializeApp({ projectId, apiKey: 'demo-api-key' }, randomUUID());
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, port, { mockUserToken: { sub: uid } });
  return { app, db };
}

function sqliteJournal(database: DatabaseSync, owner: string) {
  const sql: SQL = {
    run(statement, ...values) {
      database.prepare(statement).run(...values);
    },
    rows<T>(statement: string, ...values: (string | number)[]) {
      return database.prepare(statement).all(...values) as T[];
    },
  };
  return openJournal(sql, owner);
}

test(
  'A committed field note can be retried and pulled on a second phone while owner rules isolate other accounts',
  {
    timeout: 45_000,
  },
  async (t) => {
    const owner = `grower-${randomUUID()}`;
    const otherOwner = `grower-${randomUUID()}`;
    const firstPhone = emulatorClient(owner);
    const secondPhone = emulatorClient(owner);
    const otherAccount = emulatorClient(otherOwner);
    const firstStorage = new DatabaseSync(':memory:');
    const secondStorage = new DatabaseSync(':memory:');
    t.after(async () => {
      firstStorage.close();
      secondStorage.close();
      await Promise.all([firstPhone, secondPhone, otherAccount].map((client) => deleteApp(client.app)));
    });

    const firstJournal = sqliteJournal(firstStorage, owner);
    const secondJournal = sqliteJournal(secondStorage, owner);
    const otherJournal = sqliteJournal(firstStorage, otherOwner);
    const ownerData = collection(firstPhone.db, 'user_map_data', owner, 'data');
    const farm = { id: 'west', name: 'West garden' };
    const entry: Entry = {
      id: randomUUID(),
      time: Date.now(),
      category: 'weather',
      note: 'Wind at the gate',
      farm,
      gps: { lat: -30, lon: 25 },
      jpeg: '/9j/AA==',
    };

    await setDoc(doc(ownerData, 'places'), {
      places: [{ ...farm, lat: -30, lon: 25, updatedAt: entry.time }],
    });
    firstJournal.save(entry);

    // Simulate the app closing after the remote commit and before SQLite records the receipt.
    let current = true;
    await syncWithCloud(
      firstPhone.db,
      owner,
      {
        ...firstJournal,
        delivered() {
          current = false;
        },
      },
      () => current,
    );
    assert.deepEqual(firstJournal.pending(), [entry]);
    // The download cursor is assigned by the server so a phone with an old clock can catch up.
    const committed = (await getDoc(doc(ownerData, prefix + entry.id))).data()!;
    assert.ok(committed.mobileNoteCreatedV1 instanceof Timestamp);
    assert.deepEqual(committed, { ...entry, mobileNoteCreatedV1: committed.mobileNoteCreatedV1 });

    await syncWithCloud(firstPhone.db, owner, firstJournal, () => true);
    assert.deepEqual(firstJournal.pending(), []);
    assert.deepEqual((await getDoc(doc(ownerData, prefix + entry.id))).data(), committed);
    assert.deepEqual(firstJournal.read(), [{ ...entry, sent: true }]);
    assert.deepEqual(firstJournal.farms(), [farm]);
    assert.equal((await getDocs(ownerData)).size, 2);

    const entries = Array.from({ length: 8 }, (_, index): Entry => ({
      ...entry,
      id: randomUUID(),
      jpeg: null,
      time: entry.time + index + 1,
    }));
    for (const note of entries) firstJournal.save(note);
    await syncWithCloud(firstPhone.db, owner, firstJournal, () => true);
    await syncWithCloud(secondPhone.db, owner, secondJournal, () => true);
    assert.deepEqual(
      secondJournal.read(),
      [...entries]
        .reverse()
        .concat(entry)
        .map((note) => ({ ...note, sent: true })),
    );
    assert.deepEqual(secondJournal.farms(), [farm]);

    const late = { ...entry, id: randomUUID(), time: entry.time - 10000 };
    firstJournal.save(late);
    await syncWithCloud(firstPhone.db, owner, firstJournal, () => true);
    await syncWithCloud(secondPhone.db, owner, secondJournal, () => true);
    assert.equal(secondJournal.total(), 10);
    assert.equal(secondJournal.read().at(-1)?.id, late.id);

    await syncWithCloud(otherAccount.db, otherOwner, otherJournal, () => true);
    assert.equal(otherJournal.total(), 0);
    assert.deepEqual(otherJournal.farms(), []);
    const forbidden = doc(otherAccount.db, 'user_map_data', owner, 'data', prefix + entry.id);
    await assert.rejects(getDoc(forbidden), { code: 'permission-denied' });
    await assert.rejects(setDoc(forbidden, { ...entry, note: 'An unauthorized edit' }), {
      code: 'permission-denied',
    });
    await assert.rejects(
      syncWithCloud(otherAccount.db, owner, otherJournal, () => true),
      { code: 'permission-denied' },
    );
    assert.equal(otherJournal.total(), 0);
    assert.deepEqual((await getDoc(doc(ownerData, prefix + entry.id))).data(), committed);
  },
);
