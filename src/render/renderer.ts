import type { EffectsEngine } from '../effects/engine';
import { BOARD_WIDTH, HIDDEN_ROWS, VISIBLE_ROWS } from '../rules/board';
import { dropPosition, NEXT_COUNT, type GameState } from '../rules/game';
import { pieceBlocks, type PieceType } from '../rules/pieces';
import { BlockSet } from './blocks';
import type { Palette } from './palette';
import { miniatureBlockPixels, outlinePixels } from './scale';

const BLOCKED_OPACITY = 0.4;

/** Blocos do jogo, sobre um fundo transparente: os efeitos ficam em outro Canvas, atrás. */
export function render(
  context: CanvasRenderingContext2D,
  blocks: BlockSet,
  palette: Palette,
  game: GameState,
  effects: EffectsEngine,
): void {
  const { size } = blocks;
  const draw = (image: HTMLCanvasElement, x: number, y: number) => {
    if (y >= 0) {
      context.drawImage(image, x * size, y * size);
    }
  };

  context.clearRect(0, 0, context.canvas.width, context.canvas.height);

  const firstGreyRow = VISIBLE_ROWS - effects.greyRows;
  game.board.slice(HIDDEN_ROWS).forEach((row, y) =>
    row.forEach((cell, x) => {
      if (cell) {
        draw(y >= firstGreyRow ? blocks.grey(cell) : blocks.block(cell), x, y);
      }
    }),
  );
  drawLanded(context, size, palette.landed, effects);

  const { piece } = game;
  if (!piece) {
    return;
  }
  for (const [x, y] of pieceBlocks(dropPosition(game.board, piece))) {
    draw(blocks.ghost(piece.type), x, y - HIDDEN_ROWS);
  }
  // A peça desliza até a posição da partida, sempre em pixels inteiros, para não borrar.
  const left = Math.round(effects.pose.x * size);
  const top = Math.round((effects.pose.y - HIDDEN_ROWS) * size);
  for (const [x, y] of pieceBlocks({ ...piece, x: 0, y: 0 })) {
    context.drawImage(blocks.block(piece.type), left + x * size, top + y * size);
  }
}

/** Contorno branco, que some, nos blocos que acabaram de se fixar. */
function drawLanded(
  context: CanvasRenderingContext2D,
  size: number,
  color: string,
  effects: EffectsEngine,
): void {
  const line = outlinePixels(size);
  context.strokeStyle = color;
  context.lineWidth = line;
  for (const effect of effects.timed) {
    if (effect.kind === 'landed') {
      context.globalAlpha = 1 - effects.progress(effect);
      for (const [x, y] of effect.cells) {
        context.strokeRect(x * size + line * 1.5, y * size + line * 1.5, size - 3 * line, size - 3 * line);
      }
    }
  }
  context.globalAlpha = 1;
}

/**
 * Desenha as próximas peças em espaços iguais, com a primeira a entrar no topo. `offset` é quanto
 * a fila ainda está abaixo do lugar, em espaços.
 */
export function renderQueue(
  context: CanvasRenderingContext2D,
  palette: Palette,
  queue: readonly PieceType[],
  offset: number,
): void {
  const slotHeight = context.canvas.height / NEXT_COUNT;
  clear(context, palette);
  queue.slice(0, NEXT_COUNT).forEach((type, index) => {
    drawMiniature(context, palette, type, (index + offset) * slotHeight, slotHeight);
  });
}

export function renderHeld(
  context: CanvasRenderingContext2D,
  palette: Palette,
  type: PieceType | null,
  blocked: boolean,
): void {
  clear(context, palette);
  if (type) {
    context.globalAlpha = blocked ? BLOCKED_OPACITY : 1;
    drawMiniature(context, palette, type, 0, context.canvas.height);
    context.globalAlpha = 1;
  }
}

function clear(context: CanvasRenderingContext2D, palette: Palette): void {
  context.fillStyle = palette.board;
  context.fillRect(0, 0, context.canvas.width, context.canvas.height);
}

let miniatureBlocks: BlockSet | undefined;

/** Desenha a peça na rotação inicial, centralizada pelo seu tamanho real. */
function drawMiniature(
  context: CanvasRenderingContext2D,
  palette: Palette,
  type: PieceType,
  slotTop: number,
  slotHeight: number,
): void {
  const size = miniatureBlockPixels(context.canvas.width, slotHeight);
  if (miniatureBlocks?.size !== size) {
    miniatureBlocks = new BlockSet(size, palette);
  }
  const blocks = pieceBlocks({ type, rotation: '0', x: 0, y: 0 });
  const columns = blocks.map(([x]) => x);
  const rows = blocks.map(([, y]) => y);
  const centered = (space: number, values: number[]) =>
    Math.round((space - (Math.min(...values) + Math.max(...values) + 1) * size) / 2);
  const left = centered(context.canvas.width, columns);
  const top = Math.round(slotTop) + centered(slotHeight, rows);
  for (const [x, y] of blocks) {
    context.drawImage(miniatureBlocks.block(type), left + x * size, top + y * size);
  }
}

/** Fundo do tabuleiro, com a grade. */
export function renderGrid(context: CanvasRenderingContext2D, palette: Palette, size: number): void {
  const { width, height } = context.canvas;
  const line = Math.max(1, Math.round(size / 27));
  clear(context, palette);
  context.fillStyle = palette.grid;
  for (let x = 1; x < BOARD_WIDTH; x++) {
    context.fillRect(x * size, 0, line, height);
  }
  for (let y = 1; y < VISIBLE_ROWS; y++) {
    context.fillRect(0, y * size, width, line);
  }
}
