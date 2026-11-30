import { collection, getDocsFromServer, query, where } from 'firebase/firestore';
import { activeAccountUid } from '../account-local-storage';
import { getFirebase } from '../firebase/init';
import { isJournalDate } from '../field-journal';
import { projectPhaseHandoverCosts, type PhaseCostSource } from '../international/projects/phase-handover-costs';
import { getSandboxExpenses, getSandboxProfile, isSampleMode } from '../sample-mode';

const held = { status: 'held' } as const;

/** Read only the mounted owner's records. Costs held locally or in a pending
 * write cannot become evidence through a cached snapshot. */
export async function readPhaseHandoverCosts(
  first: string, last: string, sample: boolean, isCurrent: () => boolean,
): Promise<PhaseCostSource> {
  try {
    if (!isJournalDate(first) || !isJournalDate(last) || first > last
      || !isCurrent() || isSampleMode() !== sample) return held;
    if (sample) {
      const owner = getSandboxProfile().id;
      const rows = getSandboxExpenses().map(data => ({ id: data.id, data: { ...data }, pending: false }));
      return isCurrent() && isSampleMode() ? projectPhaseHandoverCosts(rows, owner, first, last) : held;
    }

    const firebase = getFirebase();
    const owner = firebase?.auth.currentUser?.uid;
    if (!firebase || !owner || activeAccountUid() !== owner) return held;
    const snapshot = await getDocsFromServer(query(
      collection(firebase.db, 'expense_logs'), where('profile_id', '==', owner),
    ));
    if (!isCurrent() || isSampleMode() || activeAccountUid() !== owner
      || firebase.auth.currentUser?.uid !== owner || snapshot.metadata.fromCache) return held;
    const rows = snapshot.docs.map(doc => ({
      id: doc.id, data: doc.data(), pending: doc.metadata.hasPendingWrites || doc.metadata.fromCache,
    }));
    return projectPhaseHandoverCosts(rows, owner, first, last);
  } catch {
    return held;
  }
}
