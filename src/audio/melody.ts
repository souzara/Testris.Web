// Música original do jogo, composta para ele. 16 compassos de quatro tempos, que se repetem.
import type { Wave } from './sounds';

export interface MelodyNote {
  /** Início e duração, em tempos musicais. */
  readonly beat: number;
  readonly beats: number;
  readonly wave: Wave;
  readonly from: number;
  readonly to: number;
  readonly gain: number;
}

const BEATS_PER_BAR = 4;

/** Uma linha por compasso: nota e duração em tempos. `-` é silêncio. */
const LEAD = [
  'D5:.5 -:.5 A5:.5 -:.5 G5:.5 A5:.5 C6:1',
  'B5:1.5 G5:.5 D5:1 -:1',
  'D5:.5 -:.5 A5:.5 -:.5 G5:.5 F5:.5 E5:1',
  'G5:1.5 D5:.5 B4:1 -:1',
  'F5:.5 A5:.5 C6:1 A5:.5 F5:.5 A5:1',
  'G5:.5 E5:.5 G5:1 C5:1 E5:1',
  'D5:.75 G5:.75 B5:.5 A5:1 G5:1',
  'A5:2 -:.5 A4:.5 C5:.5 E5:.5',
  'D5:.5 -:.5 A5:.5 -:.5 C6:.5 A5:.5 D6:1',
  'B5:.75 D6:.75 B5:.5 G5:1 -:1',
  'F5:.75 A#5:.75 D6:.5 C6:1 A#5:1',
  'G5:.75 C6:.75 E6:.5 D6:1 C6:1',
  'A5:.5 C6:.5 F6:1 E6:.5 C6:.5 A5:1',
  'B5:.5 D6:.5 G5:1 A5:.5 B5:.5 D6:1',
  'E6:1.5 B5:.5 G5:.5 E5:.5 G5:1',
  'A5:1 C#6:1 E5:.5 G5:.5 A4:.5 C#5:.5',
];

/** Acorde de cada compasso, com a nota mais grave primeiro. */
const CHORDS = [
  'D F A', 'G B D', 'D F A', 'G B D', 'F A C', 'C E G', 'G B D', 'A C E',
  'D F A', 'G B D', 'A# D F', 'C E G', 'F A C', 'G B D', 'E G B', 'A C# E',
];

export const LOOP_BEATS = LEAD.length * BEATS_PER_BAR;

const SEMITONES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function frequency(name: string, octave: number): number {
  const semitone = SEMITONES.indexOf(name) + 12 * octave;
  // O lá da quarta oitava tem 440 Hz.
  return 440 * 2 ** ((semitone - (SEMITONES.indexOf('A') + 48)) / 12);
}

function pitched(
  beat: number,
  beats: number,
  wave: Wave,
  pitch: number,
  gain: number,
): MelodyNote {
  return { beat, beats, wave, from: pitch, to: pitch, gain };
}

function leadNotes(): MelodyNote[] {
  return LEAD.flatMap((bar, index) => {
    let beat = index * BEATS_PER_BAR;
    return bar.split(' ').flatMap((text) => {
      const [name, length] = text.split(':');
      const start = beat;
      beat += Number(length);
      return name === '-'
        ? []
        : [pitched(start, Number(length) * 0.85, 'square', frequency(name.slice(0, -1), Number(name.at(-1))), 0.16)];
    });
  });
}

function backingNotes(): MelodyNote[] {
  return CHORDS.flatMap((chord, index) => {
    const start = index * BEATS_PER_BAR;
    const names = chord.split(' ');
    const bass = [0, 0.75, 1.5, 2, 2.75, 3.5].map((beat, i) =>
      pitched(start + beat, 0.45, 'triangle', frequency(names[0], i % 3 === 2 ? 3 : 2), 0.42),
    );
    const arpeggio = Array.from({ length: 8 }, (_, i) =>
      pitched(start + i / 2, 0.42, 'square', frequency(names[i % 3], 4), 0.05),
    );
    const drums = Array.from({ length: BEATS_PER_BAR }, (_, i): MelodyNote[] => [
      i % 2 === 0
        ? { beat: start + i, beats: 0.25, wave: 'sine', from: 130, to: 45, gain: 0.5 }
        : { beat: start + i, beats: 0.2, wave: 'noise', from: 2200, to: 1200, gain: 0.16 },
      { beat: start + i + 0.5, beats: 0.08, wave: 'noise', from: 7000, to: 7000, gain: 0.07 },
    ]).flat();
    return [...bass, ...arpeggio, ...drums];
  });
}

/** Todas as notas de uma repetição, em ordem de início. */
export const MELODY: readonly MelodyNote[] = [...leadNotes(), ...backingNotes()].sort(
  (a, b) => a.beat - b.beat,
);

/** Tempos da amostra do volume da música. */
export const SAMPLE_BEATS = 4;
