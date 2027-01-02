'use client';

// Loaded only after the owner allows screen control on this device.
import { doc, onSnapshot, runTransaction, setDoc, type Firestore } from 'firebase/firestore';
import { LIVE_LINK_DOC, LIVE_PICTURE_DOC, type LiveCommand, type LiveLink } from './live-assistant';
import { wait, type LiveAnswer } from './live-assistant-client';

const LAST_TAB = 'imbewu_live_tab';
// A closed request normally leaves `waiting` within seconds. This only drops one whose server
// died, and is long enough that a device clock running minutes out still works.
const ABANDONED_MS = 10 * 60_000;

export function listenForCommands(db: Firestore, uid: string, act: (command: LiveCommand, by: string) => Promise<LiveAnswer>): () => void {
  const tab = crypto.randomUUID();
  const link = doc(db, 'user_map_data', uid, 'data', LIVE_LINK_DOC);
  const picture = doc(db, 'user_map_data', uid, 'data', LIVE_PICTURE_DOC);
  let stopped = false;
  let seen = '';
  // With several tabs open, the one the owner used last answers first.
  const used = () => {
    if (document.visibilityState !== 'visible') return;
    try { window.localStorage.setItem(LAST_TAB, tab); } catch { /* Every tab then waits the same time. */ }
  };
  used();
  window.addEventListener('focus', used);
  document.addEventListener('visibilitychange', used);

  async function answer(row: LiveLink) {
    let last: string | null = null;
    try { last = window.localStorage.getItem(LAST_TAB); } catch { /* Treated as another tab. */ }
    if (last !== tab) await wait(1_500);
    if (stopped) return;
    // The transaction reads the server, so a cached or already answered request is never acted on.
    const mine = await runTransaction(db, async tx => {
      const now = (await tx.get(link)).data() as LiveLink | undefined;
      if (stopped || now?.id !== row.id || now.status !== 'waiting') return false;
      tx.set(link, { ...now, status: 'claimed', tab });
      return true;
    });
    if (!mine) return;
    const { jpeg, ...reply } = await act(JSON.parse(row.command) as LiveCommand, row.by);
    if (jpeg) await setDoc(picture, { id: row.id, jpeg });
    await runTransaction(db, async tx => {
      const now = (await tx.get(link)).data() as LiveLink | undefined;
      if (now?.id !== row.id || now.status !== 'claimed' || now.tab !== tab) return;
      tx.set(link, { ...now, status: 'done', reply: JSON.stringify({ ...reply, picture: !!jpeg }) });
    });
  }

  const off = onSnapshot(link, snapshot => {
    const row = snapshot.data() as LiveLink | undefined;
    if (!row || row.status !== 'waiting' || row.id === seen || Math.abs(Date.now() - row.sentAt) > ABANDONED_MS) return;
    seen = row.id;
    // The connector reports a request that nobody finishes, so a lost connection needs no retry here.
    answer(row).catch(error => console.warn('[live assistant]', error));
  }, error => console.warn('[live assistant]', error));
  return () => {
    stopped = true;
    off();
    window.removeEventListener('focus', used);
    document.removeEventListener('visibilitychange', used);
  };
}
