import { expect, test } from 'vitest';
import { createBoard, type Board } from './board';
import type { PieceType, Point, Rotation } from './pieces';
import { detectTSpin } from './t-spin';

const X = 4;
const Y = 30;

/** Tabuleiro com os cantos informados ocupados, na caixa em (4, 30). */
function boardWithCorners(...corners: Point[]): Board {
  const rows = createBoard().map((row) => [...row]);
  for (const [x, y] of corners) {
    rows[Y + y][X + x] = 'J';
  }
  return rows;
}

const piece = (rotation: Rotation, x = X, y = Y, type: PieceType = 'T') => ({ type, rotation, x, y });

const TOP_LEFT: Point = [0, 0];
const TOP_RIGHT: Point = [2, 0];
const BOTTOM_LEFT: Point = [0, 2];
const BOTTOM_RIGHT: Point = [2, 2];
const ALL = [TOP_LEFT, TOP_RIGHT, BOTTOM_LEFT, BOTTOM_RIGHT];

test.each<[Rotation, front: Point[], back: Point[]]>([
  ['0', [TOP_LEFT, TOP_RIGHT], [BOTTOM_LEFT, BOTTOM_RIGHT]],
  ['R', [TOP_RIGHT, BOTTOM_RIGHT], [TOP_LEFT, BOTTOM_LEFT]],
  ['2', [BOTTOM_LEFT, BOTTOM_RIGHT], [TOP_LEFT, TOP_RIGHT]],
  ['L', [TOP_LEFT, BOTTOM_LEFT], [TOP_RIGHT, BOTTOM_RIGHT]],
])('na rotação %s, é completo com os dois cantos da frente e mini com um só', (rotation, front, back) => {
  for (const corner of back) {
    expect(detectTSpin(boardWithCorners(...front, corner), piece(rotation), 0)).toBe('full');
  }
  for (const corner of front) {
    expect(detectTSpin(boardWithCorners(...back, corner), piece(rotation), 0)).toBe('mini');
  }
  expect(detectTSpin(boardWithCorners(...ALL), piece(rotation), 0)).toBe('full');
});

test('só o último ajuste do SRS torna completo o que seria mini', () => {
  const board = boardWithCorners(TOP_LEFT, BOTTOM_LEFT, BOTTOM_RIGHT);
  for (const kick of [0, 1, 2, 3]) {
    expect(detectTSpin(board, piece('0'), kick)).toBe('mini');
  }
  expect(detectTSpin(board, piece('0'), 4)).toBe('full');
});

test('com menos de três cantos não é T-Spin, mesmo com o último ajuste', () => {
  expect(detectTSpin(boardWithCorners(TOP_LEFT, TOP_RIGHT), piece('0'), 0)).toBe('none');
  expect(detectTSpin(boardWithCorners(TOP_LEFT, TOP_RIGHT), piece('0'), 4)).toBe('none');
});

test('sem rotação ou com outra peça não é T-Spin', () => {
  const board = boardWithCorners(...ALL);
  expect(detectTSpin(board, piece('0'), null)).toBe('none');
  expect(detectTSpin(board, piece('0', X, Y, 'J'), 0)).toBe('none');
});

test('as paredes e o fundo contam como ocupados', () => {
  // Encostado na parede esquerda, com os dois cantos da esquerda fora do tabuleiro.
  const rows = createBoard().map((row) => [...row]);
  expect(detectTSpin(rows, piece('R', -1), 0)).toBe('none');
  rows[Y + 2][1] = 'J';
  expect(detectTSpin(rows, piece('R', -1), 0)).toBe('mini');
  rows[Y][1] = 'J';
  expect(detectTSpin(rows, piece('R', -1), 0)).toBe('full');

  const rightWall = createBoard().map((row) => [...row]);
  rightWall[Y][8] = 'J';
  expect(detectTSpin(rightWall, piece('L', 8), 0)).toBe('mini');

  const floor = createBoard().map((row) => [...row]);
  expect(detectTSpin(floor, piece('0', X, 38), 0)).toBe('none');
  floor[38][X] = 'J';
  expect(detectTSpin(floor, piece('0', X, 38), 0)).toBe('mini');
});
