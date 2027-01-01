import { pieceBlocks, type Piece, type PieceType } from './pieces';

export const BOARD_WIDTH = 10;
export const VISIBLE_ROWS = 20;
/** Linhas acima da área visível, onde a peça nasce e pode girar. */
export const HIDDEN_ROWS = 20;
export const BOARD_HEIGHT = HIDDEN_ROWS + VISIBLE_ROWS;

export type Cell = PieceType | null;
export type Row = readonly Cell[];
export type Board = readonly Row[];

export function createBoard(): Board {
  return Array.from({ length: BOARD_HEIGHT }, emptyRow);
}

function emptyRow(): Row {
  return Array<Cell>(BOARD_WIDTH).fill(null);
}

export function fits(board: Board, piece: Piece): boolean {
  return pieceBlocks(piece).every(
    ([x, y]) => x >= 0 && x < BOARD_WIDTH && y >= 0 && y < BOARD_HEIGHT && board[y][x] === null,
  );
}

export function placePiece(board: Board, piece: Piece): Board {
  const rows = board.map((row) => [...row]);
  for (const [x, y] of pieceBlocks(piece)) {
    rows[y][x] = piece.type;
  }
  return rows;
}

export function clearLines(board: Board): { board: Board; cleared: number } {
  const remaining = board.filter((row) => row.includes(null));
  const cleared = board.length - remaining.length;
  return { board: [...Array.from({ length: cleared }, emptyRow), ...remaining], cleared };
}
