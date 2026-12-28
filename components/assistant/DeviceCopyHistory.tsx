'use client';

import { snapshotKinds, type SnapshotKind } from '@/lib/assistant-device-share';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { getFirebase } from '@/lib/firebase/init';
import { useLanguage } from '@/lib/i18n-context';
import { isSampleMode } from '@/lib/sample-mode';

type Owner = { uid: string; getIdToken: () => Promise<string> };
type Copy = {
  siteId?: string;
  name: string | null;
  kind: SnapshotKind;
  id: string;
  clientName: string;
  savedAt: string;
  revision: string;
  accessRevision: number;
};
type History = { copies: Copy[]; more: boolean };
const button = 'min-h-12 rounded-xl border border-[#766d59] px-4 py-2 text-sm font-semibold disabled:opacity-50';

export function DeviceCopyHistory({ owner }: { owner: Owner }) {
  return <OwnerHistory key={owner.uid} owner={owner} />;
}

function OwnerHistory({ owner }: { owner: Owner }) {
  const { lang } = useLanguage();
  const ui = (en: string, zu: string) => lang === 'zu' ? zu : en;
  const region = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const withdrawButton = useRef<HTMLButtonElement>(null);
  const [history, setHistory] = useState<History | null>(null);
  const [requested, setRequested] = useState(false);
  const [selected, setSelected] = useState<Copy | null>(null);
  const [restoreFocus, setRestoreFocus] = useState<Copy | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);

  useLayoutEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, []);
  useEffect(() => { if (selected) cancel.current?.focus(); }, [selected]);
  useEffect(() => {
    if (!selected && restoreFocus) {
      withdrawButton.current?.focus();
      setRestoreFocus(null);
    }
  }, [selected, restoreFocus]);

  const accountIsCurrent = () => !isSampleMode() && getFirebase()?.auth.currentUser?.uid === owner.uid;
  const stale = ui('This copy changed. Refresh the list and choose the current copy.',
    'Le khophi ishintshile. Buyekeza uhlu bese ukhetha ikhophi yamanje.');
  const unavailable = ui('Could not confirm the action. Refresh the list to check which copies are shared.',
    'Isenzo asiqinisekiswanga. Buyekeza uhlu ukuze uhlole ukuthi yimaphi amakhophi okwabelwane ngawo.');

  async function send(token: string, signal: AbortSignal, body: object) {
    if (signal.aborted || !accountIsCurrent()) throw new Error(unavailable);
    const response = await fetch('/api/assistant/device-share', {
      method: 'POST', cache: 'no-store', signal, body: JSON.stringify(body),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });
    if (response.status === 409) throw new Error(stale);
    if ([401, 403].includes(response.status)) throw new Error(ui('Sign in again to check your shared copies.',
      'Ngena ngemvume futhi ukuze uhlole amakhophi owabelane ngawo.'));
    if (!response.ok) throw new Error(unavailable);
    return response.json();
  }

  async function readHistory(token: string, signal: AbortSignal): Promise<History> {
    const result = await send(token, signal, { action: 'history' });
    if (result?.uid !== owner.uid || typeof result.more !== 'boolean' || !Array.isArray(result.copies)) throw new Error(unavailable);
    const copies = result.copies.map((row: Copy) => {
      if (!row || !snapshotKinds.includes(row.kind) || typeof row.id !== 'string' ||
          (row.kind === 'finance' ? row.siteId !== undefined : typeof row.siteId !== 'string') || typeof row.clientName !== 'string' || typeof row.revision !== 'string' ||
          !Number.isSafeInteger(row.accessRevision) || !Number.isFinite(Date.parse(row.savedAt))) throw new Error(unavailable);
      const { id, siteId, kind, clientName, savedAt, revision, accessRevision } = row;
      return { id, siteId, kind, clientName, savedAt, revision, accessRevision,
        name: typeof row.name === 'string' ? row.name : null };
    });
    return { copies: copies.sort((a: Copy, b: Copy) => b.savedAt.localeCompare(a.savedAt)), more: result.more };
  }

  async function review(copy?: Copy) {
    if (request.current || !accountIsCurrent()) return;
    if (copy && !history?.copies.includes(copy)) return;
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    const active = () => request.current === controller && !signal.aborted;
    setRequested(true);
    setBusy(true);
    setSelected(null);
    setError('');
    setNotice('');
    let confirmed = false;
    try {
      const token = await owner.getIdToken().catch(() => { throw new Error(unavailable); });
      if (!active()) return;
      if (copy) {
        const { id, siteId, kind, revision, accessRevision } = copy;
        const result = await send(token, signal, { action: 'withdraw', id, siteId, kind, accessRevision, expectedRevision: revision });
        if (!active() || !accountIsCurrent()) return;
        if (result?.status !== 'withdrawn') throw new Error(unavailable);
        confirmed = true;
        setHistory(current => current ? { ...current, copies: current.copies.filter(row => row !== copy) } : null);
        setNotice(ui('Shared copy withdrawn.', 'Ikhophi okwabelwane ngayo ihoxisiwe.'));
        heading.current?.focus();
      }
      const refreshed = await readHistory(token, signal);
      if (active() && accountIsCurrent()) setHistory(refreshed);
    } catch (reason) {
      if (!active() || !accountIsCurrent()) return;
      if (!confirmed) setHistory(null);
      setError(confirmed ? ui('Could not refresh the list. You can try refreshing it again.',
        'Uhlu alukwazanga ukubuyekezwa. Ungazama ukulubuyekeza futhi.')
        : reason instanceof Error && !(reason instanceof TypeError || reason instanceof SyntaxError) ? reason.message : unavailable);
    } finally {
      if (active()) {
        request.current = null;
        setBusy(false);
        if (!accountIsCurrent()) setHistory(null);
      }
    }
  }

  return <section className="space-y-3 rounded-2xl border border-[#bcae91] bg-white/40 p-4 sm:p-5" aria-labelledby={region}>
    <h2 id={region} tabIndex={-1} ref={heading} className="text-xl font-semibold">{ui('Shared garden copies', 'Amakhophi engadi okwabelwane ngawo')}</h2>
    <p className="text-sm">{ui('See and withdraw copies shared with assistant connections, even if a garden or connection has been removed. Material already read by an assistant may still be in the chat.',
      'Bona futhi uhoxise amakhophi owabelane ngawo nomsizi, noma ngabe ingadi noma uxhumano sekususiwe. Osekufundwe umsizi kungase kuhlale engxoxweni.')}</p>
    <button type="button" className={button} disabled={busy} onClick={() => void review()}>
      {requested ? ui('Refresh shared copies', 'Buyekeza amakhophi okwabelwane ngawo')
        : ui('Show shared copies', 'Bonisa amakhophi okwabelwane ngawo')}
    </button>
    {busy && <p role="status" className="text-sm">{ui('Checking shared copies…', 'Kuhlolwa amakhophi okwabelwane ngawo…')}</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {error && <p role="alert" className="text-sm">{error}</p>}
    {history && !history.copies.length && <p className="text-sm">{ui('No shared copies to show.', 'Awekho amakhophi okwabelwane ngawo angaboniswa.')}</p>}
    {history?.more && <p className="text-sm">{ui('This list shows some of your copies. Refresh after withdrawing copies to see more.',
      'Lolu hlu lubonisa amanye amakhophi akho. Lubuyekeze ngemva kokuhoxisa amakhophi ukuze ubone amanye.')}</p>}
    {!!history?.copies.length && <ul className="space-y-3">
      {history.copies.map(copy => {
        const garden = copy.name?.trim() || copy.siteId?.replace(/^site:/, '') || ui('All gardens','Zonke izingadi');
        const label = copy.kind === 'finance' ? ui('Account finances','Izimali ze-akhawunti') : copy.kind === 'crop' ? ui('Crop plan', 'Uhlelo lwezitshalo') : copy.kind === 'handover'
          ? ui('Daily handover', 'Ukunikezelwa kosuku') : copy.kind === 'forecast'
          ? ui('Weather forecast', 'Isibikezelo sezulu') : ui('Journal', 'Ijenali');
        return <li key={JSON.stringify([copy.id, copy.siteId, copy.kind])} className="space-y-2 break-words rounded-xl border border-[#bcae91] p-3">
          <h3 className="font-semibold">{label} · {garden}</h3>
          <p className="text-sm">{copy.clientName} · {copy.id.slice(0, 8)}</p>
          <p className="text-sm">{ui('Shared on', 'Kwabelwane ngawo ngo-')} <time dateTime={copy.savedAt}>
            {new Date(copy.savedAt).toLocaleString(lang === 'zu' ? 'zu-ZA' : 'en-ZA')}
          </time></p>
          {selected === copy ? <div role="group" aria-label={ui('Confirm copy withdrawal', 'Qinisekisa ukuhoxiswa kwekhophi')} className="flex flex-wrap gap-2">
            <button type="button" className={button} ref={cancel} onClick={() => { setRestoreFocus(copy); setSelected(null); }}>{ui('Cancel', 'Khansela')}</button>
            <button type="button" className={button} disabled={busy} onClick={() => void review(copy)}>
              {ui('Confirm withdrawal', 'Qinisekisa ukuhoxisa')}
            </button>
          </div> : <button type="button" className={button} ref={restoreFocus === copy ? withdrawButton : undefined}
            disabled={busy} onClick={() => setSelected(copy)}
            aria-label={`${ui('Withdraw copy', 'Hoxisa ikhophi')} · ${label} · ${garden} · ${copy.clientName} · ${copy.id.slice(0, 8)}`}>
            {ui('Withdraw copy', 'Hoxisa ikhophi')}
          </button>}
        </li>;
      })}
    </ul>}
  </section>;
}
