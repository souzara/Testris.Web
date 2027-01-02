import type { Cell } from './board';
import type { Play } from './game';
import type { Piece } from './pieces';

/** Linha completa, como estava antes de sair do tabuleiro. */
export interface ClearedRow {
  /** Linha do tabuleiro, contando as ocultas. */
  readonly row: number;
  readonly cells: readonly Cell[];
}

/** O que aconteceu na partida. Uma ação que não muda nada e a queda da peça não geram nenhum. */
export type GameEvent =
  | { readonly type: 'start' | 'move' | 'rotate' | 'hold' | 'gameOver' }
  | {
      readonly type: 'lock';
      readonly piece: Piece;
      /** Posição de onde a peça caiu. Igual à final se ela não foi derrubada. */
      readonly from: Piece;
      readonly dropped: boolean;
    }
  | {
      readonly type: 'play';
      readonly play: Play;
      readonly rows: readonly ClearedRow[];
      readonly combo: number;
    }
  | { readonly type: 'levelUp'; readonly level: number };
