import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  Timestamp,
  type Firestore,
} from 'firebase/firestore/lite';
import { prefix, readFarms, sameEntry, synchronise, type Entry } from './field.ts';
import type { Journal } from './store.ts';

export async function syncWithCloud(
  database: Firestore,
  uid: string,
  journal: Journal,
  current: () => boolean,
) {
  const data = collection(database, 'user_map_data', uid, 'data');
  if (!current()) return;
  await synchronise(
    {
      ...journal,
      async push(entry) {
        const ref = doc(data, prefix + entry.id);
        await runTransaction(database, async (tx) => {
          if (!current()) throw Error('Account changed');
          const prev = await tx.get(ref);
          if (!current()) throw Error('Account changed');
          if (prev.exists()) {
            if (!sameEntry(prev.data() as Entry, entry)) throw Error('Field record already exists');
          } else tx.set(ref, { ...entry, mobileNoteCreatedV1: serverTimestamp() });
        });
      },
      async farms() {
        const snap = await getDoc(doc(data, 'places'));
        return readFarms(snap.data());
      },
      async *pull() {
        // Page by server commit time, never by the phone's clock. Otherwise a
        // phone reconnecting after days offline could miss a whole day's work.
        let cursor = journal.cursor();
        let canAdvance = true;
        while (current()) {
          const after = cursor
            ? [startAfter(new Timestamp(cursor.seconds, cursor.nanoseconds), cursor.id)]
            : [];
          const page = await getDocs(
            query(data, orderBy('mobileNoteCreatedV1'), orderBy(documentId()), ...after, limit(8)),
          );
          if (!current()) return;
          for (const item of page.docs) {
            const value = item.data();
            const stamp = value.mobileNoteCreatedV1;
            if (!(stamp instanceof Timestamp)) throw Error('Missing server time');
            cursor = { seconds: stamp.seconds, nanoseconds: stamp.nanoseconds, id: item.id };
            let accepted = false;
            yield {
              key: item.id,
              data: value,
              ack: () => {
                accepted = true;
              },
            };
            if (!current()) return;
            if (!accepted) canAdvance = false;
            if (canAdvance) journal.advance(cursor);
          }
          if (page.size < 8) return;
        }
      },
    },
    current,
  );
}
