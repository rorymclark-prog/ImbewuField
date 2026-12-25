'use client';

import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX, X } from 'lucide-react';
import type { SimTour, TourStop } from '@/lib/sim/types';
import type { VoiceState } from '@/lib/sim/use-tour-voice';
import { BasisTag } from './SimShared';
import styles from './Sim.module.css';

/** A stop's `missing` note: nothing when the words already say it, and no prefix on a whole statement. */
export function missingText(missing: string, say: string): string | null {
  if (say.includes(missing)) return null;
  if (/\breason\b/i.test(missing)) return 'The reason is not written in the design yet.';
  return /^No\b|come from|not (counted|recorded)/i.test(missing) ? missing : `Not known yet: ${missing}`;
}

function Sources({ stop }: { stop: TourStop }) {
  return <ul className={styles.facts}>
    {stop.facts.map(f => <li key={f.text}>{f.text} <BasisTag basis={f.basis} /><small>Source: {f.source}</small></li>)}
  </ul>;
}

/** The words on screen and the tour buttons. */
export function TourCaption({ tour, index, sentences, sentence, playing, finished, voiceOn, voice, onPlay, onPause, onBack, onNext, onVoice, onEnd }: {
  tour: SimTour; index: number; sentences: string[]; sentence: number; playing: boolean; finished: boolean; voiceOn: boolean; voice: VoiceState;
  onPlay(): void; onPause(): void; onBack(): void; onNext(): void; onVoice(): void; onEnd(): void;
}) {
  const stop = tour.stops[index];
  const missing = stop.missing ? missingText(stop.missing, stop.say) : null;
  const spoken = voiceOn && voice === 'ready';
  return <section className={styles.caption} aria-label="Guided tour" data-playing={playing}>
    <div className={styles.captionHead}>
      <h2 className={styles.h2}>{index + 1} of {tour.stops.length}: {stop.title}</h2>
      <span className={styles.tag} data-testid="voice-label">
        {spoken ? 'computer voice' : voice === 'none' ? 'no voice on this device' : voice === 'muted' ? 'voice is off in app settings' : 'voice off'}
      </span>
    </div>
    <p className={styles.words} data-testid="tour-words">
      {sentences.map((s, i) => <span key={`${stop.id}-${i}`} data-now={i === sentence ? '' : undefined}>{s} </span>)}
    </p>
    {missing && <p className={styles.missing}>{missing}</p>}
    <div className={styles.tourButtons}>
      <button type="button" className={styles.button} onClick={onBack} disabled={index === 0}><ChevronLeft size={18} aria-hidden="true" />Back</button>
      {playing
        ? <button type="button" autoFocus className={styles.primary} onClick={onPause}><Pause size={18} aria-hidden="true" />Pause</button>
        : <button type="button" className={styles.primary} onClick={onPlay}><Play size={18} aria-hidden="true" />{finished ? 'Start again' : 'Carry on'}</button>}
      <button type="button" className={styles.button} onClick={onNext} disabled={index === tour.stops.length - 1}>Next<ChevronRight size={18} aria-hidden="true" /></button>
      <button type="button" className={styles.button} onClick={onVoice} aria-pressed={voiceOn} disabled={voice === 'none' || voice === 'muted'}>
        {spoken ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}Voice
      </button>
      <button type="button" className={styles.button} onClick={onEnd}><X size={18} aria-hidden="true" />End</button>
    </div>
    {!playing && !finished && <p className={styles.small}>Paused. Turn the picture or use the controls, then carry on.</p>}
    {finished && <p className={styles.small} role="status">The tour is finished.</p>}
    <details className={styles.details} key={stop.id}>
      <summary>Where this comes from</summary>
      <Sources stop={stop} />
    </details>
  </section>;
}

export function TourStops({ tour, index, onGo, onScript }: { tour: SimTour; index: number | null; onGo(i: number): void; onScript(): void }) {
  return <section aria-label="Tour stops">
    <button type="button" className={styles.button} onClick={onScript}>Read all the words first</button>
    <ol className={styles.stops}>
      {tour.stops.map((s, i) => <li key={s.id}>
        <button type="button" className={styles.stop} aria-current={index === i ? 'step' : undefined} onClick={() => onGo(i)}>{i + 1}. {s.title}</button>
      </li>)}
    </ol>
  </section>;
}

/** Every word of the tour on one page, for the officer to read before playing it. */
export function TourScript({ tour, open, onClose }: { tour: SimTour; open: boolean; onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return <dialog ref={ref} className={styles.script} onClose={onClose} aria-labelledby="sim-script-title">
    <div className={styles.scriptHead}>
      <h2 id="sim-script-title" className={styles.h2}>All the words of the tour</h2>
      <button type="button" className={styles.button} onClick={onClose}><X size={18} aria-hidden="true" />Close</button>
    </div>
    <div className={styles.scriptBody} tabIndex={0}>
      {tour.stops.map((s, i) => <article key={s.id}>
        <h3>{i + 1}. {s.title}</h3>
        <p>{s.say}</p>
        {s.missing && missingText(s.missing, s.say) && <p className={styles.missing}>{missingText(s.missing, s.say)}</p>}
        <details className={styles.details}><summary>Where this comes from</summary><Sources stop={s} /></details>
      </article>)}
    </div>
  </dialog>;
}
