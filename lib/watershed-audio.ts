import type { WatershedToolId, WeatherMode } from './watershed-voxel';

const PENTATONIC_HZ = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];

export interface WatershedSoundEngine {
  isMuted: () => boolean;
  setMuted: (muted: boolean) => void;
  playTool: (tool: WatershedToolId, count?: number) => void;
  playWeather: (weather: WeatherMode) => void;
  playMilestone: () => void;
  dispose: () => void;
}

export function createWatershedAudio(): WatershedSoundEngine {
  let ctx: AudioContext | null = null;
  let muted = false;
  let stepCursor = 0;

  function ensureContext(): AudioContext | null {
    if (muted || typeof window === 'undefined') return null;
    if (!ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      ctx = new AudioCtor();
    }
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    return ctx;
  }

  function playTone(
    freq: number,
    type: OscillatorType,
    durationSec: number,
    gainPeak: number,
    delaySec = 0,
    filterHz?: number,
  ) {
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime + delaySec;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    if (filterHz) {
      const filter = audio.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterHz, now);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  return {
    isMuted: () => muted,
    setMuted: (next: boolean) => {
      muted = next;
    },
    playTool: (tool: WatershedToolId, count = 1) => {
      if (muted) return;
      const baseNote = PENTATONIC_HZ[stepCursor % PENTATONIC_HZ.length];
      stepCursor = (stepCursor + 1) % PENTATONIC_HZ.length;

      if (tool === 'swale' || tool === 'earth') {
        playTone(baseNote * 0.5, 'triangle', 0.14, 0.14, 0, 650);
        if (count > 2) {
          playTone(baseNote, 'sine', 0.16, 0.08, 0.045);
        }
      } else if (tool === 'gabion') {
        playTone(baseNote * 0.75, 'square', 0.09, 0.08, 0, 950);
        playTone(baseNote * 1.5, 'triangle', 0.13, 0.09, 0.02, 1800);
      } else if (tool === 'mulch') {
        playTone(baseNote, 'sine', 0.16, 0.07, 0, 1100);
        playTone(baseNote * 1.25, 'triangle', 0.15, 0.05, 0.03, 1400);
      } else {
        // Botanical marimba chime for windbreak / guild / banana / veggie
        playTone(baseNote, 'sine', 0.22, 0.11, 0);
        playTone(baseNote * 1.5, 'sine', 0.18, 0.05, 0.035);
      }
    },
    playWeather: (weather: WeatherMode) => {
      if (muted) return;
      if (weather === 'rain') {
        playTone(587.33, 'sine', 0.2, 0.07, 0);
        playTone(783.99, 'sine', 0.25, 0.06, 0.06);
      } else if (weather === 'frost') {
        playTone(880, 'sine', 0.35, 0.05, 0);
        playTone(1046.5, 'sine', 0.4, 0.04, 0.08);
      } else if (weather === 'wind') {
        playTone(220, 'triangle', 0.3, 0.06, 0, 420);
      } else {
        playTone(440, 'sine', 0.22, 0.06, 0);
      }
    },
    playMilestone: () => {
      if (muted) return;
      const chord = [261.63, 329.63, 392.0, 523.25];
      chord.forEach((hz, i) => {
        playTone(hz, 'sine', 0.55, 0.075, i * 0.06);
      });
    },
    dispose: () => {
      if (ctx) {
        void ctx.close().catch(() => undefined);
        ctx = null;
      }
    },
  };
}
