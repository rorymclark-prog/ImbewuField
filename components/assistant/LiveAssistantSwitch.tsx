'use client';

import { useEffect, useState } from 'react';
import { useLanguage } from '@/lib/i18n-context';
import { allowLiveControl, LIVE_ALLOWED_EVENT, liveControlAllowed } from '@/lib/live-assistant-client';

/** The owner's per-device choice to let connected assistants move the open app. */
export function LiveAssistantSwitch({ uid }: { uid: string }) {
  const { lang } = useLanguage();
  const ui = (en: string, zu: string) => lang === 'zu' ? zu : en;
  const [on, setOn] = useState(false);
  useEffect(() => {
    const read = () => setOn(liveControlAllowed(uid));
    read();
    window.addEventListener(LIVE_ALLOWED_EVENT, read);
    window.addEventListener('storage', read);
    return () => { window.removeEventListener(LIVE_ALLOWED_EVENT, read); window.removeEventListener('storage', read); };
  }, [uid]);
  return (
    <section className="space-y-3 rounded-2xl border border-[#bcae91] bg-[var(--bg-1)] p-4 sm:p-5">
      <h2 className="text-xl font-semibold">{ui('Move this screen', 'Hambisa lesi sikrini')}</h2>
      <p>{ui('Let connected assistants open your gardens in this browser, change the step, background and layers, zoom, and take a picture of the map. They cannot change your drawing this way.',
        'Vumela abasizi abaxhunyiwe bavule izingadi zakho kule bhrawuza, bashintshe isinyathelo, ingemuva nezendlalelo, basondeze, futhi bathathe isithombe semephu. Abakwazi ukushintsha umdwebo wakho ngale ndlela.')}</p>
      <label className="flex min-h-12 cursor-pointer items-center gap-3 font-semibold">
        <input type="checkbox" role="switch" className="h-6 w-6 shrink-0 accent-[#1F4D2B]" checked={on}
          onChange={event => allowLiveControl(uid, event.target.checked)} />
        {ui('Allow on this device', 'Vumela kule divayisi')}
      </label>
      <p className="text-sm">{ui('Keep ImbewuField open and signed in while you chat.', 'Gcina i-ImbewuField ivuliwe futhi ungenile ngenkathi uxoxa.')}</p>
    </section>
  );
}
