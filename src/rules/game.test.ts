import { describe, expect, test } from 'vitest';
import { createBoard, type Board, type Cell } from './board';
import {
  advance,
  createGame,
  fallIntervalMs,
  hardDrop,
  MAX_LOCK_RESETS,
  movePiece,
  pauseGame,
  restartGame,
  resumeGame,
  rotatePiece,
  startGame,
  type GameState,
} from './game';
import { PIECE_TYPES, pieceBlocks, type Piece, type PieceType } from './pieces';

/** Sorteio que sempre devolve a mesma peça. */
const always = (type: PieceType) => () => (PIECE_TYPES.indexOf(type) + 0.5) / 7;
const randomO = always('O');

/** Linha cheia, menos nas colunas informadas. */
function rowWithGaps(...gaps: number[]): Cell[] {
  return Array.from({ length: 10 }, (_, x) => (gaps.includes(x) ? null : 'J'));
}

function boardWith(rows: Record<number, Cell[]>): Board {
  return createBoard().map((row, y) => rows[y] ?? row);
}

/** Partida em andamento com a peça em uma posição escolhida. */
function playing(piece: Piece, overrides: Partial<GameState> = {}): GameState {
  return { ...createGame(), status: 'playing', piece, lowestRow: piece.y + 1, ...overrides };
}

const flatT = (y: number, x = 3): Piece => ({ type: 'T', rotation: '0', x, y });
/** Apoiada no fundo. */
const RESTING_T = flatT(38);
/** I em pé na coluna 9, com a base na linha `y + 3`. */
const standingI = (y: number): Piece => ({ type: 'I', rotation: 'R', x: 7, y });

const run = (state: GameState, ms: number, soft = false) => advance(state, ms, soft, randomO);
const isLocked = (state: GameState) => state.board.some((row) => row.includes('T'));

describe('estados', () => {
  test('um jogo novo começa pronto, no nível 1 e zerado', () => {
    expect(createGame()).toMatchObject({
      status: 'ready',
      board: createBoard(),
      piece: null,
      score: 0,
      level: 1,
      lines: 0,
    });
  });

  test('ao começar, a peça nasce e desce uma linha na hora, sem pontuar', () => {
    const game = startGame(createGame(), always('T'));
    expect(game).toMatchObject({ status: 'playing', piece: flatT(19), score: 0 });
  });

  test('sem espaço para descer, a peça fica onde nasceu', () => {
    const board = boardWith({ 20: rowWithGaps(0) });
    const game = hardDrop(
      playing({ type: 'O', rotation: '0', x: -1, y: 30 }, { board }),
      always('T'),
    );
    expect(game.piece).toEqual(flatT(18));
  });

  test('cada operação só vale no seu estado', () => {
    const ready = createGame();
    const game = startGame(ready, randomO);
    const paused = pauseGame(game);
    expect(startGame(game, randomO)).toBe(game);
    expect(startGame(paused, randomO)).toBe(paused);
    expect(restartGame(game, randomO)).toBe(game);
    expect(restartGame(ready, randomO)).toBe(ready);
    expect(resumeGame(game)).toBe(game);
    for (const state of [ready, paused, { ...ready, status: 'gameOver' } as const]) {
      expect(pauseGame(state)).toBe(state);
      expect(movePiece(state, 'left')).toBe(state);
      expect(rotatePiece(state, 'right')).toBe(state);
      expect(hardDrop(state, randomO)).toBe(state);
      expect(run(state, 5000)).toBe(state);
    }
  });

  test('continuar preserva a queda, o ajuste restante e os reinícios', () => {
    const game = playing(RESTING_T, { lockElapsed: 300, lockResets: 7, fallProgress: 0.4 });
    const resumed = resumeGame(pauseGame(game));
    expect(resumed).toEqual(game);
    expect(isLocked(run(resumed, 199))).toBe(false);
    expect(isLocked(run(resumed, 200))).toBe(true);
  });

  test('reiniciar na pausa e jogar de novo após o fim começam do zero', () => {
    const used = { board: boardWith({ 39: rowWithGaps(0) }), score: 900, level: 3, lines: 25 };
    const fresh = startGame(createGame(), randomO);
    expect(restartGame(pauseGame(playing(flatT(25), used)), randomO)).toEqual(fresh);
    expect(startGame({ ...createGame(), ...used, status: 'gameOver' }, randomO)).toEqual(fresh);
  });
});

describe('queda', () => {
  test('o intervalo segue a fórmula e para de diminuir no nível 15', () => {
    expect(fallIntervalMs(1)).toBe(1000);
    expect(fallIntervalMs(2)).toBeCloseTo(793, 6);
    expect(fallIntervalMs(3)).toBeCloseTo(617.796, 6);
    expect(fallIntervalMs(14)).toBeGreaterThan(fallIntervalMs(15));
    expect(fallIntervalMs(15)).toBeCloseTo(1000 * 0.702 ** 14, 6);
    expect(fallIntervalMs(16)).toBe(fallIntervalMs(15));
    expect(fallIntervalMs(30)).toBe(fallIntervalMs(15));
  });

  test.each([60, 144])('a %i Hz, a peça desce uma linha exatamente em 1 s', (hz) => {
    let game = playing(flatT(25));
    for (let frame = 1; frame < hz; frame++) {
      game = run(game, 1000 / hz);
    }
    expect(game.piece).toEqual(flatT(25));
    expect(run(game, 1000 / hz).piece).toEqual(flatT(26));
  });

  test('um só avanço pode descer várias linhas', () => {
    expect(run(playing(flatT(25)), 3500)).toMatchObject({ piece: flatT(28), fallProgress: 0.5 });
  });

  test('um só avanço dá o mesmo resultado que vários, mesmo passando por fixações', () => {
    let steps = playing(flatT(25));
    for (let i = 0; i < 400; i++) {
      steps = run(steps, 62.5);
    }
    const once = run(playing(flatT(25)), 25000);
    expect(steps.board).toEqual(once.board);
    expect(steps.piece).toEqual(once.piece);
    expect(steps.fallProgress).toBeCloseTo(once.fallProgress, 6);
  });

  test('acelerar cai 20 vezes mais rápido e vale 1 ponto por linha', () => {
    expect(run(playing(flatT(25)), 49, true)).toMatchObject({ piece: flatT(25), score: 0 });
    expect(run(playing(flatT(25)), 150, true)).toMatchObject({ piece: flatT(28), score: 3 });
    expect(run(playing(flatT(25)), 3000).score).toBe(0);
  });

  test('ao acelerar no meio de uma linha, só o que falta fica mais rápido', () => {
    const half = run(playing(flatT(25)), 500);
    expect(run(half, 24, true).piece).toEqual(flatT(25));
    expect(run(half, 25, true).piece).toEqual(flatT(26));
  });
});

describe('movimento e rotação', () => {
  test('move para os lados até a parede', () => {
    const game = playing(flatT(25, 1));
    expect(movePiece(game, 'right').piece).toEqual(flatT(25, 2));
    const atWall = movePiece(game, 'left');
    expect(atWall.piece).toEqual(flatT(25, 0));
    expect(movePiece(atWall, 'left')).toBe(atWall);
  });

  test('gira nos dois sentidos e se afasta da parede quando preciso', () => {
    const game = playing(flatT(25));
    expect(rotatePiece(game, 'right').piece).toEqual({ ...flatT(25), rotation: 'R' });
    expect(rotatePiece(game, 'left').piece).toEqual({ ...flatT(25), rotation: 'L' });

    const atWall = playing({ type: 'T', rotation: 'R', x: -1, y: 25 });
    expect(rotatePiece(atWall, 'right').piece).toEqual({
      type: 'T',
      rotation: '2',
      x: 0,
      y: 25,
    });
  });

  test.each([
    [4, 30],
    [2, 30],
    [5, 30],
    [2, 31],
    [5, 28],
  ])('com as posições anteriores ocupadas, a peça I gira para a caixa em (%i, %i)', (x, y) => {
    const piece: Piece = { type: 'I', rotation: '0', x: 4, y: 30 };
    const target: Piece = { type: 'I', rotation: 'R', x, y };
    const free = new Set([...pieceBlocks(piece), ...pieceBlocks(target)].map(String));
    const board = createBoard().map((row, rowIndex) =>
      row.map((_, column) => (free.has(`${column},${rowIndex}`) ? null : 'O')),
    );
    expect(rotatePiece(playing(piece, { board }), 'right').piece).toEqual(target);
  });

  test('sem nenhuma posição livre, a peça não gira', () => {
    const well = Object.fromEntries(
      Array.from({ length: 20 }, (_, i) => [20 + i, rowWithGaps(9)]),
    );
    const game = playing(standingI(30), { board: boardWith(well) });
    expect(rotatePiece(game, 'right')).toBe(game);
    expect(rotatePiece(game, 'left')).toBe(game);
  });
});

describe('ajuste e fixação', () => {
  test('a peça apoiada se fixa após 500 ms e outra aparece', () => {
    expect(isLocked(run(playing(RESTING_T), 499))).toBe(false);
    const locked = run(playing(RESTING_T), 500);
    expect(locked.board[38][4]).toBe('T');
    expect(locked.board[39].slice(3, 6)).toEqual(['T', 'T', 'T']);
    expect(locked.piece).toEqual({ type: 'O', rotation: '0', x: 3, y: 19 });
  });

  test('a peça também se fixa apoiada em outra', () => {
    const board = boardWith({ 39: rowWithGaps(0) });
    expect(isLocked(run(playing(flatT(37), { board }), 500))).toBe(true);
  });

  test('mover ou girar a peça apoiada zera o tempo e gasta um reinício', () => {
    const game = playing(RESTING_T, { lockElapsed: 400 });
    expect(movePiece(game, 'left')).toMatchObject({ lockElapsed: 0, lockResets: 1 });
    expect(rotatePiece(game, 'right')).toMatchObject({ lockElapsed: 0, lockResets: 1 });
    const o = playing({ type: 'O', rotation: '0', x: 3, y: 38 }, { lockElapsed: 400 });
    expect(rotatePiece(o, 'right')).toMatchObject({ lockElapsed: 0, lockResets: 1 });
  });

  test('ação que não coube ou com a peça no ar não gasta reinício', () => {
    const atWall = playing(flatT(38, 0), { lockElapsed: 400 });
    expect(movePiece(atWall, 'left')).toBe(atWall);
    expect(movePiece(playing(flatT(25)), 'left').lockResets).toBe(0);
  });

  test('o 15º reinício zera o tempo; do 16º em diante a peça se move, mas se fixa', () => {
    let game = playing(RESTING_T);
    for (let i = 0; i < MAX_LOCK_RESETS; i++) {
      game = movePiece(run(game, 400), i % 2 === 0 ? 'left' : 'right');
    }
    expect(game).toMatchObject({ lockElapsed: 0, lockResets: 15 });

    game = movePiece(run(game, 400), 'right');
    expect(game).toMatchObject({ piece: RESTING_T, lockElapsed: 400, lockResets: 15 });
    expect(isLocked(run(game, 99))).toBe(false);
    expect(isLocked(run(game, 100))).toBe(true);
  });

  test('com os reinícios esgotados, o tempo corre no ar e a peça se fixa ao tocar algo', () => {
    // No ar, uma linha acima do fundo, que ela já havia alcançado.
    const game = playing(flatT(37), { lowestRow: 39, lockResets: 15, lockElapsed: 100 });
    const falling = run(game, 999);
    expect(isLocked(falling)).toBe(false);
    expect(falling.lockElapsed).toBe(1099);
    expect(isLocked(run(falling, 1))).toBe(true);
  });

  test('chegar a uma linha mais baixa que todas as anteriores zera os reinícios', () => {
    const exhausted = { lockResets: 15, lockElapsed: 300 };
    expect(run(playing(flatT(30), exhausted), 1000)).toMatchObject({
      piece: flatT(31),
      lowestRow: 32,
      lockResets: 0,
      lockElapsed: 0,
    });
    // A rotação leva o bloco inferior para uma linha abaixo.
    expect(rotatePiece(playing(flatT(30), exhausted), 'right')).toMatchObject({
      lowestRow: 32,
      lockResets: 0,
      lockElapsed: 0,
    });
    // Voltar a uma linha já alcançada não zera.
    expect(run(playing(flatT(30), { ...exhausted, lowestRow: 32 }), 1000).lockResets).toBe(15);
  });

  test('derrubar fixa na hora e vale 2 pontos por linha', () => {
    const game = hardDrop(playing(flatT(25)), randomO);
    expect(game.board[39].slice(3, 6)).toEqual(['T', 'T', 'T']);
    expect(game.score).toBe(26);
    expect(game.piece?.type).toBe('O');
  });
});

describe('linhas, pontos e níveis', () => {
  const lastRows = (count: number) =>
    boardWith(
      Object.fromEntries(Array.from({ length: count }, (_, i) => [39 - i, rowWithGaps(9)])),
    );

  test.each([
    [1, 100],
    [2, 300],
    [3, 500],
    [4, 800],
  ])('%i linha(s) valem %i pontos × nível', (count, points) => {
    const board = lastRows(count);
    expect(run(playing(standingI(36), { board }), 500)).toMatchObject({
      score: points,
      lines: count,
      level: 1,
    });
    expect(run(playing(standingI(36), { board, level: 3, lines: 20 }), 500).score).toBe(points * 3);
  });

  test('com 8 linhas, completar 4 leva ao nível 2 e pontua pelo nível 1', () => {
    const game = run(playing(standingI(36), { board: lastRows(4), lines: 8 }), 500);
    expect(game).toMatchObject({ lines: 12, level: 2, score: 800 });
    expect(game.board).toEqual(createBoard());
  });

  test('o nível e os pontos continuam subindo depois do nível 15', () => {
    const game = run(
      playing(standingI(36), { board: lastRows(1), lines: 159, level: 16 }),
      500,
    );
    expect(game).toMatchObject({ lines: 160, level: 17, score: 1600 });
  });
});

describe('fim da partida', () => {
  test('termina quando a nova peça não cabe', () => {
    const board = boardWith({ 19: rowWithGaps(0) });
    const game = hardDrop(playing(flatT(37), { board }), randomO);
    expect(game).toMatchObject({ status: 'gameOver', piece: null });
  });

  test('termina quando a peça se fixa inteira acima da área visível', () => {
    const board = boardWith({ 20: rowWithGaps(9) });
    const game = run(playing(flatT(18, 0), { board }), 500);
    expect(game).toMatchObject({ status: 'gameOver', piece: null });
    expect(game.board[19].slice(0, 3)).toEqual(['T', 'T', 'T']);
  });

  test('continua quando parte da peça fica na área visível', () => {
    const board = boardWith({ 21: rowWithGaps(9) });
    const game = run(playing(flatT(19, 0), { board }), 500);
    expect(game.status).toBe('playing');
    expect(game.board[19][1]).toBe('T');
  });
});
