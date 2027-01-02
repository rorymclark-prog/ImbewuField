'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Cast } from 'lucide-react';
import { useAppConfirm } from '@/components/AppConfirm';
import { useAuth } from '@/lib/auth';
import { getFirebase } from '@/lib/firebase/init';
import { useLanguage } from '@/lib/i18n';
import { LIVE_CONTROL_HASH, type LiveCommand, type LiveRefusal, type LiveState } from '@/lib/live-assistant';
import { allowLiveControl, isEditing, LIVE_ALLOWED_EVENT, liveControlAllowed, openStudio, until, type LiveAnswer } from '@/lib/live-assistant-client';
import { isSampleMode, SAMPLE_MODE_EVENT } from '@/lib/sample-mode';
import { coordinateSiteIdParts } from '@/lib/site-id';

const otherPage = (): LiveState => ({ page: 'other', siteId: null, step: null, background: null, imageShown: false, layers: [], panels: null,
  view: null, selected: [], onScreen: document.visibilityState === 'visible' });

/** Answers a connected assistant that wants to show something on this screen. Renders a short notice. */
export default function LiveAssistant() {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const ui = (en: string, zu: string) => lang === 'zu' ? zu : en;
  const router = useRouter();
  const path = usePathname();
  const ask = useAppConfirm();
  const uid = user?.uid;
  const [allowed, setAllowed] = useState(false);
  const [moved, setMoved] = useState<{ by: string; at: number } | null>(null);
  // A half-written form on another page would be lost by opening a garden.
  const typed = useRef(false);

  useEffect(() => {
    const read = () => setAllowed(!!uid && !isSampleMode() && liveControlAllowed(uid));
    read();
    const events = ['storage', LIVE_ALLOWED_EVENT, SAMPLE_MODE_EVENT];
    events.forEach(name => window.addEventListener(name, read));
    return () => events.forEach(name => window.removeEventListener(name, read));
  }, [uid]);

  useEffect(() => {
    typed.current = false;
    const mark = (event: Event) => { if (event.isTrusted && isEditing(event.target as Element)) typed.current = true; };
    document.addEventListener('input', mark, true);
    return () => document.removeEventListener('input', mark, true);
  }, [path]);

  useEffect(() => {
    if (!uid || isSampleMode()) return undefined;
    const offer = async () => {
      if (window.location.hash !== LIVE_CONTROL_HASH) return;
      // Clear the link first, so going back or refreshing does not ask again.
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      if (liveControlAllowed(uid)) return;
      const yes = await ask({
        language: lang === 'zu' ? 'zu' : 'en',
        title: ui('Let your assistant move this screen?', 'Vumela umsizi wakho ahambise lesi sikrini?'),
        message: ui('Assistants you connected can open your gardens here, change the step, background and layers, zoom, and take a picture of the map. They cannot change your drawing this way.\n\nThis applies to this device only. Turn it off on the Assistant connections page.',
          'Abasizi obaxhumile bangavula izingadi zakho lapha, bashintshe isinyathelo, ingemuva nezendlalelo, basondeze, futhi bathathe isithombe semephu. Abakwazi ukushintsha umdwebo wakho ngale ndlela.\n\nLokhu kusebenza kule divayisi kuphela. Kuvale ekhasini le-Assistant connections.'),
        confirmLabel: ui('Allow on this device', 'Vumela kule divayisi'),
        cancelLabel: ui('Not now', 'Hhayi manje'),
      });
      if (yes) allowLiveControl(uid, true);
    };
    void offer();
    const changed = () => void offer();
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
    // The path is here so that an in-app link with the hash is noticed too.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, path, ask]);

  const act = useRef<(command: LiveCommand, by: string) => Promise<LiveAnswer>>();
  act.current = async (command, by) => {
    const refuse = (reason: LiveRefusal): LiveAnswer => ({ ok: false, reason, state: openStudio()?.state() ?? otherPage() });
    if (!uid || isSampleMode() || !liveControlAllowed(uid)) return { ok: false, reason: 'declined', state: otherPage() };
    try {
      const here = openStudio();
      if (!command.open) {
        if (command.picture && (!here || here.siteId() !== command.siteId)) return refuse('elsewhere');
        return here && command.picture ? await here.apply(command) : { ok: true, state: here?.state() ?? otherPage() };
      }
      // A question is waiting for the owner's answer. Do not change what it is about.
      if (document.querySelector('[role="alertdialog"]')) return refuse('typing');
      if (here?.siteId() !== command.siteId) {
        const place = command.siteId ? coordinateSiteIdParts(command.siteId) : null;
        if (!place) return refuse('failed');
        const busy = here ? here.busy() : typed.current || isEditing(document.activeElement) ? 'typing' : null;
        if (busy) return refuse(busy);
        router.push(`/design?lat=${place.lat.toFixed(5)}&lon=${place.lon.toFixed(5)}`);
        if (!await until(() => openStudio()?.siteId() === command.siteId, 15_000)) return refuse('not-ready');
      }
      const answer = await openStudio()!.apply(command);
      if (answer.ok) setMoved({ by, at: Date.now() });
      return answer;
    } catch (error) {
      console.warn('[live assistant]', error);
      return refuse('failed');
    }
  };

  useEffect(() => {
    const db = getFirebase()?.db;
    if (!allowed || !uid || !db) return undefined;
    let stop: (() => void) | undefined, ended = false;
    void import('@/lib/live-assistant-listen').then(({ listenForCommands }) => {
      if (!ended) stop = listenForCommands(db, uid, (command, by) => act.current!(command, by));
    }).catch(error => console.warn('[live assistant]', error));
    return () => { ended = true; stop?.(); };
  }, [allowed, uid]);

  // Start the countdown when the owner can see the notice, not while the chat covers it.
  useEffect(() => {
    if (!moved) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = () => { if (document.visibilityState === 'visible' && !timer) timer = setTimeout(() => setMoved(null), 8_000); };
    start();
    document.addEventListener('visibilitychange', start);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', start); };
  }, [moved]);

  if (!moved || !uid) return null;
  return (
    <div role="status" className="font-sans" style={{ position: 'fixed', zIndex: 90, left: '50%', transform: 'translateX(-50%)',
      top: 'calc(env(safe-area-inset-top, 0px) + 64px)', display: 'flex', alignItems: 'center', gap: 10, maxWidth: 'calc(100vw - 24px)',
      padding: '4px 6px 4px 14px', borderRadius: 14, background: 'var(--bg-1)', color: 'var(--text-primary)',
      border: '1px solid var(--border)', boxShadow: '0 6px 24px rgba(0,0,0,0.22)', fontSize: 14 }}>
      <Cast size={18} aria-hidden style={{ flexShrink: 0 }} />
      <span style={{ overflowWrap: 'anywhere' }}>{ui(`${moved.by} moved this screen`, `I-${moved.by} ihambise lesi sikrini`)}</span>
      <button type="button" onClick={() => { allowLiveControl(uid, false); setMoved(null); }}
        style={{ minHeight: 44, padding: '0 12px', border: 0, background: 'transparent', color: 'var(--gold-dim)', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
        {ui('Turn off', 'Vala')}
      </button>
    </div>
  );
}
