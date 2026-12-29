'use client';

import { GOOGLE_SIGN_IN_FAILURE } from '@/lib/auth-error-copy';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useLayoutEffect,
  useRef,
  Fragment,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  updateProfile,
  sendPasswordResetEmail,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  GoogleAuthProvider,
  signInWithPopup,
  getRedirectResult,
  type User,
} from 'firebase/auth';
import { bindFieldIdentity } from '@/lib/field-session';
import { getFirebase, isBackendConfigured } from '@/lib/firebase/init';
import { usePathname } from 'next/navigation';
import { shouldSuspendAccountTree } from '@/lib/public-routes';
import { getMyProfile, updateMyProfile } from '@/lib/db/queries';
import type { Profile, UserRole } from '@/lib/db/types';
import {
  bindMountedAccountLocalStorageUid,
  accountLocalStorageKey,
  ACCOUNT_LOCAL_STORAGE_OWNER_SEPARATOR,
} from '@/lib/account-local-storage';
import {
  CROP_PLAN_LEGACY_KEY, CROP_PLAN_STORAGE_KEY, CROP_PLAN_CUTOVER_KEY,
  releaseAllDocumentCropPlanLeases, transferCropPlanStoragePair, readCropPlanStorageTransferHold,
  type CropPlanStorageContext, type CropPlanStorageLocks,
} from '@/lib/crop-plan-storage';
import {
  JOURNAL_LEGACY_KEY, JOURNAL_STORAGE_KEY, JOURNAL_CUTOVER_KEY,
  releaseAllDocumentJournalLeases, transferJournalStoragePair, readJournalStorageTransferHold,
  type JournalStorageContext, type JournalStorageLocks,
} from '@/lib/journal-storage';
import { releaseAllDocumentInvoiceLeases } from '@/lib/invoice-storage';

// ─── Types ───────────────────────────────────────────────────────────────────

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  role: UserRole | null;
  loading: boolean;
  cropPlanMigrationHold: string | null;
  retryCropPlanMigration: () => Promise<void>;
  journalMigrationHold: string | null;
  retryJournalMigration: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (email: string, password: string, fullName: string, role?: UserRole) => Promise<string | null>;
  signInWithGoogle: () => Promise<string | null>;
  resetPassword: (email: string) => Promise<string | null>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<string | null>;
  refreshProfile: () => Promise<void>;
  signOutUser: () => Promise<void>;
}

// ─── Context ─────────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  role: null,
  loading: false,
  cropPlanMigrationHold: null,
  retryCropPlanMigration: async () => {},
  journalMigrationHold: null,
  retryJournalMigration: async () => {},
  signIn: async () => 'Backend not configured.',
  signUp: async () => 'Backend not configured.',
  signInWithGoogle: async () => 'Backend not configured.',
  resetPassword: async () => 'Backend not configured.',
  changePassword: async () => 'Backend not configured.',
  refreshProfile: async () => {},
  signOutUser: async () => {},
});

// ─── Guest → account localStorage migration ─────────────────────────────────

// Keep auth's data boundary light: importing the crop catalogue here makes every
// login load farming data. Each store owns its canonical pair transfer; neither
// may use a single-row copy that loses newer links or its import evidence.

const isEmptyCropPlanMigrationSource = (raw: string | null): boolean => {
  if (raw === null) return true;
  try {
    const parsed: unknown = JSON.parse(raw);
    // No beds does not mean no work: estimates, buyer targets, nursery
    // evidence and reference choices still belong to the farmer. Recognize
    // only a known empty scaffold; unknown metadata is never ours to erase.
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    const book = parsed as Record<string, unknown>;
    const collections = ['plantings', 'productionRecords', 'preservedProducts', 'growerPlanningProfiles',
      'harvestTargets', 'workspaceReferences', 'planNotes'];
    const known = ['version', 'updatedAt', 'nursery', ...collections];
    if (book.version !== 1 || !Array.isArray(book.plantings)
      || Object.keys(book).some(key => !known.includes(key))
      || (book.updatedAt !== undefined && (typeof book.updatedAt !== 'number' || !Number.isFinite(book.updatedAt) || book.updatedAt < 0))
      || collections.some(key => book[key] !== undefined && (!Array.isArray(book[key]) || book[key].length > 0))) return false;
    if (book.nursery !== undefined) {
      if (!book.nursery || typeof book.nursery !== 'object' || Array.isArray(book.nursery)) return false;
      const nursery = book.nursery as Record<string, unknown>;
      const resources = ['spaces', 'containers', 'profiles'];
      const evidence = ['sourceIssues', 'heldInputs'];
      if (nursery.version !== 1 || Object.keys(nursery).some(key => !['version', ...resources, ...evidence].includes(key))
        || resources.some(key => !Array.isArray(nursery[key]) || nursery[key].length > 0)
        || evidence.some(key => nursery[key] !== undefined && (!Array.isArray(nursery[key]) || nursery[key].length > 0))) return false;
    }
    return true;
  } catch {
    return false;
  }
};

function authSampleActive(): boolean {
  try { return typeof window !== 'undefined' && window.sessionStorage.getItem('imbewu_sample_mode') === '1'; }
  catch { return true; }
}

function cropMigrationContext(uid: string | null, isCurrent: () => boolean): CropPlanStorageContext {
  const key = (base: string) => uid ? accountLocalStorageKey(base, uid)
    : `${base}${ACCOUNT_LOCAL_STORAGE_OWNER_SEPARATOR}guest`;
  return { storage: window.localStorage, legacyKey: key(CROP_PLAN_LEGACY_KEY),
    canonicalKey: key(CROP_PLAN_STORAGE_KEY), receiptKey: key(CROP_PLAN_CUTOVER_KEY), isCurrent };
}
function journalMigrationContext(uid: string | null, isCurrent: () => boolean): JournalStorageContext {
  const key = (base: string) => uid ? accountLocalStorageKey(base, uid)
    : `${base}${ACCOUNT_LOCAL_STORAGE_OWNER_SEPARATOR}guest`;
  return { storage: window.localStorage, legacyKey: key(JOURNAL_LEGACY_KEY),
    canonicalKey: key(JOURNAL_STORAGE_KEY), receiptKey: key(JOURNAL_CUTOVER_KEY), isCurrent };
}

// ─── Provider ────────────────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState<boolean>(isBackendConfigured());
  const [storageReadyEpoch, setStorageReadyEpoch] = useState<number | null>(null);
  const [cropPlanMigrationHold, setCropPlanMigrationHold] = useState<string | null>(null);
  const [journalMigrationHold, setJournalMigrationHold] = useState<string | null>(null);
  const authEpochRef = useRef(0);
  const activeUidRef = useRef<string | null>(null);
  const providerAliveRef = useRef(true);
  const guestMigrationQueueRef = useRef<Promise<void>>(Promise.resolve());
  const guestMigrationRef = useRef<{ uid: string; epoch: number; sample: boolean; promise: Promise<void> } | null>(null);

  const migrateGuestWorkToAccount = useCallback((uid: string, retry = false): Promise<void> => {
    const epoch = authEpochRef.current;
    const sample = authSampleActive();
    const previous = guestMigrationRef.current;
    if (!retry && previous?.uid === uid && previous.epoch === epoch && previous.sample === sample) return previous.promise;
    // Firebase may notify the observer before or after its sign-in promise resolves.
    // Serialize both entry points; an obsolete epoch loses authority before touching
    // storage, and the current observer waits for that cancellation before continuing.
    const operation = guestMigrationQueueRef.current.then(async () => {
      const isCurrent = () => providerAliveRef.current && authEpochRef.current === epoch
        && getFirebase()?.auth.currentUser?.uid === uid && authSampleActive() === sample && !sample;
      if (!isCurrent() || typeof window === 'undefined') return;
      try {
        // Revoke immediately, then wait for this document's old lock-manager
        // requests to settle before ifAvailable attempts the guest/account pair.
        // A real other-tab owner still yields a hold; this never waits on it.
        await Promise.all([
          releaseAllDocumentCropPlanLeases(),
          releaseAllDocumentJournalLeases(),
          releaseAllDocumentInvoiceLeases(),
        ]);
        if (!isCurrent()) return;
        const target = cropMigrationContext(uid, isCurrent);
        await transferCropPlanStoragePair(cropMigrationContext(null, isCurrent), target, {
          locks: typeof navigator === 'undefined' ? undefined : navigator.locks as CropPlanStorageLocks | undefined,
          sourceLegacyIsEmpty: isEmptyCropPlanMigrationSource,
          targetLegacyIsEmpty: isEmptyCropPlanMigrationSource,
        });
        if (isCurrent()) setCropPlanMigrationHold(readCropPlanStorageTransferHold(target));
      } catch {
        // A held or failed migration is not failed authentication. Its source is
        // retained, and the crop storage lifecycle exposes the recovery/read-only gate.
      }
      if (!isCurrent()) return;
      try {
        const target = journalMigrationContext(uid, isCurrent);
        await transferJournalStoragePair(journalMigrationContext(null, isCurrent), target, {
          locks: typeof navigator === 'undefined' ? undefined : navigator.locks as JournalStorageLocks | undefined,
        });
        if (isCurrent()) setJournalMigrationHold(readJournalStorageTransferHold(target));
      } catch {
        // Retain the journal's own copies and hold independently of crop work;
        // one store's unavailable migration must not fail authentication.
      }
    });
    guestMigrationRef.current = { uid, epoch, sample, promise: operation };
    guestMigrationQueueRef.current = operation.catch(() => {});
    return operation;
  }, []);

  // Load/refresh profile whenever the Firebase user changes.
  const syncProfile = useCallback(async (firebaseUser: User | null) => {
    if (!firebaseUser) {
      if (!getFirebase()?.auth.currentUser) setProfile(null);
      return;
    }
    const p = await getMyProfile();
    // A profile request can outlive an A → B account switch. Never let an old
    // completion overwrite the identity the Firebase Auth singleton now exposes.
    if (getFirebase()?.auth.currentUser?.uid === firebaseUser.uid) setProfile(p);
  }, []);

  useEffect(() => {
    providerAliveRef.current = true;
    const fb = getFirebase();
    if (!fb) {
      // Backend not wired up yet — stay in guest/sample mode.
      bindMountedAccountLocalStorageUid(null);
      setLoading(false);
      return;
    }

    // Complete a Google redirect sign-in if we're returning from one, seeding
    // the profile doc for a brand-new user (the redirect twin of the popup path).
    getRedirectResult(fb.auth)
      .then(async (result) => {
        if (!result?.user) return;
        const redirectUid = result.user.uid;
        await migrateGuestWorkToAccount(redirectUid);
        if (fb.auth.currentUser?.uid !== redirectUid) return;
        const existing = await getMyProfile();
        if (fb.auth.currentUser?.uid !== redirectUid) return;
        if (!existing) {
          await updateMyProfile({ full_name: result.user.displayName ?? '', role: 'farmer', language: 'en', org_id: null });
        }
      })
      .catch((err) => console.error('Google redirect sign-in failed:', err));

    let alive = true;
    const unsub = onAuthStateChanged(fb.auth, async (firebaseUser) => {
      const epoch = ++authEpochRef.current;
      releaseAllDocumentCropPlanLeases();
      releaseAllDocumentJournalLeases();
      releaseAllDocumentInvoiceLeases();
      const nextUid = firebaseUser?.uid ?? null;
      activeUidRef.current = nextUid;
      const isStillCurrent = () =>
        alive
        && epoch === authEpochRef.current
        && activeUidRef.current === nextUid
        && (fb.auth.currentUser?.uid ?? null) === nextUid;

      // Keep account-bound children unmounted while their identity changes. In
      // particular, this prevents a still-mounted Map from pushing farmer A's
      // in-memory draw collection after Firebase has already switched to farmer B.
      bindFieldIdentity(null);
      setLoading(true);
      setStorageReadyEpoch(null);
      setCropPlanMigrationHold(null);
      setJournalMigrationHold(null);
      setProfile(null);
      setUser(firebaseUser);

      try {
        if (firebaseUser) await migrateGuestWorkToAccount(firebaseUser.uid);
        if (!isStillCurrent()) return;
        let nextProfile = firebaseUser ? await getMyProfile() : null;
        if (!isStillCurrent()) return;
        // bug-09: getMyProfile() resolving to null (as opposed to throwing) means the doc
        // genuinely doesn't exist yet — most often because signUp()'s own profile write failed
        // after the account was already created. Retry it here, on ordinary first load, the
        // same default-profile write the Google sign-in path already does for a brand-new user.
        if (firebaseUser && !nextProfile) {
          try {
            await updateMyProfile({ full_name: firebaseUser.displayName ?? '', role: 'farmer', language: 'en', org_id: null });
            if (!isStillCurrent()) return;
            nextProfile = await getMyProfile();
            if (!isStillCurrent()) return;
          } catch (err) {
            console.error('profile retry failed:', err);
          }
        }
        setProfile(nextProfile);
      } catch (err) {
        console.error('syncProfile failed:', err);
        if (isStillCurrent()) setProfile(null);
      } finally {
        if (isStillCurrent()) setStorageReadyEpoch(epoch);
      }
    });

    return () => {
      alive = false;
      providerAliveRef.current = false;
      releaseAllDocumentCropPlanLeases();
      releaseAllDocumentJournalLeases();
      releaseAllDocumentInvoiceLeases();
      authEpochRef.current += 1;
      unsub();
    };
  }, [migrateGuestWorkToAccount]);

  // The old account subtree has been removed in this committed loading render.
  // Rotate the browser-storage namespace now, then release the new subtree. A
  // delayed callback from the old tree can never see the new owner while that
  // old tree is still mounted.
  useLayoutEffect(() => {
    if (!loading || storageReadyEpoch === null) return;
    if (storageReadyEpoch !== authEpochRef.current) return;
    bindMountedAccountLocalStorageUid(user?.uid ?? null);
    bindFieldIdentity(user && profile ? { uid: user.uid, org: profile.org_id ?? '', role: profile.role } : null);
    setLoading(false);
  }, [loading, storageReadyEpoch, user, profile]);

  useLayoutEffect(() => {
    if (!loading) bindFieldIdentity(user && profile ? { uid: user.uid, org: profile.org_id ?? '', role: profile.role } : null);
  }, [user, profile, loading]);

  const retryExpectedEpoch = authEpochRef.current;
  const retryCropPlanMigration = useCallback(async (): Promise<void> => {
    const uid = user?.uid;
    if (!uid || authEpochRef.current !== retryExpectedEpoch || activeUidRef.current !== uid
      || getFirebase()?.auth.currentUser?.uid !== uid || authSampleActive()) return;
    await migrateGuestWorkToAccount(uid, true);
  }, [user?.uid, retryExpectedEpoch, migrateGuestWorkToAccount]);
  const retryJournalMigration = useCallback(async (): Promise<void> => {
    const uid = user?.uid;
    if (!uid || authEpochRef.current !== retryExpectedEpoch || activeUidRef.current !== uid
      || getFirebase()?.auth.currentUser?.uid !== uid || authSampleActive()) return;
    await migrateGuestWorkToAccount(uid, true);
  }, [user?.uid, retryExpectedEpoch, migrateGuestWorkToAccount]);

  // ── signIn ──────────────────────────────────────────────────────────────
  const signIn = useCallback(async (email: string, password: string): Promise<string | null> => {
    const fb = getFirebase();
    if (!fb) return 'Firebase is not configured yet — running in sample mode.';
    try {
      const cred = await signInWithEmailAndPassword(fb.auth, email, password);
      await migrateGuestWorkToAccount(cred.user.uid);
      return null;
    } catch (err) {
      return friendlyAuthError(err);
    }
  }, [migrateGuestWorkToAccount]);

  // ── signUp ──────────────────────────────────────────────────────────────
  const signUp = useCallback(async (
    email: string,
    password: string,
    fullName: string,
    role: UserRole = 'farmer',
  ): Promise<string | null> => {
    const fb = getFirebase();
    if (!fb) return 'Firebase is not configured yet — running in sample mode.';
    try {
      const cred = await createUserWithEmailAndPassword(fb.auth, email, password);
      const signupUid = cred.user.uid;
      await migrateGuestWorkToAccount(signupUid);
      if (fb.auth.currentUser?.uid !== signupUid) return null;
      // bug-09: the account above is already created and cannot be created again — a retry
      // after this point would fail with "email already in use" with no way back in except
      // support. So from here, a failed write is not a failed sign-up: log it and let the
      // onAuthStateChanged handler's own missing-profile retry (below) pick it up on first load,
      // the same way it already does for a brand-new Google sign-in.
      try {
        await updateProfile(cred.user, { displayName: fullName });
        if (fb.auth.currentUser?.uid !== signupUid) return null;
        await updateMyProfile({ full_name: fullName, role, language: 'en', org_id: null });
      } catch (err) {
        console.error('signUp profile write failed (account created; will retry on next load):', err);
      }
      if (fb.auth.currentUser?.uid !== signupUid) return null;
      await syncProfile(cred.user);
      return null;
    } catch (err) {
      return friendlyAuthError(err);
    }
  }, [syncProfile, migrateGuestWorkToAccount]);

  // ── signInWithGoogle ─────────────────────────────────────────────────────
  const signInWithGoogle = useCallback(async (): Promise<string | null> => {
    const fb = getFirebase();
    if (!fb) return 'Firebase is not configured yet.';
    // Google blocks its OAuth screen in in-app browsers — don't spin on a popup
    // that can never resolve; tell the user to open a real browser.
    if (isEmbeddedBrowser()) {
      return 'Google sign-in won\'t open inside this in-app browser. Open imbewufield.vercel.app in Chrome or Safari, or sign in with email + password here.';
    }
    const provider = new GoogleAuthProvider();
    try {
      // Safari can discard the cross-site redirect result on Vercel. Use
      // Firebase's popup flow on phones too, directly from the user's tap.
      const cred = await signInWithPopup(fb.auth, provider);
      const popupUid = cred.user.uid;
      await migrateGuestWorkToAccount(popupUid);
      if (fb.auth.currentUser?.uid !== popupUid) return null;
      const existing = await getMyProfile();
      if (fb.auth.currentUser?.uid !== popupUid) return null;
      if (!existing) {
        await updateMyProfile({ full_name: cred.user.displayName ?? '', role: 'farmer', language: 'en', org_id: null });
        if (fb.auth.currentUser?.uid !== popupUid) return null;
      }
      await syncProfile(cred.user);
      return null;
    } catch (err) {
      return friendlyAuthError(err, 'google');
    }
  }, [syncProfile, migrateGuestWorkToAccount]);

  // ── resetPassword ────────────────────────────────────────────────────────
  const resetPassword = useCallback(async (email: string): Promise<string | null> => {
    const fb = getFirebase();
    if (!fb) return 'Firebase is not configured.';
    try {
      await sendPasswordResetEmail(fb.auth, email);
      return null;
    } catch (err) {
      return friendlyAuthError(err);
    }
  }, []);

  // ── changePassword ───────────────────────────────────────────────────────
  const changePassword = useCallback(async (currentPassword: string, newPassword: string): Promise<string | null> => {
    const fb = getFirebase();
    const currentUser = fb?.auth.currentUser;
    if (!fb || !currentUser || !currentUser.email) return 'Not signed in.';
    const hasPasswordProvider = currentUser.providerData.some((p) => p.providerId === 'password');
    if (!hasPasswordProvider) return 'Your account uses Google sign-in — password changes are not applicable.';
    try {
      const credential = EmailAuthProvider.credential(currentUser.email, currentPassword);
      await reauthenticateWithCredential(currentUser, credential);
      await updatePassword(currentUser, newPassword);
      return null;
    } catch (err) {
      return friendlyAuthError(err);
    }
  }, []);

  // ── refreshProfile ───────────────────────────────────────────────────────
  const refreshProfile = useCallback(async (): Promise<void> => {
    const fb = getFirebase();
    if (fb?.auth.currentUser) await syncProfile(fb.auth.currentUser);
  }, [syncProfile]);

  // ── signOutUser ─────────────────────────────────────────────────────────
  const signOutUser = useCallback(async (): Promise<void> => {
    const fb = getFirebase();
    if (!fb) return;
    setLoading(true);
    try {
      await signOut(fb.auth);
      // onAuthStateChanged is the one identity authority; it clears user/profile,
      // rotates the account-local view, and releases loading after the transition.
    } catch (error) {
      setLoading(false);
      throw error;
    }
  }, []);

  const role: UserRole | null = profile?.role ?? null;
  // Public pages can render while Firebase resolves. Account pages still wait for their
  // storage namespace to bind before children mount.
  const pathname = usePathname();
  const suspendAccountTree = shouldSuspendAccountTree({
    backendConfigured: isBackendConfigured(),
    loading,
    pathname,
  });
  const accountTreeKey = user?.uid ?? 'signed-out';

  return (
    <AuthContext.Provider value={{
      user, profile, role, loading, cropPlanMigrationHold, retryCropPlanMigration, journalMigrationHold, retryJournalMigration,
      signIn, signUp, signInWithGoogle, resetPassword, changePassword, refreshProfile, signOutUser,
    }}>
      {suspendAccountTree ? (
        // Account-transition holding screen: the tree must stay unmounted while the
        // storage namespace rotates, but a cold load on a slow connection can sit here
        // for seconds — show something rather than a blank page.
        <div className="flex h-screen w-full items-center justify-center" aria-busy="true">
          <span className="h-3 w-3 animate-pulse rounded-full bg-ink/40" aria-label="Loading" />
        </div>
      ) : (
        <Fragment key={accountTreeKey}>{children}</Fragment>
      )}
    </AuthContext.Provider>
  );
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useAuth() {
  return useContext(AuthContext);
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function friendlyAuthError(err: unknown, method: 'google' | 'password' = 'password'): string {
  const code = (err as { code?: string }).code ?? '';
  const map: Record<string, string> = {
    'auth/invalid-email':                            'That doesn\'t look like a valid email address.',
    'auth/user-disabled':                            'This account has been disabled.',
    'auth/user-not-found':                           'No account found with that email.',
    'auth/wrong-password':                           'Incorrect password — try again.',
    // Firebase also uses invalid-credential for an invalid identity provider response.
    // The grower never entered an ImbewuField password in the Google popup.
    'auth/invalid-credential': method === 'google'
      ? GOOGLE_SIGN_IN_FAILURE.en
      : 'Email or password is incorrect.',
    'auth/email-already-in-use':                     'An account with that email already exists.',
    'auth/weak-password':                            'Choose a stronger password (at least 6 characters).',
    'auth/too-many-requests':                        'Too many attempts — wait a moment and try again.',
    'auth/network-request-failed':                   'Network error — check your connection.',
    'auth/popup-closed-by-user':                     'Sign-in was cancelled.',
    'auth/account-exists-with-different-credential': 'An account already exists with this email using a different sign-in method.',
    'auth/requires-recent-login':                    'Please sign out and sign back in before changing your password.',
    'auth/operation-not-allowed':                    method === 'google'
      ? 'Google sign-in is disabled for this app. The app administrator needs to enable it.'
      : 'Email and password sign-in is disabled for this app. The app administrator needs to enable it.',
    'auth/popup-blocked': 'Your browser blocked Google sign-in. Allow popups for this site and try again, or open it in Safari / Chrome.',
    'auth/unauthorized-domain':                      'This web address isn\'t authorised for Google sign-in yet. Use email + password for now.',
    'auth/cancelled-popup-request':                  'Sign-in was cancelled.',
    'auth/web-storage-unsupported':                  'This browser blocks the storage Google sign-in needs — open the site in Chrome or Safari.',
  };
  return map[code] ?? `Something went wrong (${code || 'unknown error'}).`;
}

// Google's OAuth screen refuses to load inside in-app / embedded browsers
// (Instagram, Facebook, the Claude preview pane, generic WebViews, etc.) —
// it returns "disallowed_useragent". Detect those so we can tell the user to
// open a real browser instead of spinning on a popup that can never resolve.
export function isEmbeddedBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  // Electron / Claude preview pane and the common in-app browsers all run
  // Google's OAuth screen through a WebView it refuses (disallowed_useragent).
  const embedded = /(FBAN|FBAV|Instagram|Line|Twitter|WhatsApp|WebView|; wv\)|GSA\/|Electron|Claude)/i.test(ua);
  const iosInApp = /iPhone|iPod|iPad/.test(ua) && !/Safari/.test(ua);
  return embedded || iosInApp;
}
