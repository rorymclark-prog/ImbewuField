'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { User } from 'firebase/auth';
import { useAuth } from '@/lib/auth';
import { activeAccountUid } from '@/lib/account-local-storage';
import { getFirebase } from '@/lib/firebase/init';
import { isSampleMode } from '@/lib/sample-mode';
import { cropByKey } from '@/lib/crop-catalog';
import { MONTH_NAMES } from '@/lib/crop-export-schedule';
import { SOWING_CALENDAR_LABEL } from '@/lib/sowing-calendar-options';
import type { PlanBed } from '@/lib/crop-plan';
import {
  cropProposalClaimId, cropProposalFinishConfirmed, cropProposalGeometryHash, cropProposalRequestFromHash, readAssistantCropProposal,
  type AssistantCropProposal,
} from '@/lib/assistant-crop-proposal';

export type CropProposalOperation = { error: string }
  | { geometry: string; isCurrent: () => boolean; commit: () => boolean };

type Props = {
  siteId: string | null;
  beds: readonly PlanBed[];
  prepare: (proposal: AssistantCropProposal, owner: string) => CropProposalOperation;
};

const button = 'rounded-full border px-4 py-2.5 font-semibold disabled:cursor-not-allowed disabled:opacity-50';
const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumSignificantDigits: 15 });

async function send(user: User, body: Record<string, unknown>, isCurrent: () => boolean, signal?: AbortSignal): Promise<unknown> {
  const token = await user.getIdToken();
  if (!isCurrent()) throw new Error('Current account changed');
  const response = await fetch('/api/assistant/crop-proposals', {
    method: 'POST', cache: 'no-store', redirect: 'error', signal,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error('Crop proposal unavailable');
  return response.json();
}

function ProposalPanel({ children }: { children: ReactNode }) {
  return (
    <section aria-labelledby="assistant-crop-proposal-title"
      className="shrink-0 space-y-3 border-b px-4 py-3 font-sans text-sm md:px-5"
      style={{ background: 'var(--bg-1)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}>
      <h2 id="assistant-crop-proposal-title" className="font-display text-lg font-semibold">Review proposed plantings</h2>
      {children}
    </section>
  );
}

function ProposalSignIn() {
  const { signIn, signInWithGoogle } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function authenticate(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const problem = await (event ? signIn(email, password) : signInWithGoogle());
      if (problem) setError(problem);
    } catch {
      setError('Sign-in did not finish. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <ProposalPanel>
      <p>Sign in with the ImbewuField account that owns this garden.</p>
      <form className="flex flex-wrap items-end gap-2" onSubmit={event => void authenticate(event)}>
        <label className="flex flex-col gap-1">
          Email
          <input required type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)}
            className="rounded-lg border bg-transparent px-3 py-2" />
        </label>
        <label className="flex flex-col gap-1">
          Password
          <input required type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)}
            className="rounded-lg border bg-transparent px-3 py-2" />
        </label>
        <button type="submit" className={button} disabled={busy}>Sign in</button>
        <button type="button" className={button} disabled={busy} onClick={() => void authenticate()}>Continue with Google</button>
      </form>
      {error && <p role="alert">{error}</p>}
    </ProposalPanel>
  );
}

export default function AssistantCropProposalReview({ siteId, beds, prepare }: Props) {
  const [requestId, setRequestId] = useState<string | null>(null);
  const { user, loading } = useAuth();
  useEffect(() => {
    const read = () => setRequestId(cropProposalRequestFromHash(window.location.hash));
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  if (!requestId) return null;
  if (!siteId) return <ProposalPanel><p role="alert">This link needs the original saved garden. Open the link from your assistant again.</p></ProposalPanel>;
  if (loading) return <ProposalPanel><p role="status">Checking your account…</p></ProposalPanel>;
  if (!user) return <ProposalSignIn />;
  return <SignedCropProposal key={JSON.stringify([siteId, requestId, user.uid])}
    user={user} siteId={siteId} requestId={requestId} beds={beds} prepare={prepare} />;
}

function SignedCropProposal({ user, siteId, requestId, beds, prepare }:
  Omit<Props, 'siteId'> & { user: User; siteId: string; requestId: string }) {
  const [draft, setDraft] = useState<AssistantCropProposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  const running = useRef(false);
  const mounted = useRef(false);
  const hash = '#cropProposal=' + requestId;

  const accountIsCurrent = useCallback(() => {
    return activeAccountUid() === user.uid && getFirebase()?.auth.currentUser?.uid === user.uid && !isSampleMode();
  }, [user.uid]);
  const reviewIsCurrent = useCallback(() => {
    return mounted.current && window.location.hash === hash
      && new URLSearchParams(window.location.search).get('canvasSite') === siteId && accountIsCurrent();
  }, [hash, siteId, accountIsCurrent]);

  useEffect(() => {
    mounted.current = true;
    const request = new AbortController();
    const current = () => !request.signal.aborted && reviewIsCurrent();
    send(user, { action: 'review', siteId, requestId }, current, request.signal).then(value => {
      if (!current()) return;
      const read = readAssistantCropProposal(value, siteId, requestId);
      if (!read || read.expiresAt <= Date.now()) throw new Error('Crop proposal unavailable');
      setDraft(read);
    }).catch(() => {
      if (!request.signal.aborted) setError('This proposal is unavailable. Check that you opened it with the authorised garden account and ask your assistant for a fresh link.');
    });
    return () => { mounted.current = false; request.abort(); };
  }, [siteId, requestId, user, reviewIsCurrent]);

  function clearLink() {
    if (window.location.hash === hash) {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
  }

  async function save() {
    if (!draft || running.current || !reviewIsCurrent()) return;
    running.current = true;
    setBusy(true);
    setError('');
    let claimId: string | null = null;
    let saved = false;
    try {
      const operation = prepare(draft, user.uid);
      if ('error' in operation) { setError(operation.error); return; }
      const geometryHash = await cropProposalGeometryHash(operation.geometry);
      if (!reviewIsCurrent() || !operation.isCurrent()) throw new Error('Crop plan changed');
      if (geometryHash !== draft.geometryHash) {
        setError('The drawing on this device differs from the one used for the proposal. Open the current drawing in Design Studio and ask your assistant for a fresh link.');
        return;
      }
      if (draft.expiresAt <= Date.now()) throw new Error('Crop proposal expired');
      const response = await send(user, { action: 'claim', siteId, requestId },
        () => reviewIsCurrent() && operation.isCurrent());
      claimId = cropProposalClaimId(response);
      const claimed = readAssistantCropProposal(response, siteId, requestId);
      if (!claimId || !claimed || JSON.stringify(claimed) !== JSON.stringify(draft)
        || !reviewIsCurrent() || !operation.isCurrent()) throw new Error('Crop proposal changed');
      saved = operation.commit();
    } catch {
      if (mounted.current && !claimId) setError('This proposal could not be saved. Check the current plan and drawing, or ask your assistant for a fresh link.');
    } finally {
      let confirmed = false;
      if (claimId) {
        try {
          const response = await send(user, { action: 'finish', siteId, requestId, claimId, status: saved ? 'saved' : 'failed' }, accountIsCurrent);
          confirmed = cropProposalFinishConfirmed(response, draft, saved);
        } catch { /* The local planner's write receipt remains authoritative. */ }
      }
      if (mounted.current) {
        if (claimId) {
          clearLink();
          setDraft(null);
          if (!saved) setError('The plantings could not be saved. Ask your assistant for a fresh link after checking the plan on this device.');
          else setResult(confirmed ? 'Plantings saved to Crop Planner on this device.'
            : 'Plantings saved to Crop Planner on this device. The assistant could not confirm the save.');
        }
        setBusy(false);
      }
      running.current = false;
    }
  }

  if (closed) return null;
  return (
    <ProposalPanel>
      {!draft && !result && !error && <p role="status">Opening the proposal…</p>}
      {error && <p role="alert">{error}</p>}
      {result && <p role="status">{result}</p>}
      {draft && <>
        <p><strong className="break-words">{draft.siteName}</strong> · {SOWING_CALENDAR_LABEL[draft.calendar]}</p>
        <p>These are planned sowings that repeat each year. Review the crop, bed and month before saving.</p>
        <ul aria-label="Proposed plantings" tabIndex={0} className="max-h-44 list-disc space-y-1 overflow-y-auto pl-5">
          {draft.rows.map(row => {
            const bedIndex = beds.findIndex(bed => bed.id === row.bedId);
            const bed = beds[bedIndex];
            const duplicateLabel = bed && beds.some((other, index) => index !== bedIndex && other.label === bed.label);
            return <li key={row.bedId} className="break-words">
              <strong>{cropByKey(row.cropKey)?.name ?? 'Unrecognised crop'}</strong>
              {' · '}{bed?.label ?? 'Bed unavailable'}{duplicateLabel && ` (map position ${bedIndex + 1})`}{' · '}{MONTH_NAMES[row.sowMonth - 1]}
              {' · '}{row.areaFraction === 1 ? 'Whole area' : percent.format(row.areaFraction) + ' of the area'}
            </li>;
          })}
        </ul>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} style={{ background: 'var(--color-forest-700)', color: 'white' }}
            disabled={busy || draft.rows.some(row => !beds.some(bed => bed.id === row.bedId))} onClick={() => void save()}>
            {busy ? 'Saving plantings…' : 'Save plantings to my plan'}
          </button>
          <button type="button" className={button} disabled={busy} onClick={() => { clearLink(); setClosed(true); }}>Close proposal</button>
        </div>
      </>}
      {!draft && (error || result) && <button type="button" className={button}
        onClick={() => { clearLink(); setClosed(true); }}>Close</button>}
    </ProposalPanel>
  );
}
