'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { DeviceSnapshot, SnapshotKind } from '@/lib/assistant-device-share';
import { useAuth } from '@/lib/auth';
import { useLanguage } from '@/lib/i18n-context';
import { isSampleMode, SAMPLE_MODE_EVENT } from '@/lib/sample-mode';

type ShareProps = {
  capture: () => DeviceSnapshot | null | Promise<DeviceSnapshot | null>;
  withdrawOnly?: boolean;
} & ({kind:'finance';siteId?:never;placeId?:never;siteName?:never} |
  {kind:Exclude<SnapshotKind,'finance'>;siteId:string;placeId:string;siteName:string});
type Owner = { uid: string; getIdToken: () => Promise<string> };
type Recipient = {
  id: string;
  connectionRef: string;
  clientName: string;
  accessRevision: number;
  binding: string | null;
  placeId: string | null;
  canShare: boolean;
  revision: string | null;
  savedAt: string | null;
};
type Reviewed = { copy: DeviceSnapshot; wire: string; recipient: Recipient };
type Action = 'list' | 'share' | 'withdraw';
const button = 'min-h-12 rounded-xl border border-[#766d59] px-4 py-2 text-sm font-semibold disabled:opacity-50';
const primary = 'min-h-12 rounded-xl bg-[#1f4d2b] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';

export function AssistantDeviceShare(props: ShareProps) {
  const { user, loading } = useAuth();
  const { lang } = useLanguage();
  const [sample, setSample] = useState(false);
  useEffect(() => {
    const update = () => setSample(isSampleMode());
    update();
    window.addEventListener(SAMPLE_MODE_EVENT, update);
    return () => window.removeEventListener(SAMPLE_MODE_EVENT, update);
  }, []);
  if (loading || !user || sample || (props.kind !== 'finance' && (!props.siteId || !props.siteName.trim()))) return null;
  // Retire selection, preview and requests when the app changes the owner or garden.
  const context = JSON.stringify([user.uid, props.kind, props.siteId, props.placeId, props.siteName, lang, props.withdrawOnly]);
  return <DeviceShareControls key={context} {...props} owner={user} lang={lang} />;
}

function DeviceShareControls({ owner, kind, siteId, placeId, siteName, capture, withdrawOnly, lang }:
  ShareProps & { owner: Owner; lang: string }) {
  const caption = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<Action | 'preview' | null>(null);
  const [recipients, setRecipients] = useState<Recipient[] | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [reviewed, setReviewed] = useState<Reviewed | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const currentCapture = useRef(capture);
  useLayoutEffect(() => { currentCapture.current = capture; }, [capture]);
  useLayoutEffect(() => () => { request.current?.abort(); }, []);
  const ui = (en: string, zu: string) => lang === 'zu' ? zu : en;
  const recipient = recipients?.find(item => item.id === selectedId);
  const connectLink = kind === 'finance' ? '/connect/imbewu' : `/connect/imbewu?site=${encodeURIComponent(siteId)}`;
  const eligible = (item: Recipient) => item.canShare && (kind === 'finance' || (placeId.length > 0 && item.placeId === placeId)) && typeof item.binding === 'string' && item.binding.length > 0;
  const stale = ui('Your data or access changed. Refresh connections and review the current copy before trying again.',
    'Idatha yale ngadi noma imvume kushintshile. Buyekeza ukuxhumana bese uhlola ikhophi yamanje ngaphambi kokuzama futhi.');
  const notConfirmed = ui('The app could not confirm the action. Refresh the connection list before trying again.',
    'Uhlelo lokusebenza alukwazanga ukuqinisekisa isenzo. Buyekeza uhlu lokuxhumana ngaphambi kokuzama futhi.');

  function receiveList(list: Recipient[]) {
    setRecipients(list);
    setSelectedId(id => list.some(item => item.id === id) ? id : '');
  }

  async function send(token: string, signal: AbortSignal, body: object) {
    if (signal.aborted || isSampleMode()) throw new Error(stale);
    const response = await fetch('/api/assistant/device-share', {
      method: 'POST', cache: 'no-store', signal,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, siteId, ...body }),
    });
    if (response.status === 401) throw new Error(ui('Sign in again before checking this snapshot.',
      'Ngena ngemvume futhi ngaphambi kokuhlola le khophi.'));
    if ([403, 404, 409].includes(response.status)) throw new Error(stale);
    if ([413, 422].includes(response.status)) throw new Error(ui('This copy could not be accepted. Review the saved data and try a fresh preview.',
      'Le khophi ayikwazanga ukwamukelwa. Hlola idatha egciniwe bese uzama ukubuka ikhophi entsha.'));
    if (!response.ok) throw new Error(notConfirmed);
    return response.json();
  }

  async function readList(token: string, signal: AbortSignal): Promise<Recipient[]> {
    const result = await send(token, signal, { action: 'list' });
    if (result?.uid !== owner.uid || !Array.isArray(result.recipients)) throw new Error(notConfirmed);
    return result.recipients;
  }

  async function preview() {
    if (!recipient || !eligible(recipient) || request.current || isSampleMode()) return;
    setReviewed(null);
    setError('');
    setNotice('');
    const controller = new AbortController();
    request.current = controller;
    setBusy('preview');
    const active = () => request.current === controller && !controller.signal.aborted && !isSampleMode();
    try {
      const read = currentCapture.current;
      const copy = await read();
      if (!active()) return;
      if (read !== currentCapture.current) { setError(stale); return; }
      if (!copy) {
        setNotice(ui('No saved copy is available on this device. You can still withdraw a shared copy.',
          'Ayikho ikhophi egciniwe kule divayisi. Usengayihoxisa ikhophi owabelane ngayo.'));
        return;
      }
      const wire = JSON.stringify(copy);
      setReviewed({ copy: JSON.parse(wire), wire, recipient });
    } catch {
      if (active()) setError(ui('The saved data could not be read for this preview.', 'Idatha egciniwe ayikwazanga ukufundwa kulesi sibonisi.'));
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(null);
      }
    }
  }

  async function act(action: Action) {
    if (request.current || isSampleMode()) return;
    if (action === 'share' && (!recipient || !eligible(recipient) || reviewed?.recipient !== recipient)) return;
    if (action === 'withdraw' && !recipient?.revision) return;
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    const active = () => request.current === controller && !signal.aborted && !isSampleMode();
    setBusy(action);
    setNotice('');
    setError('');
    setReviewed(null);
    let confirmed = false;
    try {
      const token = await owner.getIdToken().catch(() => { throw new Error(notConfirmed); });
      if (!active()) return;
      const list = await readList(token, signal);
      if (!active()) return;
      receiveList(list);
      if (action === 'list') return;

      const fresh = list.find(item => item.id === recipient?.id);
      if (!fresh || !recipient || fresh.connectionRef !== recipient.connectionRef || fresh.clientName !== recipient.clientName ||
          fresh.accessRevision !== recipient.accessRevision || fresh.revision !== recipient.revision)
        throw new Error(stale);

      const update = { action, id: fresh.id, expectedRevision: fresh.revision, accessRevision: fresh.accessRevision };
      if (action === 'share') {
        if (!reviewed || !eligible(fresh) || fresh.binding !== recipient.binding) throw new Error(stale);
        let currentWire: string;
        // A linked harvest needs a fresh receipt from its source. An intervening
        // change to the selected day or account invalidates that asynchronous read.
        const read = currentCapture.current;
        try { currentWire = JSON.stringify(await read()); } catch { throw new Error(stale); }
        if (read !== currentCapture.current) throw new Error(stale);
        if (currentWire !== reviewed.wire || !active()) throw new Error(stale);
      }
      const receipt = await send(token, signal, action === 'share' && reviewed
        ? { ...update, placeId, binding: fresh.binding, snapshot: reviewed.copy }
        : update);
      if (!active()) return;
      if (receipt?.status !== (action === 'share' ? 'shared' : 'withdrawn')) throw new Error(notConfirmed);
      confirmed = true;
      setNotice(action === 'share'
        ? ui('Shared with the selected connection.', 'Kwabelwane noxhumano olukhethiwe.')
        : ui('The selected connection’s shared copy was withdrawn.', 'Ikhophi eyabelwe uxhumano olukhethiwe ihoxisiwe.'));
      setRecipients(null);
      const refreshed = await readList(token, signal);
      if (active()) receiveList(refreshed);
    } catch (reason) {
      if (!active()) return;
      setRecipients(null);
      // A network failure after a request may still have saved a copy. Require a new list before retrying.
      if (confirmed) {
        setError(ui('The connection list could not be refreshed. Refresh it to check the current copy.',
          'Uhlu lokuxhumana alukwazanga ukubuyekezwa. Lubuyekeze ukuze uhlole ikhophi yamanje.'));
      } else {
        setError(reason instanceof TypeError || reason instanceof SyntaxError ? notConfirmed
          : reason instanceof Error ? reason.message : notConfirmed);
      }
    } finally {
      if (active()) {
        request.current = null;
        setBusy(null);
      }
    }
  }

  function toggle() {
    if (open) {
      request.current?.abort();
      request.current = null;
      setOpen(false);
      setBusy(null);
      setRecipients(null);
      setSelectedId('');
      setReviewed(null);
      setNotice('');
      setError('');
      return;
    }
    if (isSampleMode()) return;
    setOpen(true);
    void act('list');
  }

  return <div className="min-w-0 space-y-3 rounded-xl border border-[#bcae91] bg-white/40 p-3 break-words">
    <button type="button" className={button} aria-expanded={open} aria-controls={caption}
      disabled={busy !== null && busy !== 'list'} onClick={toggle}>
      {open ? ui('Close snapshot sharing', 'Vala ukwabelana ngekhophi')
        : kind === 'finance' ? ui('Share a financial snapshot', 'Yabelana ngekhophi yezimali')
        : kind === 'handover' ? ui('Share a daily handover snapshot', 'Yabelana ngekhophi yokunikezelwa kosuku')
        : kind === 'forecast' ? ui('Share a weather forecast snapshot', 'Yabelana ngekhophi yesibikezelo sezulu')
        : withdrawOnly ? (kind === 'crop'
          ? ui('Manage shared crop plan snapshots', 'Phatha amakhophi ezinhlelo zezitshalo okwabelwane ngawo')
          : ui('Manage shared journal snapshots', 'Phatha amakhophi ejenali okwabelwane ngawo'))
          : kind === 'crop' ? ui('Share a crop plan snapshot', 'Yabelana ngekhophi yohlelo lwezitshalo')
            : ui('Share a journal snapshot', 'Yabelana ngekhophi yejenali')}
    </button>
    <div id={caption} hidden={!open} className="space-y-3">
      {open && <>
        <p className="font-semibold">{kind === 'finance' ? ui('Your account across all gardens','I-akhawunti yakho kuzo zonke izingadi') : siteName}</p>
        <p className="text-sm">{ui('Sharing saves a dated copy for one assistant connection. To share later edits, preview and replace the copy. A change to access may make the copy unavailable to the assistant. You can still remove it here.',
          'Ukwabelana kugcina ikhophi enosuku yoxhumano olulodwa lomsizi. Ukuze wabelane ngezinguquko zakamuva, bheka ikhophi bese uyifaka esikhundleni sendala. Ukushintsha kwemvume yengadi kungenza umsizi angabe esayithola ikhophi. Usengayisusa lapha.')}</p>
        {!!recipients?.length && <label className="block text-sm font-semibold">
          {ui('Choose one assistant connection', 'Khetha uxhumano olulodwa lomsizi')}
          <select className="mt-1 block min-h-12 w-full min-w-0 rounded-lg border border-[#bcae91] bg-white px-2 text-base"
            disabled={!!busy} value={selectedId} onChange={event => {
              setSelectedId(event.target.value); setReviewed(null); setNotice(''); setError('');
            }}>
            <option value="">{ui('Choose a connection', 'Khetha uxhumano')}</option>
            {recipients.map(item => <option value={item.id} key={item.id}>{item.clientName} · {item.connectionRef}</option>)}
          </select>
        </label>}
        {recipients?.length === 0 && <p className="text-sm">{ui('No assistant connections have the required permission.', 'Alukho uxhumano lomsizi olutholakalayo kule ngadi.')}</p>}
        {recipient && <>
          {recipient.savedAt && <p className="text-sm">{ui('Current copy saved', 'Ikhophi yamanje igcinwe')} <time dateTime={recipient.savedAt}>
            {new Date(recipient.savedAt).toLocaleString(lang === 'zu' ? 'zu-ZA' : 'en-ZA')}
          </time></p>}
          {withdrawOnly && !recipient.revision && <p className="text-sm">{ui('This connection has no shared copy.', 'Lolu xhumano alunayo ikhophi okwabelwane ngayo.')}</p>}
          {!withdrawOnly && !eligible(recipient) && <p className="text-sm">{ui('Sharing is unavailable for this connection.', 'Ukwabelana akutholakali kulolu xhumano.')}</p>}
          <div className="flex flex-wrap gap-2">
            {!withdrawOnly && eligible(recipient) && <button type="button" className={button} disabled={!!busy} onClick={preview}>
              {ui('Preview snapshot', 'Bheka ikhophi kuqala')}
            </button>}
            {recipient.revision && <button type="button" className={button} disabled={!!busy} onClick={() => void act('withdraw')}>
              {ui('Withdraw shared copy', 'Hoxisa ikhophi okwabelwane ngayo')}
            </button>}
          </div>
        </>}
        {reviewed && <section aria-label={ui('Snapshot preview', 'Isibonisi sekhophi')} className="min-w-0 space-y-3">
          <h3 className="font-semibold">{ui('Rows to be shared', 'Imigqa ezokwabelwana ngayo')}</h3>
          <p className="text-sm">{reviewed.recipient.clientName} · {reviewed.recipient.connectionRef}</p>
          {reviewed.copy.sections.map((section, index) => <div key={index} className="overflow-x-auto rounded-lg border border-[#bcae91]">
            <table className="w-full text-left text-sm">
              <caption className="bg-[#f2eee3] p-2 text-left font-semibold">{section.title}</caption>
              <thead><tr>{section.columns.map((column, i) => <th scope="col" className="border-b p-2" key={i}>{column}</th>)}</tr></thead>
              <tbody>{section.rows.map((row, i) => <tr key={i} className="border-b last:border-b-0">
                {row.map((cell, j) => <td className="whitespace-pre-wrap p-2 align-top" key={j}>
                  {cell === null ? ui('Unknown', 'Akwaziwa') : cell}
                </td>)}
              </tr>)}</tbody>
            </table>
          </div>)}
          {!!reviewed.copy.limits.length && <ul className="list-disc space-y-1 pl-5 text-sm">
            {reviewed.copy.limits.map((limit, index) => <li key={index}>{limit}</li>)}
          </ul>}
          <button type="button" className={primary} onClick={() => void act('share')} disabled={!!busy}>
            {recipient?.revision ? ui('Replace shared copy', 'Faka ikhophi entsha esikhundleni sendala')
              : ui('Share this copy', 'Yabelana ngale khophi')}
          </button>
        </section>}
        {busy && <p role="status" className="text-sm">{ui('Checking this connection…', 'Kuhlolwa lolu xhumano…')}</p>}
        {notice && <p role="status" className="text-sm">{notice}</p>}
        {error && <p role="alert" className="text-sm">{error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={button} disabled={!!busy} onClick={() => void act('list')}>
            {ui('Refresh connections', 'Buyekeza ukuxhumana')}
          </button>
          {!withdrawOnly && <a className="flex min-h-12 items-center text-sm underline" href={connectLink}>
            {ui('Assistant connections', 'Ukuxhumana komsizi')}
          </a>}
        </div>
      </>}
    </div>
  </div>;
}
