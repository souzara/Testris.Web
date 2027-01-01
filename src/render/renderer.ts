import { BOARD_WIDTH, HIDDEN_ROWS, VISIBLE_ROWS } from '../rules/board';
import type { GameState } from '../rules/game';
import { pieceBlocks, type PieceType } from '../rules/pieces';

const BACKGROUND_COLOR = '#0f172a';

const PIECE_COLORS: Record<PieceType, string> = {
  I: '#22d3ee',
  O: '#facc15',
  T: '#c084fc',
  S: '#4ade80',
  Z: '#f87171',
  J: '#60a5fa',
  L: '#fb923c',
};

const OUTLINE_WIDTH = 2;

export function render(context: CanvasRenderingContext2D, game: GameState): void {
  const { width, height } = context.canvas;
  const blockWidth = width / BOARD_WIDTH;
  const blockHeight = height / VISIBLE_ROWS;

  // O contorno fica dentro do bloco, na cor do fundo, e o separa dos vizinhos.
  const drawBlock = (x: number, y: number, type: PieceType) => {
    if (y < HIDDEN_ROWS) {
      return;
    }
    const left = x * blockWidth;
    const top = (y - HIDDEN_ROWS) * blockHeight;
    context.fillStyle = PIECE_COLORS[type];
    context.fillRect(left, top, blockWidth, blockHeight);
    context.strokeStyle = BACKGROUND_COLOR;
    context.lineWidth = OUTLINE_WIDTH;
    context.strokeRect(
      left + OUTLINE_WIDTH / 2,
      top + OUTLINE_WIDTH / 2,
      blockWidth - OUTLINE_WIDTH,
      blockHeight - OUTLINE_WIDTH,
    );
  };

  context.fillStyle = BACKGROUND_COLOR;
  context.fillRect(0, 0, width, height);

  game.board.forEach((row, y) =>
    row.forEach((cell, x) => {
      if (cell) {
        drawBlock(x, y, cell);
      }
    }),
  );
  if (game.piece) {
    for (const [x, y] of pieceBlocks(game.piece)) {
      drawBlock(x, y, game.piece.type);
    }
  }
}
