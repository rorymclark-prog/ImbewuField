'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { X, Camera, Trash2, Loader2, HardDrive, AlertCircle } from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import { useAppLevel } from '@/lib/app-level';
import { resizeForStorage } from '@/lib/site-evidence';
import {
  JOURNAL_CATEGORIES,
  MAX_NOTES_LEN,
  MAX_PHOTOS_PER_ENTRY,
  MAX_TITLE_LEN,
  inspectJournalPhaseLink,
  isJournalDate,
  todayISODate,
  type JournalCategory,
  type JournalEntry,
  type JournalEntryInput,
} from '@/lib/field-journal';
import { getElementArt2 } from '@/lib/element-art-2';
import motion from './JournalMotion.module.css';
import garden from './GardenNotebook.module.css';
import { journalCategoryLabel } from './journal-labels';
import { useEscapeClose } from '@/lib/use-escape-close';
import { useDialogFocus } from '@/lib/use-dialog-focus';
import { farmMemoryText } from '@/lib/farm-memory-copy';
import JournalNurserySowingSummary from './JournalNurserySowingSummary';
import JournalNurseryProgressSummary from './JournalNurseryProgressSummary';
import JournalNurseryFieldPlantingSummary from './JournalNurseryFieldPlantingSummary';
import PhaseObservationContext from './PhaseObservationContext';
import type { PhaseJournalLink } from '@/lib/phase-journal-source';
import { journalDraftState, writeJournalDraft, type JournalDraftSnapshot } from '@/lib/journal-draft';
import type { PhaseObservationReference } from '@/lib/phase-work-review';

export interface BedOption {
  id: string;
  label: string;
}

export type JournalTaskContext = { title: string; bedLabel?: string; cropName: string };

interface Props {
  /** null = creating a new entry. */
  entry: JournalEntry | null;
  /** A plan is a prompt to write, never proof that the work happened. */
  initialDraft?: Partial<JournalEntryInput>;
  localDraft?: JournalDraftSnapshot;
  phaseLink?: PhaseJournalLink;
  phaseReference?: PhaseObservationReference;
  beds: BedOption[];
  crops: string[];
  onSave: (input: JournalEntryInput) => boolean;
  onDelete?: (id: string) => void;
  onClose: () => void;
  /** A save that failed to persist (e.g. storage full) — shown without closing the sheet. */
  error?: string | null;
  readOnly?: boolean;
  taskContext?: JournalTaskContext;
}

/* Bottom sheet, phone-first: 92dvh cap, 22px top radius, safe-area padding —
   the same chrome components/EvidenceSheet.tsx uses, so the journal does not
   introduce a second modal idiom. */
export default function JournalEntrySheet({ entry, initialDraft, localDraft, phaseLink, phaseReference, beds, crops, onSave, onDelete, onClose, error, readOnly = false, taskContext }: Props) {
  const { lang } = useLanguage();
  const isZulu = lang === 'zu';
  const ui = (english: string, zulu: string) => isZulu ? zulu : english;
  const simple = useAppLevel() === 'simple';
  // A restored empty value is a deliberate edit and must survive the task prefill.
  const prefill = localDraft?.entry ?? initialDraft;
  const [date, setDate] = useState(entry?.date ?? prefill?.date ?? (phaseLink ? '' : todayISODate()));
  const [title, setTitle] = useState(entry?.title ?? prefill?.title ?? '');
  const [notes, setNotes] = useState(entry?.notes ?? prefill?.notes ?? '');
  const [category, setCategory] = useState<JournalCategory>(entry?.category ?? prefill?.category ?? (phaseLink ? 'other' : 'planting'));
  const [bedId, setBedId] = useState<string>(entry?.bedId ?? prefill?.bedId ?? '');
  const [bedLabel, setBedLabel] = useState<string>(entry?.bedLabel ?? prefill?.bedLabel ?? '');
  const [cropName, setCropName] = useState<string>(entry?.cropName ?? prefill?.cropName ?? '');
  const [photos, setPhotos] = useState<string[]>(entry?.photos ?? prefill?.photos ?? []);
  const [draftStatus, setDraftStatus] = useState<'idle' | 'restored' | 'saved' | 'conflict' | 'unavailable'>(
    localDraft?.entry ? 'restored' : 'idle',
  );
  const draftFields = { date, title, notes, category, bedId, bedLabel, cropName, photos };
  const draftFingerprint = JSON.stringify(draftFields);
  const lastDraftFingerprint = useRef(draftFingerprint);

  useLayoutEffect(() => {
    if (!localDraft || lastDraftFingerprint.current === draftFingerprint) return;
    lastDraftFingerprint.current = draftFingerprint;
    const hasContent = Boolean(initialDraft || title.trim() || notes.trim() || photos.length || bedLabel.trim() || cropName.trim() || bedId);
    const result = writeJournalDraft(localDraft, hasContent ? draftFields : null);
    setDraftStatus(result === 'current' ? (hasContent ? 'saved' : 'idle') : result);
    // The fingerprint represents every field in the storage payload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftFingerprint, localDraft]);

  function discardLocalDraft() {
    if (!localDraft) return;
    const result = writeJournalDraft(localDraft, null);
    if (result === 'current') onClose();
    else setDraftStatus(result);
  }

  const detailsId = useId();
  const [detailsOpen, setDetailsOpen] = useState(Boolean(taskContext));
  const [busy, setBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLFormElement>(null);
  const savedPhase = entry && inspectJournalPhaseLink(entry);
  const phaseDated = Boolean(phaseLink) || savedPhase?.status === 'recorded';
  useDialogFocus(true, dialogRef, { initialFocus: taskContext ? 'container' : 'first' });
  // bug-12: two-tap delete, same pattern as app/records/page.tsx's SalesLedger — first tap
  // arms a confirm (reverting on its own after 3.5s), second tap within that window deletes.
  const [confirmDelete, setConfirmDelete] = useState(false);
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEscapeClose(true, onClose);

  useEffect(() => () => { if (confirmTimer.current) clearTimeout(confirmTimer.current); }, []);

  function requestDelete() {
    if (readOnly || !entry || !onDelete) return;
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
    if (confirmDelete) {
      setConfirmDelete(false);
      onDelete(entry.id);
      return;
    }
    setConfirmDelete(true);
    confirmTimer.current = setTimeout(() => setConfirmDelete(false), 3500);
  }

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setBusy(true);
    setPhotoError(null);
    const next = [...photos];
    for (const file of Array.from(files)) {
      if (next.length >= MAX_PHOTOS_PER_ENTRY) break;
      if (!file.type.startsWith('image/')) continue;
      try {
        // Always through resizeForStorage: a full-size phone photo would blow the
        // localStorage quota on the first entry and silently lose the farmer's notes.
        next.push(await resizeForStorage(file, 400));
      } catch {
        setPhotoError(ui('That photo could not be read. Try again.', 'Leso sithombe asikwazanga ukufundwa. Zama futhi.'));
      }
    }
    setPhotos(next);
    setBusy(false);
    if (fileRef.current) fileRef.current.value = '';
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (readOnly || !canSave) return;
    if (localDraft && journalDraftState(localDraft) === 'conflict') {
      setDraftStatus('conflict');
      return;
    }
    const bed = beds.find((b) => b.id === bedId);
    const saved = onSave({
      date,
      title: title.trim(),
      notes: notes.trim(),
      category,
      bedId: bedId || null,
      // An old observation keeps the name it had then; the picker changes both
      // fields explicitly when the farmer chooses a different bed.
      bedLabel: bedLabel.trim() || bed?.label || null,
      cropName: cropName.trim() || null,
      photos,
    });
    if (saved && localDraft) writeJournalDraft(localDraft, null);
  }

  const draftCopy = {
    restored: ui('Draft restored from this device', 'Okusalungiswa kubuyisiwe kule divayisi'),
    saved: ui('Draft saved on this device', 'Okusalungiswa kugcinwe kule divayisi'),
    conflict: ui('This draft changed in another tab. Copy your text, then close and reopen the editor.', 'Okusalungiswa kushintshwe kwenye ithebhu. Kopisha umbhalo wakho, uvale bese uvula umhleli futhi.'),
    unavailable: ui('Draft could not be saved on this device. Keep this editor open or copy your text.', 'Okusalungiswa akugcinwanga kule divayisi. Gcina umhleli evuliwe noma ukopishe umbhalo wakho.'),
  };
  const draftWarning = draftStatus === 'conflict' || draftStatus === 'unavailable';
  const canSave = (!phaseDated || isJournalDate(date)) && (phaseLink ? Boolean(notes.trim()) : Boolean(title.trim() || notes.trim()));
  const dateLabel = phaseDated ? ui('Observed on', 'Usuku lokubona') : ui('Date', 'Usuku');

  const entryDetails = (<>
    {/* Category — big tap targets, wraps on a phone. Collapsed in Simple: the note still
        saves with its default category ('planting', or the entry's own on edit) — hiding
        the picker never changes what gets stored. */}
    {!simple && (
      <div>
        <Label>{ui('What kind of note?', 'Lolu hlobo luni lwenothi?')}</Label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
          {JOURNAL_CATEGORIES.map((c) => {
            const on = c.key === category;
            return (
              <button
                key={c.key}
                type="button"
                onClick={() => setCategory(c.key)}
                aria-pressed={on}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  minHeight: 40, padding: '9px 12px', borderRadius: 11, cursor: 'pointer',
                  background: on ? c.tint : 'var(--bg-1)',
                  border: `1.5px solid ${on ? c.ink : 'var(--border)'}`,
                  color: on ? c.ink : 'var(--text-secondary)',
                  font: `${on ? 700 : 500} 13px/1 var(--font-sans), sans-serif`,
                }}
              >
                {getElementArt2(`journal_${c.key}`) ? (
                  <img className="produce-art" src={getElementArt2(`journal_${c.key}`)} alt="" aria-hidden style={{ width: 15, height: 15, objectFit: 'contain' }} />
                ) : (
                  <c.icon size={15} aria-hidden />
                )}
                {isZulu ? journalCategoryLabel(c.key) : c.label}
              </button>
            );
          })}
        </div>
      </div>
    )}

    {/* Date defaults to today (or the entry's own date on edit) whether or not this
        field is shown — Simple keeps that default instead of asking for it. */}
    {(!simple || initialDraft || phaseDated) && (
      <div>
        <Label>{dateLabel}</Label>
        <input className="focus-visible:ring-2 focus-visible:ring-[var(--gold)] focus-visible:ring-offset-1"
          type="date"
          aria-label={dateLabel}
          required={phaseDated}
          value={date}
          onChange={(e) => setDate(e.target.value)}
          style={inputStyle}
        />
      </div>
    )}

    <div>
      <Label>{ui('Title', 'Isihloko')}</Label>
      <input className="focus-visible:ring-2 focus-visible:ring-[var(--gold)] focus-visible:ring-offset-1"
        type="text"
        aria-label={ui('Title', 'Isihloko')}
        value={title}
        maxLength={MAX_TITLE_LEN}
        placeholder={ui('e.g. First chard cut from Bed 1', 'isib. Ukuvunwa kokuqala kwe-chard embhedeni 1')}
        onChange={(e) => setTitle(e.target.value)}
        style={inputStyle}
      />
    </div>

  </>);

  const entryTags = (<>
    {/* Bed/plot and crop — extra fields, left unlinked/blank by default in both modes,
        so collapsing them in Simple never changes what gets saved. */}
    {!phaseLink && (!simple || initialDraft) && (
      <div style={{ display: 'flex', gap: 10 }}>
        <div style={{ flex: 1 }}>
          <Label>{ui('Bed / plot', 'Umbhede / isiqephu')}</Label>
          {beds.length > 0 ? (
            <select className="focus-visible:ring-2 focus-visible:ring-[var(--gold)] focus-visible:ring-offset-1" aria-label={ui('Bed / plot', 'Umbhede / isiqephu')} value={bedId} onChange={(e) => {
              setBedId(e.target.value);
              setBedLabel(beds.find((bed) => bed.id === e.target.value)?.label ?? '');
            }} style={inputStyle}>
              <option value="">{ui('Not linked', 'Akuxhunyiwe')}</option>
              {bedId && !beds.some((bed) => bed.id === bedId) && <option value={bedId}>{bedLabel || bedId}</option>}
              {beds.map((b) => <option key={b.id} value={b.id}>{b.id === bedId && bedLabel && bedLabel !== b.label ? farmMemoryText(lang, 'renamedBed', { recorded: bedLabel, current: b.label }) : b.label}</option>)}
            </select>
          ) : (
            <input className="focus-visible:ring-2 focus-visible:ring-[var(--gold)] focus-visible:ring-offset-1"
              type="text"
              aria-label={ui('Bed / plot', 'Umbhede / isiqephu')}
              value={bedLabel}
              placeholder={ui('e.g. Bed 4', 'isib. Umbhede 4')}
              onChange={(e) => { setBedLabel(e.target.value); setBedId(''); }}
              style={inputStyle}
            />
          )}
        </div>
        <div style={{ flex: 1 }}>
          <Label>{ui('Crop', 'Isitshalo')}</Label>
          <input className="focus-visible:ring-2 focus-visible:ring-[var(--gold)] focus-visible:ring-offset-1"
            type="text"
            aria-label={ui('Crop', 'Isitshalo')}
            list="journal-crop-options"
            value={cropName}
            placeholder={ui('Optional', 'Akudingeki')}
            onChange={(e) => setCropName(e.target.value)}
            style={inputStyle}
          />
          <datalist id="journal-crop-options">
            {crops.map((c) => <option key={c} value={c} />)}
          </datalist>
        </div>
      </div>
    )}

  </>);

  const notesField = (
    <div>
      <Label>{ui('Notes', 'Amanothi')}</Label>
      <textarea className="focus-visible:ring-2 focus-visible:ring-[var(--gold)] focus-visible:ring-offset-1"
        aria-label={ui('Notes', 'Amanothi')}
        value={notes}
        rows={5}
        maxLength={MAX_NOTES_LEN}
        placeholder={ui('What did you see, what did you do, what happened after?', 'Uboneni, wenzeni, kwenzekeni ngemva kwalokho?')}
        onChange={(e) => setNotes(e.target.value)}
        style={{ ...inputStyle, minHeight: 110, resize: 'vertical', lineHeight: 1.5 }}
      />
    </div>
  );

  return (
    <div
      className={`fixed inset-0 z-50 flex items-end justify-center ${motion.overlay} ${taskContext ? garden.taskOverlay : ''}`}
      style={{ background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(3px)' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <form
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        data-task-entry={taskContext ? true : undefined}
        aria-label={entry ? ui('Edit journal entry', 'Hlela okubhaliwe kwejenali') : ui('New journal entry', 'Okusha kwejenali')}
        onSubmit={submit}
        className={`w-full max-w-md font-sans overflow-y-auto ${motion.sheet} ${taskContext ? garden.taskSheet : ''}`}
        style={{
          background: 'var(--bg-1)', borderRadius: '22px 22px 0 0',
          maxHeight: '92dvh',
          // Deep enough to clear BOTH the tab bar and components/SampleModeBanner.tsx,
          // which is fixed at bottom 60px with z-index 9999 and wraps to two lines on a
          // phone. Measured on a 375x812 viewport the banner covers y 658-752, and with
          // the old 20px padding the Save button landed at y 740 — completely hidden for
          // the whole of a sample-mode demo.
          paddingBottom: 'calc(160px + env(safe-area-inset-bottom))',
        }}
      >
        {/* Grab handle + header */}
        <div style={{ position: 'sticky', top: 0, background: 'var(--bg-1)', zIndex: 2, borderBottom: '1px solid var(--border)' }}>
          {taskContext ? (
            <div className={garden.editorHeader}>
              <div>
                <p className={garden.editorKicker}>{ui('New journal entry', 'Okusha kwejenali')}</p>
                <h2>{taskContext.title}</h2>
                <p>{[ui('Planned task', 'Umsebenzi ohleliwe'), taskContext.bedLabel, taskContext.cropName].filter(Boolean).join(' · ')}</p>
              </div>
              <button type="button" onClick={onClose} aria-label={ui('Close', 'Vala')}><X size={20} aria-hidden="true" /></button>
            </div>
          ) : <>
            <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 8 }}>
              <div style={{ width: 38, height: 4, borderRadius: 2, background: 'var(--border-strong)' }} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 20px 14px' }}>
              <div style={{ flex: 1 }}>
                <div style={{ font: '600 17px var(--font-display), Georgia, serif', color: 'var(--text-primary)' }}>
                  {entry ? ui('Edit journal entry', 'Hlela okubhaliwe kwejenali') : ui('New journal entry', 'Okusha kwejenali')}
                </div>
                <div style={{ font: '400 12px/1.4 var(--font-sans), sans-serif', color: 'var(--text-muted)', marginTop: 1 }}>
                  {ui('Date, weather, action and result — those four make a note useful later.', 'Usuku, isimo sezulu, okwenzile nomphumela — lokhu kusiza ukuthi inothi libe wusizo kamuva.')}
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={ui('Close', 'Vala')}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 8, minWidth: 44, minHeight: 44, color: 'var(--text-muted)' }}
              >
                <X size={20} />
              </button>
            </div>
          </>}
        </div>

        <div className={taskContext ? garden.editorFields : undefined} style={{ padding: '16px 20px 0', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {localDraft && (
            <div style={{ display: draftStatus === 'idle' ? 'contents' : 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8,
              padding: '4px 12px', borderRadius: 10, background: 'var(--bg-2)', color: 'var(--text-primary)' }}>
              <p role="status" lang={isZulu ? 'zu' : 'en'} style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8, position: draftStatus === 'idle' ? 'absolute' : 'static', fontSize: 14, lineHeight: 1.5 }}>
                {draftStatus !== 'idle' && <>{draftWarning ? <AlertCircle size={16} aria-hidden="true" /> : <HardDrive size={16} aria-hidden="true" />}{draftCopy[draftStatus]}</>}
              </p>
              {(draftStatus === 'restored' || draftStatus === 'saved') && (
                <button type="button" onClick={discardLocalDraft}
                  style={{ minHeight: 44, background: 'none', border: 0, color: 'var(--text-secondary)', textDecoration: 'underline', cursor: 'pointer' }}>
                  {ui('Discard draft', 'Lahla okusalungiswa')}
                </button>
              )}
            </div>
          )}
          {entry && <JournalNurserySowingSummary entry={entry} />}
          {entry && <JournalNurseryProgressSummary entry={entry} />}
          {entry && <JournalNurseryFieldPlantingSummary entry={entry} />}
          {phaseLink && <PhaseObservationContext link={phaseLink} />}
          {phaseReference && (phaseReference.isCurrent() ? (
            <details className="min-w-0 rounded-lg border border-[var(--border)] px-3 text-sm" lang="en">
              <summary className="min-h-11 cursor-pointer py-3 font-semibold">
                Compare with the saved observation from {phaseReference.observedOn}
              </summary>
              <div className="grid gap-2 pb-3 [overflow-wrap:anywhere]">
                {phaseReference.title && <p className="font-semibold">{phaseReference.title}</p>}
                <p className="whitespace-pre-wrap">{phaseReference.notes || 'No notes were saved for this observation.'}</p>
                <p>Repeat the recorded method where conditions are comparable. Use the earlier record as a baseline only if it describes conditions before the work.</p>
              </div>
            </details>
          ) : <p role="status" lang="en">The comparison record changed. Reopen it before saving this follow-up.</p>)}
          {savedPhase?.status === 'recorded' && <PhaseObservationContext link={savedPhase.link} recorded />}
          {initialDraft && !entry && (
            <p role="note" lang={isZulu ? 'zu' : 'en'} style={{ margin: 0, padding: 12, borderRadius: 12, background: 'var(--bg-2)', color: 'var(--text-secondary)', fontSize: 14, lineHeight: 1.5 }}>
              {farmMemoryText(lang, 'taskDraftNotice')}
            </p>
          )}
          {taskContext ? (<>
            {notesField}
            <div className={garden.taskDetails}>
              <button type="button" aria-expanded={detailsOpen} aria-controls={detailsId} onClick={() => setDetailsOpen(!detailsOpen)}>
                {ui('Entry details', 'Imininingwane yokubhaliwe')}
                <span aria-hidden="true">{detailsOpen ? '−' : '+'}</span>
              </button>
              <div id={detailsId} hidden={!detailsOpen}>
                {detailsOpen && <div className={garden.detailsFields}>{entryDetails}{entryTags}</div>}
              </div>
            </div>
          </>) : <>{entryDetails}{notesField}{entryTags}</>}

          {/* Photos */}
          {MAX_PHOTOS_PER_ENTRY > 0 && <div>
            <Label>{ui('Photos', 'Izithombe')} {photos.length > 0 ? `· ${photos.length}/${MAX_PHOTOS_PER_ENTRY}` : ''}</Label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {photos.map((src, i) => (
                <div key={`${i}-${src.slice(-12)}`} style={{ position: 'relative', width: 68, height: 68, borderRadius: 10, overflow: 'hidden', background: 'var(--bg-2)' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  <button
                    type="button"
                    aria-label={ui('Remove photo', 'Susa isithombe')}
                    onClick={() => setPhotos(photos.filter((_, idx) => idx !== i))}
                    style={{
                      position: 'absolute', top: 2, right: 2, width: 22, height: 22, borderRadius: 11,
                      background: 'rgba(0,0,0,0.55)', border: 'none', color: '#fff', cursor: 'pointer',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0,
                    }}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
              {photos.length < MAX_PHOTOS_PER_ENTRY && (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={busy || readOnly}
                  style={{
                    width: 68, height: 68, borderRadius: 10, cursor: 'pointer',
                    background: 'var(--bg-1)', border: '1.5px dashed var(--border)', color: 'var(--color-forest-700)',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3,
                    font: '600 12px/1 var(--font-sans), sans-serif',
                  }}
                >
                  {busy ? <Loader2 size={18} className="animate-spin" /> : <Camera size={18} />}
                  {busy ? '' : ui('Add', 'Engeza')}
                </button>
              )}
            </div>
            {photoError && (
              <div style={{ marginTop: 6, font: '500 12px/1.4 var(--font-sans), sans-serif', color: 'var(--orange)' }}>{photoError}</div>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => handleFiles(e.target.files)}
            />
          </div>}
        </div>

        {error && (
          <div role="alert" style={{
            margin: '16px 20px 0', padding: '10px 13px', borderRadius: 11,
            background: 'color-mix(in srgb, var(--gold) 14%, var(--bg-1))', border: '1px solid color-mix(in srgb, var(--gold) 30%, transparent)',
            font: '500 12.5px/1.45 var(--font-sans), sans-serif', color: 'var(--gold-dim)',
          }}>
            {error}
          </div>
        )}

        {/* Actions */}
        <div style={{ display: 'flex', gap: 10, padding: '20px 20px 4px' }}>
          {entry && onDelete && (
            <button
              type="button"
              onClick={requestDelete}
              aria-label={confirmDelete ? ui('Confirm delete', 'Qinisekisa ukususa') : ui('Delete', 'Susa')}
              style={confirmDelete ? {
                minHeight: 48, padding: '0 16px', borderRadius: 12, cursor: 'pointer',
                background: 'color-mix(in srgb, var(--orange) 12%, transparent)', border: '1.5px solid color-mix(in srgb, var(--orange) 40%, transparent)', color: 'var(--orange)',
                font: '700 14px/1 var(--font-sans), sans-serif', display: 'flex', alignItems: 'center', gap: 7,
              } : {
                minHeight: 48, padding: '0 16px', borderRadius: 12, cursor: 'pointer',
                background: 'var(--bg-1)', border: '1.5px solid color-mix(in srgb, var(--orange) 30%, transparent)', color: 'var(--orange)',
                font: '600 14px/1 var(--font-sans), sans-serif', display: 'flex', alignItems: 'center', gap: 7,
              }}
            >
              <Trash2 size={16} />
              {confirmDelete ? ui('Sure?', 'Uqinisekile?') : ui('Delete', 'Susa')}
            </button>
          )}
          <button
            type="submit"
            disabled={!canSave || busy || readOnly}
            style={{
              flex: 1, minHeight: 48, borderRadius: 12, border: 'none',
              cursor: canSave && !busy ? 'pointer' : 'not-allowed',
              background: canSave && !busy ? 'var(--color-forest-800)' : 'color-mix(in srgb, var(--color-forest-800) 25%, transparent)',
              color: 'var(--on-forest-800)', font: '700 15px/1 var(--font-sans), sans-serif',
            }}
          >
            {entry ? ui('Save changes', 'Gcina izinguquko') : ui('Save entry', 'Gcina okubhaliwe')}
          </button>
        </div>
      </form>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 46,
  background: 'var(--bg-1)',
  border: '1px solid var(--border)',
  borderRadius: 11,
  padding: '11px 12px',
  font: '400 15px/1.2 var(--font-sans), sans-serif',
  color: 'var(--text-primary)',
  outline: 'none',
};

function Label({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      font: '700 12px/1 var(--font-sans), sans-serif', letterSpacing: '0.1em',
      textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 8,
    }}>
      {children}
    </div>
  );
}
