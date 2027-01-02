import type { SoundName } from './cues';

export type Wave = 'sine' | 'square' | 'triangle' | 'sawtooth' | 'noise';

/** Um som simples. Tempos em segundos, a partir do início do efeito. */
export interface Tone {
  readonly wave: Wave;
  readonly at: number;
  readonly duration: number;
  /** Frequências do início e do fim, em Hz. No ruído, são as do filtro. */
  readonly from: number;
  readonly to: number;
  /** Volume, de 0 a 1. */
  readonly gain: number;
}

/** Notas em sequência, com o mesmo intervalo entre elas. */
function notes(wave: Wave, step: number, duration: number, gain: number, pitches: number[]): Tone[] {
  return pitches.map((pitch, i) => ({
    wave,
    at: i * step,
    duration,
    from: pitch,
    to: pitch,
    gain,
  }));
}

/** Efeitos sonoros do jogo, criados para ele. */
export const SOUNDS: Record<SoundName, readonly Tone[]> = {
  move: [{ wave: 'square', at: 0, duration: 0.03, from: 260, to: 220, gain: 0.3 }],
  rotate: [{ wave: 'triangle', at: 0, duration: 0.07, from: 420, to: 640, gain: 0.5 }],
  hold: [
    { wave: 'triangle', at: 0, duration: 0.07, from: 620, to: 620, gain: 0.3 },
    { wave: 'triangle', at: 0.06, duration: 0.1, from: 415, to: 415, gain: 0.3 },
  ],
  lock: [{ wave: 'triangle', at: 0, duration: 0.08, from: 190, to: 110, gain: 0.5 }],
  drop: [
    { wave: 'sine', at: 0, duration: 0.16, from: 170, to: 45, gain: 0.8 },
    { wave: 'noise', at: 0, duration: 0.07, from: 1800, to: 400, gain: 0.3 },
  ],
  clear: notes('square', 0.055, 0.12, 0.16, [587.3, 740, 880]),
  fourLines: [
    ...notes('square', 0.07, 0.2, 0.18, [440, 554.4, 659.3, 880, 1108.7]),
    { wave: 'sawtooth', at: 0.35, duration: 0.55, from: 1318.5, to: 1318.5, gain: 0.1 },
    { wave: 'triangle', at: 0.35, duration: 0.6, from: 220, to: 220, gain: 0.35 },
    { wave: 'noise', at: 0, duration: 0.5, from: 500, to: 6000, gain: 0.12 },
  ],
  spin: [
    { wave: 'sawtooth', at: 0, duration: 0.24, from: 220, to: 880, gain: 0.14 },
    ...notes('triangle', 0.08, 0.28, 0.3, [622.3, 932.3, 1244.5]).map((tone) => ({
      ...tone,
      at: tone.at + 0.16,
    })),
  ],
  spinMini: [
    { wave: 'triangle', at: 0, duration: 0.14, from: 330, to: 622, gain: 0.22 },
    { wave: 'triangle', at: 0.11, duration: 0.16, from: 932.3, to: 932.3, gain: 0.18 },
  ],
  levelUp: notes('triangle', 0.09, 0.2, 0.3, [784, 1046.5, 1318.5, 1568]).map((tone) => ({
    ...tone,
    at: tone.at + 0.12,
  })),
  gameOver: [
    ...notes('triangle', 0.2, 0.32, 0.4, [392, 329.6, 277.2]),
    { wave: 'sawtooth', at: 0.6, duration: 0.8, from: 220, to: 82, gain: 0.14 },
  ],
};

/** Amostra do volume dos efeitos. */
export const EFFECTS_SAMPLE: SoundName = 'clear';
