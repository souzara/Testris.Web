import { describe, expect, test } from 'vitest';
import { LOOP_BEATS, MELODY, type MelodyNote } from './melody';
import { beatSeconds, Sequencer, type ScheduledNote } from './sequencer';

const FRAME = 1 / 60;
const note = (beat: number): MelodyNote => ({ beat, beats: 0.5, wave: 'square', from: 440, to: 440, gain: 0.1 });

/** Toca quadro a quadro, com 200 ms de antecedência, e devolve as notas entregues. */
function run(
  sequencer: Sequencer,
  from: number,
  to: number,
  level: number | ((time: number) => number) = 1,
): ScheduledNote[] {
  const notes: ScheduledNote[] = [];
  for (let time = from; time < to; time += FRAME) {
    notes.push(...sequencer.take(time, time + 0.2, typeof level === 'number' ? level : level(time)));
  }
  return notes;
}

describe('ritmo', () => {
  test('acelera a cada nível até o 15 e depois se mantém', () => {
    for (let level = 2; level <= 15; level++) {
      expect(beatSeconds(level)).toBeLessThan(beatSeconds(level - 1));
    }
    expect(beatSeconds(16)).toBe(beatSeconds(15));
    expect(beatSeconds(40)).toBe(beatSeconds(15));
  });
});

describe('melodia', () => {
  test('cada compasso fecha em quatro tempos, e nenhuma nota passa do fim', () => {
    expect(LOOP_BEATS).toBe(64);
    expect(MELODY[0].beat).toBe(0);
    for (const { beat, beats, from, to } of MELODY) {
      expect(beat + beats).toBeLessThanOrEqual(LOOP_BEATS);
      expect(Number.isFinite(from) && Number.isFinite(to) && from > 0).toBe(true);
    }
    // O último som da melodia começa no último meio tempo: não há silêncio antes da emenda.
    expect(MELODY.at(-1)!.beat).toBe(LOOP_BEATS - 0.5);
  });
});

describe('repetição', () => {
  test('a primeira nota de cada repetição começa no instante previsto, sem nota a mais nem a menos', () => {
    const sequencer = new Sequencer(MELODY, LOOP_BEATS);
    sequencer.start(5, 0, 1);
    const loop = LOOP_BEATS * beatSeconds(1);
    const notes = run(sequencer, 5, 5 + 3 * loop - 0.25).map(({ time }) => time);
    const expected = [0, 1, 2].flatMap((i) =>
      MELODY.map(({ beat }) => 5 + i * loop + beat * beatSeconds(1)),
    );
    expect(notes).toHaveLength(expected.length);
    notes.forEach((time, i) => expect(time).toBeCloseTo(expected[i], 6));
  });
});

describe('mudança de nível', () => {
  test('vale do fim do trecho agendado em diante, sem recomeçar nem repetir notas', () => {
    const sequencer = new Sequencer(Array.from({ length: 64 }, (_, i) => note(i)), 64);
    sequencer.start(0, 0, 1);
    const notes = run(sequencer, 0, 20, (time) => (time < 5 ? 1 : 15));
    expect(notes.map(({ beat }) => beat)).toEqual(notes.map((_, i) => i % 64));
    const gaps = notes.slice(1).map(({ time }, i) => time - notes[i].time);
    expect(gaps[0]).toBeCloseTo(beatSeconds(1));
    expect(gaps.at(-1)).toBeCloseTo(beatSeconds(15));
    gaps.forEach((gap) => {
      expect(gap).toBeLessThanOrEqual(beatSeconds(1) + 1e-9);
      expect(gap).toBeGreaterThanOrEqual(beatSeconds(15) - 1e-9);
    });
  });

  test('a posição continua certa logo depois da mudança', () => {
    const sequencer = new Sequencer([note(0)], 64);
    sequencer.start(0, 0, 1);
    sequencer.take(0, 1, 1);
    sequencer.take(0.9, 1.1, 15);
    expect(sequencer.positionAt(0.9)).toBeCloseTo(0.9 / beatSeconds(1));
    expect(sequencer.positionAt(3)).toBeCloseTo(1 / beatSeconds(1) + 2 / beatSeconds(15));
  });
});

describe('pausa e atraso', () => {
  test('continua do ponto em que parou, sem repetir nem pular notas', () => {
    const sequencer = new Sequencer(Array.from({ length: 64 }, (_, i) => note(i)), 64);
    sequencer.start(0, 0, 3);
    const before = run(sequencer, 0, 10, 3);
    const position = sequencer.positionAt(10);
    sequencer.start(50, position, 3);
    const after = run(sequencer, 50, 55, 3);
    expect(after[0].beat).toBe(Math.ceil(position));
    expect(after[0].time).toBeCloseTo(50 + (Math.ceil(position) - position) * beatSeconds(3));
    // As notas agendadas depois da pausa são canceladas pelo motor e tocam de novo aqui.
    expect(before.filter(({ time }) => time <= 10).at(-1)!.beat).toBe(after[0].beat - 1);
  });

  test('um quadro atrasado pula as notas vencidas e mantém o ritmo', () => {
    const sequencer = new Sequencer(Array.from({ length: 64 }, (_, i) => note(i)), 64);
    sequencer.start(0, 0, 1);
    run(sequencer, 0, 1);
    const notes = run(sequencer, 4, 6);
    expect(notes[0].time).toBeGreaterThanOrEqual(4);
    expect(notes[0].time).toBeCloseTo(notes[0].beat * beatSeconds(1));
  });
});
