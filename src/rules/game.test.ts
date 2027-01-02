import { describe, expect, test } from 'vitest';
import { createBoard, HIDDEN_ROWS, type Board, type Cell } from './board';
import {
  advance,
  createGame,
  dropPosition,
  fallIntervalMs,
  hardDrop,
  holdPiece,
  LOCK_DELAY_MS,
  MAX_LOCK_RESETS,
  movePiece,
  NEXT_COUNT,
  pauseGame,
  restartGame,
  resumeGame,
  rotatePiece,
  startGame,
  visiblePlay,
  type GameState,
} from './game';
import { PIECE_TYPES, pieceBlocks, type Piece, type PieceType } from './pieces';

/** Sorteio que começa cada grupo pela peça dada. */
const startingWith = (type: PieceType) => () => (PIECE_TYPES.indexOf(type) + 0.5) / 7;
const randomO = startingWith('O');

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
    const game = startGame(createGame(), startingWith('T'));
    expect(game).toMatchObject({ status: 'playing', piece: flatT(19), score: 0 });
  });

  test('sem espaço para descer, a peça fica onde nasceu', () => {
    const board = boardWith({ 20: rowWithGaps(0) });
    const game = hardDrop(
      playing({ type: 'O', rotation: '0', x: -1, y: 30 }, { board }),
      startingWith('T'),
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
      expect(holdPiece(state, randomO)).toBe(state);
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
    const used: Partial<GameState> = {
      board: boardWith({ 39: rowWithGaps(0) }),
      score: 900,
      level: 3,
      lines: 25,
      queue: ['I', 'I', 'I', 'I', 'I'],
      held: 'S',
      holdUsed: true,
      rotationKick: 2,
      clearStreak: 4,
      difficultStreak: true,
      lastPlay: { spin: 'none', lines: 4, difficultBonus: true, repeated: true },
      playElapsed: 700,
    };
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

/** Sorteio repetível, para percorrer várias ordens. */
function seeded(seed: number) {
  let value = seed;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

const LONG_QUEUE: PieceType[] = ['L', 'S', 'Z', 'J', 'I', 'O', 'T', 'L', 'S', 'Z'];

describe('próximas peças', () => {
  test('entram na ordem mostrada, em grupos completos desde a primeira', () => {
    const random = seeded(742);
    let game = startGame(createGame(), random);
    const entered: PieceType[] = [];
    for (let i = 0; i < 70; i++) {
      expect(game.queue.length).toBeGreaterThanOrEqual(NEXT_COUNT);
      entered.push(game.piece!.type);
      const shown = game.queue.slice(0, NEXT_COUNT);
      // O tabuleiro volta a ficar vazio para a partida não terminar.
      game = { ...hardDrop(game, random), board: createBoard() };
      expect([game.piece!.type, ...game.queue].slice(0, NEXT_COUNT)).toEqual(shown);
    }
    for (let i = 0; i < 70; i += 7) {
      expect(new Set(entered.slice(i, i + 7)).size).toBe(7);
    }
  });

  test('a peça que não coube continua no topo da fila', () => {
    const board = boardWith({ 19: rowWithGaps(0) });
    const game = hardDrop(playing(flatT(37), { board, queue: LONG_QUEUE }), randomO);
    expect(game).toMatchObject({ status: 'gameOver', queue: LONG_QUEUE });
  });
});

describe('posição de queda', () => {
  const board = boardWith({ 39: rowWithGaps(0), 38: rowWithGaps(0, 1, 2, 3, 4, 5) });

  test.each<[string, (state: GameState) => GameState]>([
    ['sem mover', (state) => state],
    ['depois de mover', (state) => movePiece(movePiece(state, 'right'), 'right')],
    ['depois de girar', (state) => rotatePiece(state, 'right')],
    ['depois de trocar', (state) => holdPiece(state, randomO)],
    ['já apoiada', (state) => ({ ...state, piece: flatT(36) })],
  ])('é onde a peça se fixa ao ser derrubada, %s', (_, prepare) => {
    const game = prepare(playing(flatT(25), { board }));
    const expected = board.map((row) => [...row]);
    for (const [x, y] of pieceBlocks(dropPosition(board, game.piece!))) {
      expected[y][x] = game.piece!.type;
    }
    expect(hardDrop(game, randomO).board).toEqual(expected);
  });

  test('fica logo acima do fundo ou de outras peças', () => {
    expect(dropPosition(createBoard(), flatT(25))).toEqual(RESTING_T);
    expect(dropPosition(board, flatT(25))).toEqual(flatT(37));
    expect(dropPosition(board, flatT(25, 6))).toEqual(flatT(36, 6));
  });
});

describe('peça guardada', () => {
  test('na primeira vez, guarda a peça e entra a próxima da fila', () => {
    const game = holdPiece(playing(flatT(25), { queue: LONG_QUEUE }), randomO);
    expect(game).toMatchObject({
      held: 'T',
      holdUsed: true,
      piece: { type: 'L', rotation: '0', x: 3, y: 19 },
      queue: LONG_QUEUE.slice(1),
    });
  });

  test('com uma guardada, troca as duas, e a fila não muda', () => {
    const game = holdPiece(playing(flatT(25), { queue: LONG_QUEUE, held: 'I' }), randomO);
    expect(game).toMatchObject({ held: 'T', piece: { type: 'I', rotation: '0', x: 3, y: 19 } });
    expect(game.queue).toBe(LONG_QUEUE);
  });

  test('só vale uma vez até a peça em jogo se fixar', () => {
    const game = holdPiece(playing(flatT(25), { queue: LONG_QUEUE }), randomO);
    expect(holdPiece(game, randomO)).toBe(game);
    const locked = hardDrop(game, randomO);
    expect(locked.holdUsed).toBe(false);
    expect(holdPiece(locked, randomO)).toMatchObject({ held: 'S', piece: { type: 'T' } });
  });

  test.each([null, 'J'] as const)('a peça que entra nasce do zero (guardada: %s)', (held) => {
    const game = playing(
      { type: 'T', rotation: 'R', x: 6, y: 30 },
      { held, lockElapsed: 400, lockResets: 9, fallProgress: 0.7, rotationKick: 4 },
    );
    expect(holdPiece(game, startingWith('J'))).toMatchObject({
      piece: { type: 'J', rotation: '0', x: 3, y: 19 },
      lockElapsed: 0,
      lockResets: 0,
      fallProgress: 0,
      lowestRow: 20,
      rotationKick: null,
    });
  });

  test.each([null, 'J'] as const)('se a peça não couber, a partida termina (guardada: %s)', (held) => {
    const board = boardWith({ 19: rowWithGaps(0) });
    const game = playing(flatT(25), { board, held, queue: LONG_QUEUE });
    expect(holdPiece(game, randomO)).toMatchObject({
      status: 'gameOver',
      piece: null,
      held: 'T',
      queue: LONG_QUEUE,
    });
  });
});

describe('T-Spin na partida', () => {
  // Vaga em T na base: a peça entra de pé e gira para baixo, sob o bloco da linha 37.
  const slot = boardWith({
    37: Array.from({ length: 10 }, (_, x) => (x === 3 ? 'J' : null)),
    38: rowWithGaps(3, 4, 5),
    39: rowWithGaps(4),
  });
  const standing: Piece = { type: 'T', rotation: 'R', x: 3, y: 37 };
  const beforeSpin = playing(standing, { board: slot, lowestRow: 39 });
  const spun = rotatePiece(beforeSpin, 'right');

  test('o completo pontua pelas linhas removidas e pelo nível anterior', () => {
    expect(spun.piece).toEqual({ type: 'T', rotation: '2', x: 3, y: 37 });
    const game = hardDrop({ ...spun, level: 2, lines: 18 }, randomO);
    expect(game).toMatchObject({
      score: 2400,
      lines: 20,
      level: 3,
      lastPlay: { spin: 'full', lines: 2, difficultBonus: false },
    });
  });

  test('fixar pelo tempo também vale', () => {
    expect(run(spun, 500)).toMatchObject({ score: 1200, lastPlay: { spin: 'full', lines: 2 } });
  });

  test.each([
    [0, createBoard()[38], 100],
    [1, rowWithGaps(3, 4, 5), 200],
  ])('o mini, com um só canto da frente, pontua com %i linha(s)', (lines, row, points) => {
    // De pé na vaga da coluna 4, a peça gira para cima e se apoia nos dois lados da vaga.
    const board = slot.map((cells, y) => (y === 38 ? row : cells));
    const game = rotatePiece(playing(standing, { board, lowestRow: 39 }), 'left');
    expect(game.piece).toEqual(flatT(37));
    expect(hardDrop(game, randomO)).toMatchObject({
      score: points,
      lastPlay: { spin: 'mini', lines },
    });
  });

  test('a rotação guarda o ajuste usado, e o último torna o T-Spin completo', () => {
    expect(spun.rotationKick).toBe(0);
    // Só a quinta posição está livre.
    const from = flatT(30, 4);
    const target: Piece = { type: 'T', rotation: 'R', x: 3, y: 32 };
    const free = new Set([...pieceBlocks(from), ...pieceBlocks(target)].map(String));
    // O canto da frente aberto deixa a jogada como mini pelos cantos.
    free.add('5,34');
    const board = createBoard().map((row, y) =>
      row.map((_, x) => (free.has(`${x},${y}`) || x === 9 || y < 25 ? null : 'O')),
    );
    const rotated = rotatePiece(playing(from, { board }), 'right');
    expect(rotated).toMatchObject({ piece: target, rotationKick: 4 });
    expect(hardDrop(rotated, randomO)).toMatchObject({ lastPlay: { spin: 'full', lines: 0 } });
  });

  test('mover, descer ou derrubar do ar apaga a rotação', () => {
    const inAir = rotatePiece(playing(flatT(25)), 'right');
    expect(inAir.rotationKick).toBe(0);
    expect(movePiece(inAir, 'left').rotationKick).toBeNull();
    expect(run(inAir, 999).rotationKick).toBe(0);
    expect(run(inAir, 1000).rotationKick).toBeNull();
    expect(run(inAir, 50, true).rotationKick).toBeNull();

    // A mesma vaga, com a rotação feita uma linha acima do encaixe.
    const open = boardWith({ 38: rowWithGaps(3, 4, 5), 39: rowWithGaps(4) });
    const above = playing({ type: 'T', rotation: '2', x: 3, y: 36 }, {
      board: open,
      rotationKick: 0,
      lowestRow: 38,
    });
    const dropped = hardDrop(above, randomO);
    // 300 da dupla e 2 da linha derrubada.
    expect(dropped).toMatchObject({ score: 302, lastPlay: { spin: 'none', lines: 2 } });
  });

  test('uma rotação ou um movimento que não coube mantém o T-Spin', () => {
    expect(movePiece(spun, 'left')).toBe(spun);
    const walls = createBoard().map((row, y) =>
      row.map((_, x) =>
        y < 25 || x === 9 || pieceBlocks(spun.piece!).some(([bx, by]) => bx === x && by === y)
          ? null
          : ('J' as const),
      ),
    );
    const stuck = { ...spun, board: walls };
    expect(rotatePiece(stuck, 'right')).toBe(stuck);
    expect(hardDrop(stuck, randomO).lastPlay).toMatchObject({ spin: 'full' });
  });
});

describe('combo e sequência na partida', () => {
  const four = boardWith(
    Object.fromEntries(Array.from({ length: 4 }, (_, i) => [36 + i, rowWithGaps(9)])),
  );

  test('duas jogadas de quatro linhas valem 800 e 1250, fora os pontos de queda', () => {
    const first = hardDrop(playing(standingI(30), { board: four }), randomO);
    expect(first).toMatchObject({ score: 800 + 12, clearStreak: 1 });
    const second = hardDrop({ ...first, board: four, piece: standingI(30) }, randomO);
    expect(second.score - first.score).toBe(1250 + 12);
    expect(second).toMatchObject({ clearStreak: 2, lastPlay: { difficultBonus: true } });
  });

  test('fixar sem limpar zera o combo e mantém a sequência e a última jogada', () => {
    const first = run(playing(standingI(36), { board: four }), 500);
    const next = hardDrop(first, randomO);
    expect(next).toMatchObject({ clearStreak: 0, difficultStreak: true });
    expect(next.lastPlay).toBe(first.lastPlay);
  });

  test('a peça fixa inteira acima da área visível não muda combo, sequência nem jogada', () => {
    const streaks: Partial<GameState> = {
      clearStreak: 3,
      difficultStreak: true,
      lastPlay: { spin: 'none', lines: 4, difficultBonus: true, repeated: false },
    };
    const board = boardWith({ 20: rowWithGaps(9) });
    const game = hardDrop(playing(flatT(18, 0), { board, ...streaks }), randomO);
    expect(game).toMatchObject({ status: 'gameOver', ...streaks });
  });
});

describe('tempo do nome da jogada', () => {
  const one = boardWith({ 39: rowWithGaps(9) });
  const clearOne = (state: GameState) =>
    hardDrop({ ...state, board: one, piece: standingI(36) }, randomO);
  const first = clearOne(playing(standingI(36)));

  test('aparece na hora e some 2 s depois da jogada', () => {
    expect(visiblePlay(createGame())).toBeNull();
    expect(visiblePlay(first)).toMatchObject({ spin: 'none', lines: 1, repeated: false });
    expect(visiblePlay(run(first, 1999))).not.toBeNull();
    expect(visiblePlay(run(first, 2000))).toBeNull();
  });

  test('conta também com a peça apoiada', () => {
    const resting = { ...first, piece: flatT(38, 0) };
    expect(run(resting, 300).playElapsed).toBe(300);
  });

  test('o tempo conta do instante da fixação, mesmo no meio de um avanço', () => {
    const before = playing(standingI(36), { board: one });
    const once = run(before, 2499);
    expect(once.playElapsed).toBeCloseTo(1999, 6);
    expect(visiblePlay(once)).not.toBeNull();
    expect(visiblePlay(run(before, 2500))).toBeNull();

    let steps = before;
    for (let i = 0; i < 150; i++) {
      steps = run(steps, 1000 / 60);
    }
    expect(steps.playElapsed).toBeCloseTo(2000, 6);
    expect(visiblePlay(steps)).toBeNull();
  });

  test('a mesma jogada ainda visível some por 100 ms e fica até completar 2 s', () => {
    const second = clearOne(run(first, 1500));
    expect(second.lastPlay).not.toBe(first.lastPlay);
    expect(second.lastPlay?.repeated).toBe(true);
    expect(visiblePlay(second)).toBeNull();
    expect(visiblePlay(run(second, 99))).toBeNull();
    expect(visiblePlay(run(second, 100))).not.toBeNull();
    expect(visiblePlay(run(second, 1999))).not.toBeNull();
    expect(visiblePlay(run(second, 2000))).toBeNull();
  });

  test('o bônus de sequência não torna o nome diferente', () => {
    const previous: Partial<GameState> = {
      difficultStreak: true,
      lastPlay: { spin: 'none', lines: 4, difficultBonus: false, repeated: false },
    };
    const board = boardWith(
      Object.fromEntries(Array.from({ length: 4 }, (_, i) => [36 + i, rowWithGaps(9)])),
    );
    const game = hardDrop(playing(standingI(36), { board, ...previous }), randomO);
    expect(game.lastPlay).toEqual({ spin: 'none', lines: 4, difficultBonus: true, repeated: true });
  });

  test('outra jogada, ou a mesma já sumida, aparece na hora', () => {
    expect(visiblePlay(clearOne(run(first, 2000)))).toMatchObject({ repeated: false });
    const two = boardWith({ 38: rowWithGaps(9), 39: rowWithGaps(9) });
    const second = hardDrop({ ...first, board: two, piece: standingI(36) }, randomO);
    expect(visiblePlay(second)).toMatchObject({ lines: 2, repeated: false });
  });

  test('a pausa congela o tempo e mostra o nome mesmo no intervalo', () => {
    const paused = pauseGame(run(first, 1500));
    expect(visiblePlay(run(paused, 5000))).not.toBeNull();
    expect(visiblePlay(run(resumeGame(paused), 499))).not.toBeNull();
    expect(visiblePlay(run(resumeGame(paused), 500))).toBeNull();

    const inGap = run(clearOne(first), 60);
    expect(visiblePlay(inGap)).toBeNull();
    expect(visiblePlay(pauseGame(inGap))).not.toBeNull();
    const resumed = resumeGame(pauseGame(inGap));
    expect(visiblePlay(run(resumed, 39))).toBeNull();
    expect(visiblePlay(run(resumed, 40))).not.toBeNull();
  });

  test('no fim de jogo, o nome fica como estava', () => {
    const over: GameState = { ...first, status: 'gameOver', piece: null };
    expect(visiblePlay(run(over, 5000))).toBe(first.lastPlay);
  });
});

describe('identificação da peça em jogo', () => {
  test('o número muda na fixação e na troca, e não ao mover, girar ou pausar', () => {
    expect(createGame().pieceCount).toBe(0);
    let state = startGame(createGame(), randomO);
    expect(state.pieceCount).toBe(1);
    state = resumeGame(pauseGame(rotatePiece(movePiece(state, 'left'), 'right')));
    expect(state.pieceCount).toBe(1);
    state = holdPiece(state, randomO);
    expect(state.pieceCount).toBe(2);
    expect(holdPiece(state, randomO).pieceCount).toBe(2);
    state = hardDrop(state, randomO);
    expect(state.pieceCount).toBe(3);
    expect(restartGame(pauseGame(state), randomO).pieceCount).toBe(1);
  });

  test('a aceleração presa a uma peça não vale para outra', () => {
    const state = startGame(createGame(), randomO);
    expect(advance(state, 100, true, randomO, state.pieceCount).score).toBe(2);
    expect(advance(state, 100, true, randomO, state.pieceCount + 1).score).toBe(0);
    // Um só avanço fixa a peça acelerada e já move a seguinte, na velocidade normal.
    const next = advance(state, 19 * 50 + 500 + 400, true, randomO, state.pieceCount);
    expect(next).toMatchObject({ pieceCount: 2, score: 19 });
    expect(next.fallProgress).toBeCloseTo(0.4);
  });
});

describe('acontecimentos', () => {
  const types = (state: GameState) => state.events.map(({ type }) => type);
  /** Linhas completas, menos a coluna 9, onde entra uma I em pé. */
  const almostFull = (...rows: number[]) =>
    boardWith(Object.fromEntries(rows.map((row) => [row, rowWithGaps(9)])));

  test('começar, mover, girar e guardar são registrados, na ordem', () => {
    let state = startGame(createGame(), randomO);
    expect(types(state)).toEqual(['start']);
    state = holdPiece(rotatePiece(movePiece(state, 'left'), 'right'), randomO);
    expect(types(state)).toEqual(['start', 'move', 'rotate', 'hold']);
    expect(types(restartGame(pauseGame(state), randomO))).toEqual(['start']);
  });

  test('ações que não acontecem, a queda e a pausa não registram nada', () => {
    const wall = playing(flatT(25, 0));
    expect(types(movePiece(wall, 'left'))).toEqual([]);
    expect(types(holdPiece({ ...wall, holdUsed: true }, randomO))).toEqual([]);
    expect(types(run(wall, 400, true))).toEqual([]);
    expect(types(resumeGame(pauseGame(wall)))).toEqual([]);
    // Presa entre os blocos, sem nenhum ajuste que caiba.
    const stuck = playing(
      { type: 'I', rotation: 'R', x: 7, y: 36 },
      { board: almostFull(...Array.from({ length: 20 }, (_, y) => HIDDEN_ROWS + y)) },
    );
    expect(types(rotatePiece(stuck, 'right'))).toEqual([]);
  });

  test('a fixação informa a peça, de onde caiu e se foi derrubada', () => {
    const from = flatT(25);
    expect(hardDrop(playing(from), randomO).events).toEqual([
      { type: 'lock', piece: flatT(38), from, dropped: true },
    ]);
    expect(run(playing(RESTING_T), LOCK_DELAY_MS).events).toEqual([
      { type: 'lock', piece: RESTING_T, from: RESTING_T, dropped: false },
    ]);
  });

  test('a jogada traz as linhas como estavam antes de sair, e o combo', () => {
    const board = almostFull(37, 39);
    const { events } = hardDrop(playing(standingI(20), { board, clearStreak: 2 }), randomO);
    expect(events.map(({ type }) => type)).toEqual(['lock', 'play']);
    const full = [...Array<Cell>(9).fill('J'), 'I'];
    expect(events[1]).toEqual({
      type: 'play',
      play: { spin: 'none', lines: 2, difficultBonus: false, repeated: false },
      rows: [
        { row: 37, cells: full },
        { row: 39, cells: full },
      ],
      combo: 2,
    });
  });

  test('fixar, jogada, nível e fim de jogo saem nesta ordem', () => {
    const board = almostFull(39).map((row, y) => (y === 18 || y === 19 ? rowWithGaps(9) : row));
    const state = hardDrop(
      playing(standingI(36), { board, lines: 9, queue: Array<PieceType>(6).fill('O') }),
      randomO,
    );
    expect(types(state)).toEqual(['lock', 'play', 'levelUp', 'gameOver']);
    expect(state.events[2]).toEqual({ type: 'levelUp', level: 2 });
  });

  test('fixar acima da área visível registra a fixação e o fim', () => {
    const board = boardWith({ 20: rowWithGaps(0) });
    expect(types(hardDrop(playing(flatT(18), { board }), randomO))).toEqual(['lock', 'gameOver']);
  });
});
