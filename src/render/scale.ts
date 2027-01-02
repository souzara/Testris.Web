import { BOARD_WIDTH, VISIBLE_ROWS } from '../rules/board';

/** Maior bloco do tabuleiro, em pixels de CSS. */
export const MAX_BLOCK_SIZE = 40;

/** Bloco das miniaturas, em pixels de CSS, em qualquer tela. */
const MINIATURE_BLOCK_SIZE = 18;

/** Maior bloco que cabe na área do tabuleiro, em pixels físicos inteiros, para ficar nítido. */
export function blockPixels(
  width: number,
  height: number,
  density: number,
  maxSize = MAX_BLOCK_SIZE,
): number {
  const size = Math.min(width / BOARD_WIDTH, height / VISIBLE_ROWS, maxSize);
  return Math.max(1, Math.floor(size * density));
}

/** Largura do contorno de um bloco, na proporção de 2 px para um bloco de 27 px. */
export function outlinePixels(block: number): number {
  return Math.max(1, Math.round((block * 2) / 27));
}

/** Bloco das miniaturas, em pixels físicos inteiros: o mesmo na fila e na peça guardada. */
export function miniatureBlockPixels(density: number): number {
  return Math.max(1, Math.round(MINIATURE_BLOCK_SIZE * density));
}
