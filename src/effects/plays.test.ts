import { describe, expect, test } from 'vitest';
import type { GameEvent } from '../rules/events';
import type { Play } from '../rules/game';
import type { Piece } from '../rules/pieces';
import { MAX_PARTICLES } from './limits';
import { comboSize, effectsFor, intensityOf, playSize } from './plays';

type Case = Pick<Play, 'spin' | 'lines'>;
/** As jogadas de cada intensidade, da básica à 4. */
const BY_INTENSITY: Case[][] = [
  [1, 2, 3].map((lines) => ({ spin: 'none', lines })),
  [0, 1, 2].map((lines) => ({ spin: 'mini', lines })),
  [{ spin: 'full', lines: 0 }],
  [{ spin: 'none', lines: 4 }, { spin: 'full', lines: 1 }, { spin: 'full', lines: 2 }],
  [{ spin: 'full', lines: 3 }],
];
const size = (play: Case, difficultBonus = false) => playSize({ ...play, difficultBonus });
const values = ({ area, duration, particles }: { area: number; duration: number; particles: number }) =>
  [area, duration, particles];

describe('tabela de efeitos', () => {
  test('cada jogada tem a sua intensidade', () => {
    BY_INTENSITY.forEach((plays, intensity) =>
      plays.forEach((play) => expect(intensityOf(play), JSON.stringify(play)).toBe(intensity)),
    );
  });

  test('os valores são os da tabela aprovada', () => {
    const table = [...BY_INTENSITY[0], ...BY_INTENSITY.slice(1).map((plays) => plays[0])];
    expect(table.map((play) => [...values(size(play)), size(play).rings, size(play).shake])).toEqual([
      [16, 400, 16, 0, 0],
      [32, 550, 32, 0, 0],
      [48, 700, 48, 0, 0],
      [264, 750, 54, 1, 0],
      [336, 850, 80, 2, 0],
      [504, 1000, 110, 3, 6],
      [704, 1200, 110, 4, 8],
    ]);
  });

  test('de uma intensidade para a outra, algum valor cresce e nenhum diminui', () => {
    for (let i = 1; i < BY_INTENSITY.length; i++) {
      for (const smaller of BY_INTENSITY[i - 1]) {
        for (const bigger of BY_INTENSITY[i]) {
          const [before, after] = [values(size(smaller)), values(size(bigger))];
          after.forEach((value, k) => expect(value).toBeGreaterThanOrEqual(before[k]));
          expect(after).not.toEqual(before);
        }
      }
    }
  });

  test('a sequência difícil aumenta a área e a duração', () => {
    expect(values(size({ spin: 'mini', lines: 1 }, true))).toEqual([336, 950, 54]);
    expect(values(size({ spin: 'none', lines: 4 }, true))).toEqual([600, 1200, 110]);
    expect(values(size({ spin: 'full', lines: 3 }, true))).toEqual([816, 1400, 110]);
  });

  test('o combo cresce do 1 ao 5 e depois se mantém', () => {
    expect([1, 2, 3, 4, 5, 6, 12].map((combo) => values(comboSize(combo)))).toEqual([
      [9, 400, 4],
      [16, 400, 8],
      [25, 400, 12],
      [36, 400, 16],
      [49, 400, 20],
      [49, 400, 20],
      [49, 400, 20],
    ]);
  });

  test('a maior jogada possível cabe no limite, com o fundo e a derrubada', () => {
    expect(10 + 10 + size({ spin: 'full', lines: 3 }, true).particles + comboSize(5).particles).toBe(MAX_PARTICLES);
  });
});

describe('escolha dos efeitos', () => {
  const piece: Piece = { type: 'I', rotation: 'R', x: 7, y: 36 };
  const lock: GameEvent = { type: 'lock', piece, from: { ...piece, y: 20 }, dropped: true };
  const rows = [36, 37, 38, 39].map((row) => ({ row, cells: [] }));
  const four: GameEvent = {
    type: 'play',
    play: { spin: 'none', lines: 4, difficultBonus: false, repeated: false },
    rows,
    combo: 5,
  };

  test('quatro linhas com combo e nível têm um único efeito grande e um tremor', () => {
    const effects = effectsFor([lock, four, { type: 'levelUp', level: 3 }]);
    expect(effects.map(({ kind }) => kind)).toEqual(['lock', 'play', 'combo', 'levelUp']);
    expect(effects.filter((effect) => 'shake' in effect && effect.shake > 0)).toHaveLength(1);
    expect(effects[0]).toMatchObject({ rows: [36, 37, 38, 39] });
    expect(effects[1]).toMatchObject({ intensity: 3, spin: false, hard: false, piece });
    expect(effects[2]).toMatchObject({ combo: 5, particles: 20 });
  });

  test('sem combo, não há efeito de combo', () => {
    expect(effectsFor([lock, { ...four, combo: 0 }]).map(({ kind }) => kind)).toEqual(['lock', 'play']);
  });

  test('mover, girar, guardar, começar e perder não têm efeito de jogada', () => {
    const types = ['start', 'move', 'rotate', 'hold', 'gameOver'] as const;
    expect(effectsFor(types.map((type) => ({ type })))).toEqual([]);
  });
});
