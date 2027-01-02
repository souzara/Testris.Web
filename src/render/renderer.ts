import { BOARD_WIDTH, HIDDEN_ROWS } from '../rules/board';
import { dropPosition, NEXT_COUNT, type GameState } from '../rules/game';
import { pieceBlocks, type Piece, type PieceType } from '../rules/pieces';
import { miniatureBlockPixels, outlinePixels } from './scale';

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

const BLOCKED_OPACITY = 0.4;

export function render(context: CanvasRenderingContext2D, game: GameState): void {
  const size = context.canvas.width / BOARD_WIDTH;

  const drawAt = (draw: typeof drawBlock, x: number, y: number, type: PieceType) => {
    if (y >= HIDDEN_ROWS) {
      draw(context, x * size, (y - HIDDEN_ROWS) * size, size, type);
    }
  };
  const drawPiece = (draw: typeof drawBlock, piece: Piece) => {
    for (const [x, y] of pieceBlocks(piece)) {
      drawAt(draw, x, y, piece.type);
    }
  };

  clear(context);

  game.board.forEach((row, y) =>
    row.forEach((cell, x) => {
      if (cell) {
        drawAt(drawBlock, x, y, cell);
      }
    }),
  );
  if (game.piece) {
    drawPiece(drawGhostBlock, dropPosition(game.board, game.piece));
    drawPiece(drawBlock, game.piece);
  }
}

/** Desenha as próximas peças em espaços iguais, com a primeira a entrar no topo. */
export function renderQueue(
  context: CanvasRenderingContext2D,
  queue: readonly PieceType[],
): void {
  const slotHeight = context.canvas.height / NEXT_COUNT;
  clear(context);
  queue.slice(0, NEXT_COUNT).forEach((type, index) => {
    drawMiniature(context, type, index * slotHeight, slotHeight);
  });
}

export function renderHeld(
  context: CanvasRenderingContext2D,
  type: PieceType | null,
  blocked: boolean,
): void {
  clear(context);
  if (type) {
    context.globalAlpha = blocked ? BLOCKED_OPACITY : 1;
    drawMiniature(context, type, 0, context.canvas.height);
    context.globalAlpha = 1;
  }
}

function clear(context: CanvasRenderingContext2D): void {
  context.fillStyle = BACKGROUND_COLOR;
  context.fillRect(0, 0, context.canvas.width, context.canvas.height);
}

/** Desenha a peça na rotação inicial, centralizada pelo seu tamanho real. */
function drawMiniature(
  context: CanvasRenderingContext2D,
  type: PieceType,
  slotTop: number,
  slotHeight: number,
): void {
  const size = miniatureBlockPixels(context.canvas.width, slotHeight);
  const blocks = pieceBlocks({ type, rotation: '0', x: 0, y: 0 });
  const columns = blocks.map(([x]) => x);
  const rows = blocks.map(([, y]) => y);
  const centered = (space: number, values: number[]) =>
    Math.round((space - (Math.min(...values) + Math.max(...values) + 1) * size) / 2);
  const left = centered(context.canvas.width, columns);
  const top = Math.round(slotTop) + centered(slotHeight, rows);
  for (const [x, y] of blocks) {
    drawBlock(context, left + x * size, top + y * size, size, type);
  }
}

/** O contorno fica dentro do bloco, na cor do fundo, e o separa dos vizinhos. */
function drawBlock(
  context: CanvasRenderingContext2D,
  left: number,
  top: number,
  size: number,
  type: PieceType,
): void {
  context.fillStyle = PIECE_COLORS[type];
  context.fillRect(left, top, size, size);
  strokeInside(context, left, top, size, outlinePixels(size), BACKGROUND_COLOR);
}

/** Só o contorno, na cor da peça, recuado para manter a separação entre os blocos. */
function drawGhostBlock(
  context: CanvasRenderingContext2D,
  left: number,
  top: number,
  size: number,
  type: PieceType,
): void {
  const outline = outlinePixels(size);
  const inner = size - 2 * outline;
  strokeInside(context, left + outline, top + outline, inner, outline, PIECE_COLORS[type]);
}

function strokeInside(
  context: CanvasRenderingContext2D,
  left: number,
  top: number,
  size: number,
  lineWidth: number,
  color: string,
): void {
  context.strokeStyle = color;
  context.lineWidth = lineWidth;
  context.strokeRect(
    left + lineWidth / 2,
    top + lineWidth / 2,
    size - lineWidth,
    size - lineWidth,
  );
}
