import { describe, expect, test } from 'vitest';
import { createBoard, type Cell } from '../rules/board';
import type { GameEvent } from '../rules/events';
import { createGame, type GameState, type Play } from '../rules/game';
import type { Piece } from '../rules/pieces';
import { EffectsEngine, type EffectsView, type TimedEffect } from './engine';
import { MAX_EFFECT_PARTICLES } from './limits';

const PIECE: Piece = { type: 'I', rotation: 'R', x: 7, y: 36 };
const VIEW: EffectsView = {
  combo: () => [14, 2],
  screen: () => ({ left: -10, top: -1, width: 40, height: 22 }),
};
const game = (overrides: Partial<GameState> = {}): GameState => ({
  ...createGame(),
  status: 'playing',
  board: createBoard(),
  piece: { type: 'T', rotation: '0', x: 3, y: 19 },
  pieceCount: 1,
  ...overrides,
});

const lock: GameEvent = { type: 'lock', piece: PIECE, from: PIECE, dropped: true };
const cells = Array<Cell>(10).fill('J');
function played(lines: number, play: Partial<Play> = {}, combo = 0): GameEvent[] {
  return [
    lock,
    {
      type: 'play',
      play: { spin: 'none', lines, difficultBonus: false, repeated: false, ...play },
      rows: Array.from({ length: lines }, (_, i) => ({ row: 39 - i, cells })),
      combo,
    },
  ];
}

function playing(reduced = false): EffectsEngine {
  const engine = new EffectsEngine(reduced);
  engine.sync(game());
  return engine;
}
const handle = (engine: EffectsEngine, events: GameEvent[], place: number | null = null) =>
  engine.handle(events, VIEW, place);
const ofKind = <K extends TimedEffect['kind']>(engine: EffectsEngine, kind: K) =>
  engine.timed.filter((effect): effect is TimedEffect & { kind: K } => effect.kind === kind);
/** Avança em quadros de 10 ms. */
const run = (engine: EffectsEngine, ms: number) => {
  for (let time = 0; time < ms; time += 10) {
    engine.advance(10);
  }
};

describe('relógio', () => {
  test('a pausa congela os efeitos e o fundo, que seguem de onde pararam', () => {
    const engine = playing();
    handle(engine, played(4));
    run(engine, 200);
    const shot = () =>
      JSON.stringify([engine.particles, engine.timed, engine.backdrop, engine.shake, engine.border, engine.pose]);
    engine.sync(game({ status: 'paused' }));
    const before = shot();
    run(engine, 5000);
    expect(shot()).toBe(before);
    expect(engine.boardMoving).toBe(false);
    engine.sync(game());
    run(engine, 790);
    expect(engine.border).not.toBeNull();
    run(engine, 20);
    expect(engine.border).toBeNull();
  });

  test('os efeitos duram o tempo da tabela e depois somem', () => {
    const engine = playing();
    handle(engine, played(4, { difficultBonus: true }, 5));
    run(engine, 1190);
    expect(engine.particles.length).toBe(110);
    run(engine, 10);
    expect(engine.particles).toEqual([]);
    expect(engine.timed).toEqual([]);
  });

  test('no fim de jogo, os efeitos terminam e as linhas perdem a cor em 0,7 s', () => {
    const engine = playing();
    handle(engine, [...played(3), { type: 'gameOver' }]);
    engine.sync(game({ status: 'gameOver', piece: null }));
    expect(engine.greyRows).toBe(0);
    expect(engine.boardMoving).toBe(true);
    run(engine, 350);
    expect(engine.greyRows).toBe(10);
    run(engine, 350);
    expect(engine.greyRows).toBe(20);
    expect(engine.boardMoving).toBe(false);
  });
});

describe('reinício', () => {
  test('remove os efeitos e mantém o fundo', () => {
    const engine = playing();
    handle(engine, played(4, {}, 3));
    run(engine, 100);
    const backdrop = JSON.stringify(engine.backdrop);
    handle(engine, [{ type: 'start' }]);
    expect([engine.timed, engine.particles, engine.border, engine.shake]).toEqual([[], [], null, [0, 0]]);
    expect(engine.scaleOf('combo')).toBe(1);
    expect(JSON.stringify(engine.backdrop)).toBe(backdrop);
  });

  test('não libera um quarto clarão', () => {
    const engine = playing();
    const bright: boolean[] = [];
    for (let i = 0; i < 5; i++) {
      handle(engine, [{ type: 'start' }, ...played(1)]);
      bright.push(ofKind(engine, 'beam')[0].bright);
      run(engine, 100);
    }
    expect(bright).toEqual([true, true, true, false, false]);
  });
});

describe('jogadas', () => {
  test('quatro linhas com combo e nível: um tremor, três ondas da jogada e uma do nível', () => {
    const engine = playing();
    handle(engine, [...played(4, {}, 5), { type: 'levelUp', level: 2 }]);
    expect(ofKind(engine, 'beam').map(({ row }) => row)).toEqual([19, 18, 17, 16]);
    expect(ofKind(engine, 'ring').map(({ color }) => color)).toEqual(['accent', 'accent', 'accent', 'gold']);
    expect(engine.particles).toHaveLength(130);
    run(engine, 30);
    expect(Math.hypot(...engine.shake)).toBeGreaterThan(0);
    expect(Math.hypot(...engine.shake)).toBeLessThanOrEqual(6 * Math.SQRT2);
    expect(engine.scaleOf('level')).toBeGreaterThan(1);
    run(engine, 300);
    expect(engine.shake).toEqual([0, 0]);
  });

  test('os fragmentos têm a cor dos blocos que saíram', () => {
    const engine = playing();
    handle(engine, played(2));
    expect(new Set(engine.particles.map(({ color }) => color))).toEqual(new Set(['J']));
  });

  test('grandes jogadas seguidas nunca passam do limite de partículas', () => {
    const engine = playing();
    const drop: GameEvent = { ...lock, from: { ...PIECE, y: 20 } };
    for (let i = 0; i < 30; i++) {
      handle(engine, [drop, ...played(4, i % 2 ? { spin: 'full', lines: 3 } : {}, i)]);
      expect(engine.particles.length).toBeLessThanOrEqual(MAX_EFFECT_PARTICLES);
      run(engine, 60);
    }
    handle(engine, [{ type: 'gameOver' }], 1);
    expect(engine.particles).toHaveLength(MAX_EFFECT_PARTICLES);
  });

  test('o contorno ao fixar desce com os blocos que ficaram', () => {
    const engine = playing();
    const events = played(2);
    handle(engine, events);
    expect(ofKind(engine, 'landed')[0].cells).toEqual([[9, 18], [9, 19]]);
  });

  test('derrubar deixa rastro e faíscas, e fixar só o contorno', () => {
    const engine = playing();
    handle(engine, [{ ...lock, from: { ...PIECE, y: 30 } }]);
    expect(ofKind(engine, 'trail')).toMatchObject([{ column: 9, from: 10, to: 16, color: 'I' }]);
    expect(engine.particles).toHaveLength(10);
    const other = playing();
    handle(other, [lock]);
    expect(other.timed.map(({ kind }) => kind)).toEqual(['landed']);
    expect(other.particles).toEqual([]);
  });
});

describe('peça, pontos e título', () => {
  test('a peça desliza até a posição em cerca de 0,1 s, e uma nova aparece no lugar', () => {
    const engine = playing();
    const piece = { ...game().piece!, x: 4 };
    engine.sync(game({ piece }));
    expect(engine.pose.x).toBe(3);
    run(engine, 50);
    expect(engine.pose.x).toBeGreaterThan(3.5);
    run(engine, 80);
    expect(engine.pose).toEqual({ x: 4, y: 19 });
    engine.sync(game({ pieceCount: 2, piece: { ...piece, x: 0 } }));
    expect(engine.pose.x).toBe(0);
  });

  test('os pontos sobem por 0,3 s e terminam no valor exato, mesmo somando no meio', () => {
    const engine = playing();
    engine.sync(game({ score: 1000 }));
    run(engine, 100);
    const middle = engine.shownScore;
    expect(middle).toBeGreaterThan(0);
    expect(middle).toBeLessThan(1000);
    engine.sync(game({ score: 1237 }));
    expect(engine.shownScore).toBe(middle);
    run(engine, 300);
    expect(engine.shownScore).toBe(1237);
    engine.sync(game({ score: 0 }));
    expect(engine.shownScore).toBe(0);
  });

  test('o título termina de cair em 0,9 s e cai de novo ao voltar do fim', () => {
    const engine = new EffectsEngine(false);
    expect(engine.letterOffset(0)).toBe(-6);
    run(engine, 890);
    expect(engine.titleMoving).toBe(true);
    run(engine, 10);
    expect(engine.titleMoving).toBe(false);
    expect([0, 3, 6].map((i) => engine.letterOffset(i)).every((offset) => offset === 0)).toBe(true);
    engine.showStart();
    expect(engine.titleMoving).toBe(true);
  });
});

describe('movimento reduzido', () => {
  test('ligado no meio de um efeito, remove tudo e mantém o destaque da borda', () => {
    const engine = playing();
    handle(engine, played(4, { difficultBonus: true }, 4));
    engine.sync(game({ score: 1200, piece: { ...game().piece!, x: 6 } }));
    run(engine, 50);
    engine.setReduced(true);
    expect([engine.timed, engine.particles, engine.shake]).toEqual([[], [], [0, 0]]);
    expect(engine.border).toMatchObject({ color: 'gold', width: 5, hard: true });
    expect(engine.shownScore).toBe(1200);
    expect(engine.pose.x).toBe(6);
    expect([...engine.light]).toEqual([['accent', 1]]);
  });

  test('as jogadas mudam só a borda, e o resto vai direto ao estado final', () => {
    const engine = playing(true);
    const backdrop = JSON.stringify(engine.backdrop);
    handle(engine, [...played(3, { spin: 'full' }, 2), { type: 'levelUp', level: 2 }, { type: 'gameOver' }], 1);
    engine.sync(game({ status: 'gameOver', piece: null, score: 500 }));
    expect([engine.timed, engine.particles]).toEqual([[], []]);
    expect(engine.border).toMatchObject({ color: 'spin', width: 6 });
    expect([engine.greyRows, engine.shownScore, engine.starAngle, engine.panelOpacity]).toEqual([20, 500, 0, 1]);
    expect(engine.notice).toEqual({ offset: 0, opacity: 1 });
    run(engine, 1300);
    expect(engine.border).toBeNull();
    expect(JSON.stringify(engine.backdrop)).toBe(backdrop);
    expect(engine.letterOffset(6)).toBeCloseTo(0);
  });
});
