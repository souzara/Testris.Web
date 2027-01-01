import { BOARD_HEIGHT, BOARD_WIDTH, type Board } from './board';
import type { Piece, Point, Rotation } from './pieces';

export type TSpin = 'none' | 'mini' | 'full';

const CORNERS: readonly Point[] = [[0, 0], [2, 0], [0, 2], [2, 2]];

/** Cantos do lado para onde o T aponta, na caixa 3 × 3 da peça. */
const FRONT_CORNERS: Record<Rotation, readonly Point[]> = {
  '0': [[0, 0], [2, 0]],
  R: [[2, 0], [2, 2]],
  '2': [[0, 2], [2, 2]],
  L: [[0, 0], [0, 2]],
};

const MIN_CORNERS = 3;
const LAST_KICK = 4;

/**
 * Avalia a peça que se fixa, com o tabuleiro antes de recebê-la. `rotationKick` é o índice do
 * ajuste do SRS usado pela rotação, ou `null` se a última ação não foi uma rotação.
 */
export function detectTSpin(board: Board, piece: Piece, rotationKick: number | null): TSpin {
  if (piece.type !== 'T' || rotationKick === null) {
    return 'none';
  }
  const occupied = ([x, y]: Point) => isOccupied(board, piece.x + x, piece.y + y);
  if (CORNERS.filter(occupied).length < MIN_CORNERS) {
    return 'none';
  }
  return rotationKick === LAST_KICK || FRONT_CORNERS[piece.rotation].every(occupied)
    ? 'full'
    : 'mini';
}

/** Paredes e fundo contam como ocupados. Acima do topo, não. */
function isOccupied(board: Board, x: number, y: number): boolean {
  if (x < 0 || x >= BOARD_WIDTH || y >= BOARD_HEIGHT) {
    return true;
  }
  return y >= 0 && board[y][x] !== null;
}
