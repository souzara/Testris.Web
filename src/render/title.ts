import type { EffectsEngine } from '../effects/engine';
import type { PieceType } from '../rules/pieces';
import type { BlockSet } from './blocks';

/** "Testris", com uma peça por letra. */
const LETTERS: readonly (readonly [PieceType, readonly string[]])[] = [
  ['T', ['###', ' # ', ' # ', ' # ', ' # ']],
  ['O', ['###', '#  ', '## ', '#  ', '###']],
  ['S', ['###', '#  ', '###', '  #', '###']],
  ['L', ['###', ' # ', ' # ', ' # ', ' # ']],
  ['J', ['## ', '# #', '## ', '# #', '# #']],
  ['I', ['#', '#', '#', '#', '#']],
  ['Z', ['###', '#  ', '###', '  #', '###']],
];

export const TITLE_ROWS = 5;
export const TITLE_COLUMNS = LETTERS.reduce((total, [, rows]) => total + rows[0].length + 1, -1);

/** Lado do bloco do título, em pixels de CSS, conforme a página. */
export function titleBlockSize(pageWidth: number, pageHeight: number): number {
  if (pageWidth < 720) {
    return 8;
  }
  return pageHeight > 900 ? 22 : 14;
}

/** Abaixo deste tamanho, a marca das peças vira ruído. */
export const MIN_MARKED_SIZE = 14;

export function renderTitle(
  context: CanvasRenderingContext2D,
  blocks: BlockSet,
  effects: EffectsEngine,
): void {
  const { size } = blocks;
  context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  let left = 0;
  LETTERS.forEach(([type, rows], index) => {
    const offset = Math.round(effects.letterOffset(index) * size);
    rows.forEach((row, y) =>
      [...row].forEach((cell, x) => {
        if (cell === '#') {
          context.drawImage(blocks.block(type), (left + x) * size, y * size + offset);
        }
      }),
    );
    left += rows[0].length + 1;
  });
}
