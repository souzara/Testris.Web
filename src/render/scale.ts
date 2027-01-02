import { BOARD_WIDTH, VISIBLE_ROWS } from '../rules/board';

/** Maior bloco do tabuleiro, em pixels de CSS. */
export const MAX_BLOCK_SIZE = 40;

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

/** Bloco de uma miniatura, com a folga em volta da peça proporcional ao espaço dela. */
export function miniatureBlockPixels(width: number, height: number): number {
  return Math.max(1, Math.floor(Math.min(width / 5, height / 2.8)));
}
