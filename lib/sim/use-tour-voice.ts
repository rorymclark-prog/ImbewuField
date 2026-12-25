'use client';

// Speaks one tour stop, a sentence at a time, and says when it is finished.
// Where there is no voice, or the voice never reports an end, a reading-time
// timer moves the tour on instead. Nothing here is saved to storage.

import { useEffect, useMemo, useRef, useState } from 'react';
import { getTtsMuted, isTtsSupported, speak, stopSpeaking } from '../tts';

export const sentencesOf = (text: string): string[] => text.split(/(?<=[.!?])\s+/).filter(Boolean);

/** Time to read a sentence aloud slowly. */
export const readingMs = (text: string) => Math.max(2000, (text.split(/\s+/).length / 2.4) * 1000);

export type VoiceState = 'checking' | 'ready' | 'none' | 'muted';

export function useTourVoice({ text, stopKey, playing, voiceOn, onDone }: {
  text: string; stopKey: string | null; playing: boolean; voiceOn: boolean; onDone(): void;
}) {
  const sentences = useMemo(() => sentencesOf(text), [text]);
  const [at, setAt] = useState({ key: stopKey, i: 0 });
  const [voice, setVoice] = useState<VoiceState>('checking');
  const sentence = at.key === stopKey ? Math.min(at.i, Math.max(0, sentences.length - 1)) : 0;
  const done = useRef(onDone);
  done.current = onDone;

  // Leaving or reloading the page must not leave the voice talking.
  useEffect(() => {
    window.addEventListener('pagehide', stopSpeaking);
    return () => { window.removeEventListener('pagehide', stopSpeaking); stopSpeaking(); };
  }, []);

  // A stop always starts at its first sentence, also when visited again.
  useEffect(() => { setAt({ key: stopKey, i: 0 }); }, [stopKey]);

  useEffect(() => {
    if (!isTtsSupported()) { setVoice('none'); return; }
    if (getTtsMuted()) { setVoice('muted'); return; }
    const synth = window.speechSynthesis;
    const look = () => setVoice(synth.getVoices().some(v => v.lang.toLowerCase().startsWith('en')) ? 'ready' : 'none');
    look();
    synth.addEventListener?.('voiceschanged', look);
    return () => synth.removeEventListener?.('voiceschanged', look);
  }, []);

  useEffect(() => {
    if (!playing || stopKey === null || !sentences.length) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const line = sentences[sentence];
    const wait = readingMs(line);
    const next = () => {
      if (!live) return;
      live = false;
      clearTimeout(timer);
      if (sentence < sentences.length - 1) setAt({ key: stopKey, i: sentence + 1 });
      // A short breath between stops.
      else timer = setTimeout(() => done.current(), 900);
    };
    if (voiceOn && voice === 'ready') {
      const began = Date.now();
      // Some browsers never fire the end event.
      timer = setTimeout(() => { stopSpeaking(); next(); }, wait * 2 + 4000);
      void speak(line, line, 'en').then(result => {
        if (!live) return;
        const spent = Date.now() - began;
        // An instant return means nothing was heard, so allow time to read it.
        if (result === 'unavailable' || spent < 600) { clearTimeout(timer); timer = setTimeout(next, Math.max(0, wait - spent)); }
        else next();
      });
    } else {
      timer = setTimeout(next, wait);
    }
    return () => { live = false; clearTimeout(timer); stopSpeaking(); };
  }, [playing, stopKey, sentence, sentences, voiceOn, voice]);

  return { sentences, sentence, voice, restart: () => setAt({ key: stopKey, i: 0 }) };
}
