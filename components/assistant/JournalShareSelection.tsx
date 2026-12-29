'use client';

import { useEffect, useRef, useState } from 'react';
import { AssistantDeviceShare } from '@/components/assistant/AssistantDeviceShare';
import { JOURNAL_SHARE_MAX_ROWS, JOURNAL_SHARE_OBSERVATION_MAX, openAssistantJournalShare,
  validAssistantJournalObservation } from '@/lib/assistant-journal-snapshot';
import { useAuth } from '@/lib/auth';
import { farmMemoryCategoryLabel } from '@/lib/farm-memory-copy';
import { JOURNAL_CHANGED_EVENT } from '@/lib/field-journal';
import { JOURNAL_STORAGE_EVENT } from '@/lib/journal-storage';
import { SAMPLE_MODE_EVENT } from '@/lib/sample-mode';

const labels = {
  en: {
    open: 'Share selected journal observations',
    signIn: 'Sign in to share from a saved garden.',
    instructions: 'Choose a garden and check each observation you want to share. Saved titles, notes and photos stay on this device.',
    unavailable: 'The current saved journal could not be verified for sharing. Open the journal on the device where you keep it.',
    noSites: 'There is no uniquely saved garden available for this journal.',
    garden: 'Garden', choose: 'Choose a saved garden',
    empty: 'There are no journal entries with a verified link to this garden.',
    entries: 'Saved entries for this garden',
    observation: 'Optional short observation to share',
    redact: 'Type a short observation yourself. Leave out names, addresses, contact details and links.',
    invalid: 'Remove contact details, links or unsupported characters before sharing.',
    max: 'You can share up to 250 entries at once.', untitled: 'Untitled entry',
  },
  zu: {
    open: 'Yabelana ngokubonwe okukhethiwe encwadini yasensimini',
    signIn: 'Ngena ngemvume ukuze wabelane ngengadi elondoloziwe.',
    instructions: 'Khetha ingadi bese umaka irekhodi ngalinye ofuna ukwabelana ngalo. Izihloko, amanothi nezithombe ezilondoloziwe kuhlala kule divayisi.',
    unavailable: 'Incwadi elondoloziwe ayikwazanga ukuqinisekiswa ukuze kwabelwane ngayo. Yivule kudivayisi oyisebenzisela ukuyigcina.',
    noSites: 'Ayikho ingadi eyodwa elondoloziwe etholakalayo kule ncwadi.',
    garden: 'Ingadi', choose: 'Khetha ingadi elondoloziwe',
    empty: 'Awekho amarekhodi encwadi axhunyaniswe nale ngadi ngendlela eqinisekisiwe.',
    entries: 'Amarekhodi alondoloziwe ale ngadi',
    observation: 'Okubonwe okufushane ongakhetha ukwabelana ngakho',
    redact: 'Bhala ngokwakho okufushane okubonile. Ungafaki amagama, amakheli, imininingwane yokuxhumana noma izixhumanisi.',
    invalid: 'Susa imininingwane yokuxhumana, izixhumanisi noma izinhlamvu ezingamukelekile ngaphambi kokwabelana.',
    max: 'Ungabelana ngamarekhodi angafika ku-250 ngesikhathi esisodwa.', untitled: 'Irekhodi elingenasihloko',
  },
};

type Language = keyof typeof labels;
type Review = NonNullable<ReturnType<typeof openAssistantJournalShare>>;
type Selection = { siteId: string; selected: ReadonlyMap<string, string> };
const emptySelection = (): Selection => ({ siteId: '', selected: new Map() });
const reviewEvents = [JOURNAL_CHANGED_EVENT, JOURNAL_STORAGE_EVENT, 'permamap-places-changed', SAMPLE_MODE_EVENT, 'storage'];
const fieldStyle = { color: 'var(--text-primary)', background: 'var(--bg-0)', borderColor: 'var(--border)' };

function JournalShareForm({ owner, lang }: { owner: string; lang: Language }) {
  const t = labels[lang];
  const [review, setReview] = useState<Review | null | undefined>(undefined);
  const active = useRef<Review | null>(null);
  const [selection, setSelection] = useState(emptySelection);
  const currentSelection = useRef(selection);
  const updateSelection = (next: Selection) => { currentSelection.current = next; setSelection(next); };
  useEffect(() => {
    const refresh = () => {
      active.current?.release();
      const next = openAssistantJournalShare(owner);
      active.current = next;
      setReview(next);
      const blank = emptySelection();
      currentSelection.current = blank;
      setSelection(blank);
    };
    refresh();
    for (const event of reviewEvents) window.addEventListener(event, refresh);
    return () => {
      for (const event of reviewEvents) window.removeEventListener(event, refresh);
      active.current?.release();
      active.current = null;
    };
  }, [owner]);

  const site = review?.sites.find(row => row.siteId === selection.siteId);
  const candidates = site ? review?.list(site.siteId, lang) ?? [] : [];
  const limited = selection.selected.size >= JOURNAL_SHARE_MAX_ROWS;
  const invalid = [...selection.selected.values()].some(value => !validAssistantJournalObservation(value));
  const capture = () => review && site && active.current === review && currentSelection.current === selection
    ? review.capture(site.siteId, selection.selected, lang) : null;

  if (review === undefined) return null;
  if (!review) return <p className="text-sm" role="status">{t.unavailable}</p>;
  if (!review.sites.length) return <p className="text-sm" role="status">{t.noSites}</p>;
  return (
    <div className="space-y-3">
      <p className="text-sm">{t.instructions}</p>
      <label className="flex max-w-md flex-col gap-1 text-sm font-medium">
        <span>{t.garden}</span>
        <select className="min-h-11 w-full rounded-lg border px-3" style={fieldStyle} value={selection.siteId}
          onChange={event => updateSelection({ siteId: event.target.value, selected: new Map() })}>
          <option value="">{t.choose}</option>
          {review.sites.map(row => <option key={row.siteId} value={row.siteId}>{row.label}</option>)}
        </select>
      </label>
      {site && !candidates.length && <p className="text-sm" role="status">{t.empty}</p>}
      {site && candidates.length > 0 && (
        <fieldset className="min-w-0 space-y-2">
          <legend className="text-sm font-semibold">{t.entries}</legend>
          {limited && <p className="text-sm" role="status">{t.max}</p>}
          {candidates.map(row => {
            const checked = selection.selected.has(row.id);
            const annotation = selection.selected.get(row.id) ?? '';
            const updateEntry = (value: string | null, requireChecked = false) => {
              if (!active.current || active.current !== review || currentSelection.current.siteId !== site.siteId) return;
              const selected = new Map(currentSelection.current.selected);
              if (requireChecked && !selected.has(row.id)) return;
              if (value !== null && !selected.has(row.id) && selected.size >= JOURNAL_SHARE_MAX_ROWS) return;
              if (value === null) selected.delete(row.id);
              else selected.set(row.id, value);
              updateSelection({ siteId: site.siteId, selected });
            };
            return (
              <div key={row.id} className="rounded-lg border p-2" style={fieldStyle}>
                <label className="flex min-h-11 items-center gap-3 px-1 text-sm">
                  <input className="h-5 w-5 shrink-0" type="checkbox" checked={checked} disabled={!checked && limited}
                    onChange={event => updateEntry(event.target.checked ? '' : null)} />
                  <span className="min-w-0 break-words">
                    <span className="block font-medium">{row.title || t.untitled}</span>
                    <span>{row.date} · {farmMemoryCategoryLabel(lang, row.category)}
                      {row.quantity !== null && <> · {row.measure}: {row.quantity}</>}
                    </span>
                  </span>
                </label>
                {checked && (
                  <label className="mt-2 flex flex-col gap-1 px-1 text-sm">
                    <span className="font-medium">{t.observation}</span>
                    <span>{t.redact}</span>
                    <textarea className="w-full rounded-lg border px-2 py-2" style={fieldStyle} rows={2}
                      autoComplete="off" spellCheck={false} value={annotation} maxLength={JOURNAL_SHARE_OBSERVATION_MAX}
                      aria-invalid={!validAssistantJournalObservation(annotation)}
                      onChange={event => updateEntry(event.target.value, true)} />
                    {!validAssistantJournalObservation(annotation) && <span role="alert">{t.invalid}</span>}
                  </label>
                )}
              </div>
            );
          })}
        </fieldset>
      )}
      {site && (
        <AssistantDeviceShare kind="journal" siteId={site.siteId} placeId={site.placeId} siteName={site.name}
          capture={capture} withdrawOnly={selection.selected.size === 0 || invalid} />
      )}
    </div>
  );
}

export function JournalShareSelection({ lang }: { lang: Language }) {
  const { user, loading } = useAuth();
  const [open, setOpen] = useState(false);
  const t = labels[lang];
  return (
    <details className="mx-3 mb-3 mt-2 rounded-xl border px-3 sm:mx-4" style={{ ...fieldStyle, background: 'var(--bg-1)' }}
      onToggle={event => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer py-3 text-sm font-semibold">{t.open}</summary>
      {open && !loading && <div className="pb-3">
        {user ? <JournalShareForm key={`${user.uid}:${lang}`} owner={user.uid} lang={lang} /> : <p className="text-sm">{t.signIn}</p>}
      </div>}
    </details>
  );
}
