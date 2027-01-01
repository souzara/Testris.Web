import { expect, test } from 'vitest';
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  clearLines,
  createBoard,
  fits,
  placePiece,
  VISIBLE_ROWS,
  type Board,
  type Cell,
} from './board';
import type { Piece } from './pieces';

const FULL: Cell[] = Array<Cell>(BOARD_WIDTH).fill('I');

/** Troca linhas de um tabuleiro vazio. */
function boardWith(rows: Record<number, Cell[]>): Board {
  return createBoard().map((row, y) => rows[y] ?? row);
}

/** Linha com um único bloco, para reconhecer aonde ela foi parar. */
function marker(column: number): Cell[] {
  return FULL.map((_, x) => (x === column ? 'T' : null));
}

test('o tabuleiro tem 10 colunas e 20 linhas visíveis', () => {
  const board = createBoard();
  expect(BOARD_WIDTH).toBe(10);
  expect(VISIBLE_ROWS).toBe(20);
  expect(board).toHaveLength(BOARD_HEIGHT);
  expect(board.every((row) => row.length === 10 && row.every((cell) => cell === null))).toBe(true);
});

test('a peça colide com as paredes, o fundo, o topo e outras peças', () => {
  const board = createBoard();
  const piece: Piece = { type: 'T', rotation: '0', x: 0, y: 38 };
  expect(fits(board, piece)).toBe(true);
  expect(fits(board, { ...piece, x: -1 })).toBe(false);
  expect(fits(board, { ...piece, x: 7 })).toBe(true);
  expect(fits(board, { ...piece, x: 8 })).toBe(false);
  expect(fits(board, { ...piece, y: 39 })).toBe(false);
  expect(fits(board, { ...piece, y: -1 })).toBe(false);
  expect(fits(boardWith({ 39: marker(2) }), piece)).toBe(false);
  expect(fits(boardWith({ 39: marker(3) }), piece)).toBe(true);
});

test('fixar grava os blocos sem alterar o tabuleiro original', () => {
  const board = createBoard();
  const placed = placePiece(board, { type: 'O', rotation: '0', x: -1, y: 38 });
  expect(placed[38].slice(0, 3)).toEqual(['O', 'O', null]);
  expect(placed[39].slice(0, 3)).toEqual(['O', 'O', null]);
  expect(board).toEqual(createBoard());
});

test.each([1, 2, 3, 4])('remove %i linhas completas de uma vez', (count) => {
  const rows = Object.fromEntries(Array.from({ length: count }, (_, i) => [39 - i, FULL]));
  const result = clearLines(boardWith({ ...rows, [39 - count]: marker(4) }));
  expect(result).toEqual({ board: boardWith({ 39: marker(4) }), cleared: count });
});

test('as linhas acima descem a quantidade certa quando as removidas não são vizinhas', () => {
  const board = boardWith({ 35: marker(1), 36: FULL, 37: marker(2), 38: FULL, 39: marker(3) });
  expect(clearLines(board)).toEqual({
    board: boardWith({ 37: marker(1), 38: marker(2), 39: marker(3) }),
    cleared: 2,
  });
});

test('sem linhas completas, o tabuleiro não muda', () => {
  const board = boardWith({ 39: marker(0) });
  expect(clearLines(board)).toEqual({ board, cleared: 0 });
});
