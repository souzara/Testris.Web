import { BOARD_WIDTH, HIDDEN_ROWS, VISIBLE_ROWS } from '../rules/board';
import { dropPosition, NEXT_COUNT, type GameState } from '../rules/game';
import { pieceBlocks, type Piece, type PieceType } from '../rules/pieces';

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
const MINIATURE_BLOCK_SIZE = 18;
const BLOCKED_OPACITY = 0.4;

export function render(context: CanvasRenderingContext2D, game: GameState): void {
  const { width, height } = context.canvas;
  const blockWidth = width / BOARD_WIDTH;
  const blockHeight = height / VISIBLE_ROWS;

  const drawAt = (draw: typeof drawBlock, x: number, y: number, type: PieceType) => {
    if (y >= HIDDEN_ROWS) {
      draw(context, x * blockWidth, (y - HIDDEN_ROWS) * blockHeight, blockWidth, blockHeight, type);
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
  const size = MINIATURE_BLOCK_SIZE;
  const blocks = pieceBlocks({ type, rotation: '0', x: 0, y: 0 });
  const columns = blocks.map(([x]) => x);
  const rows = blocks.map(([, y]) => y);
  const centered = (space: number, values: number[]) =>
    (space - (Math.min(...values) + Math.max(...values) + 1) * size) / 2;
  const left = centered(context.canvas.width, columns);
  const top = slotTop + centered(slotHeight, rows);
  for (const [x, y] of blocks) {
    drawBlock(context, left + x * size, top + y * size, size, size, type);
  }
}

/** O contorno fica dentro do bloco, na cor do fundo, e o separa dos vizinhos. */
function drawBlock(
  context: CanvasRenderingContext2D,
  left: number,
  top: number,
  width: number,
  height: number,
  type: PieceType,
): void {
  context.fillStyle = PIECE_COLORS[type];
  context.fillRect(left, top, width, height);
  strokeInside(context, left, top, width, height, BACKGROUND_COLOR);
}

/** Só o contorno, na cor da peça, recuado para manter a separação entre os blocos. */
function drawGhostBlock(
  context: CanvasRenderingContext2D,
  left: number,
  top: number,
  width: number,
  height: number,
  type: PieceType,
): void {
  strokeInside(
    context,
    left + OUTLINE_WIDTH,
    top + OUTLINE_WIDTH,
    width - 2 * OUTLINE_WIDTH,
    height - 2 * OUTLINE_WIDTH,
    PIECE_COLORS[type],
  );
}

function strokeInside(
  context: CanvasRenderingContext2D,
  left: number,
  top: number,
  width: number,
  height: number,
  color: string,
): void {
  context.strokeStyle = color;
  context.lineWidth = OUTLINE_WIDTH;
  context.strokeRect(
    left + OUTLINE_WIDTH / 2,
    top + OUTLINE_WIDTH / 2,
    width - OUTLINE_WIDTH,
    height - OUTLINE_WIDTH,
  );
}
