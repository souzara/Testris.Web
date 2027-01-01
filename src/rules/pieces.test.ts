import { describe, expect, test } from 'vitest';
import {
  drawPieceType,
  PIECE_TYPES,
  pieceBlocks,
  rotationCandidates,
  spawnPiece,
  type Piece,
  type PieceType,
  type Rotation,
  type RotationDirection,
} from './pieces';

function shape(type: PieceType, rotation: Rotation): string[] {
  const size = type === 'I' ? 4 : 3;
  const rows = Array.from({ length: size }, () => Array<string>(size).fill('.'));
  for (const [x, y] of pieceBlocks({ type, rotation, x: 0, y: 0 })) {
    rows[y][x] = '#';
  }
  return rows.map((row) => row.join(''));
}

test('cada peça nasce com a sua forma, centralizada e logo acima da área visível', () => {
  const spawned = Object.fromEntries(PIECE_TYPES.map((type) => [type, pieceBlocks(spawnPiece(type))]));
  expect(spawned).toEqual({
    I: [[3, 19], [4, 19], [5, 19], [6, 19]],
    O: [[4, 18], [5, 18], [4, 19], [5, 19]],
    T: [[4, 18], [3, 19], [4, 19], [5, 19]],
    S: [[4, 18], [5, 18], [3, 19], [4, 19]],
    Z: [[3, 18], [4, 18], [4, 19], [5, 19]],
    J: [[3, 18], [3, 19], [4, 19], [5, 19]],
    L: [[5, 18], [3, 19], [4, 19], [5, 19]],
  });
});

test('as rotações seguem o SRS', () => {
  expect(shape('T', 'R')).toEqual(['.#.', '.##', '.#.']);
  expect(shape('T', '2')).toEqual(['...', '###', '.#.']);
  expect(shape('T', 'L')).toEqual(['.#.', '##.', '.#.']);
  expect(shape('S', 'R')).toEqual(['.#.', '.##', '..#']);
  expect(shape('Z', 'R')).toEqual(['..#', '.##', '.#.']);
  expect(shape('J', 'R')).toEqual(['.##', '.#.', '.#.']);
  expect(shape('L', 'R')).toEqual(['.#.', '.#.', '.##']);
  expect(shape('I', 'R')).toEqual(['..#.', '..#.', '..#.', '..#.']);
  expect(shape('I', '2')).toEqual(['....', '....', '####', '....']);
  expect(shape('I', 'L')).toEqual(['.#..', '.#..', '.#..', '.#..']);
});

test('o sorteio divide o intervalo em sete faixas iguais, uma por peça', () => {
  PIECE_TYPES.forEach((type, index) => {
    expect(drawPieceType(() => (index + 0.001) / 7)).toBe(type);
    expect(drawPieceType(() => (index + 0.999) / 7)).toBe(type);
  });
  expect(new Set(PIECE_TYPES).size).toBe(7);
});

// Posições finais da caixa no tabuleiro (linha crescendo para baixo), com a peça saindo de (4, 30).
type Case = [from: Rotation, to: Rotation, direction: RotationDirection, boxes: [number, number][]];

const CASES_T: Case[] = [
  ['0', 'R', 'right', [[4, 30], [3, 30], [3, 29], [4, 32], [3, 32]]],
  ['2', 'R', 'left', [[4, 30], [3, 30], [3, 29], [4, 32], [3, 32]]],
  ['R', '0', 'left', [[4, 30], [5, 30], [5, 31], [4, 28], [5, 28]]],
  ['R', '2', 'right', [[4, 30], [5, 30], [5, 31], [4, 28], [5, 28]]],
  ['2', 'L', 'right', [[4, 30], [5, 30], [5, 29], [4, 32], [5, 32]]],
  ['0', 'L', 'left', [[4, 30], [5, 30], [5, 29], [4, 32], [5, 32]]],
  ['L', '2', 'left', [[4, 30], [3, 30], [3, 31], [4, 28], [3, 28]]],
  ['L', '0', 'right', [[4, 30], [3, 30], [3, 31], [4, 28], [3, 28]]],
];

const CASES_I: Case[] = [
  ['0', 'R', 'right', [[4, 30], [2, 30], [5, 30], [2, 31], [5, 28]]],
  ['L', '2', 'left', [[4, 30], [2, 30], [5, 30], [2, 31], [5, 28]]],
  ['R', '0', 'left', [[4, 30], [6, 30], [3, 30], [6, 29], [3, 32]]],
  ['2', 'L', 'right', [[4, 30], [6, 30], [3, 30], [6, 29], [3, 32]]],
  ['R', '2', 'right', [[4, 30], [3, 30], [6, 30], [3, 28], [6, 31]]],
  ['0', 'L', 'left', [[4, 30], [3, 30], [6, 30], [3, 28], [6, 31]]],
  ['2', 'R', 'left', [[4, 30], [5, 30], [2, 30], [5, 32], [2, 29]]],
  ['L', '0', 'right', [[4, 30], [5, 30], [2, 30], [5, 32], [2, 29]]],
];

describe.each([
  ['T', CASES_T],
  ['I', CASES_I],
] as const)('ajustes de rotação da peça %s', (type, cases) => {
  test.each(cases)('de %s para %s', (from, to, direction, boxes) => {
    const piece: Piece = { type, rotation: from, x: 4, y: 30 };
    expect(rotationCandidates(piece, direction)).toEqual(
      boxes.map(([x, y]) => ({ type, rotation: to, x, y })),
    );
  });
});

test.each(['J', 'L', 'S', 'Z'] as const)('a peça %s usa os mesmos ajustes da T', (type) => {
  for (const [rotation, to, direction, boxes] of CASES_T) {
    expect(rotationCandidates({ type, rotation, x: 4, y: 30 }, direction)).toEqual(
      boxes.map(([x, y]) => ({ type, rotation: to, x, y })),
    );
  }
});

test('a peça O não se desloca ao girar', () => {
  const piece = spawnPiece('O');
  for (const direction of ['right', 'left'] as const) {
    const candidates = rotationCandidates(piece, direction);
    expect(candidates).toHaveLength(1);
    expect(pieceBlocks(candidates[0])).toEqual(pieceBlocks(piece));
  }
});
