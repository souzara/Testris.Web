// Tabela dos efeitos e escolha do efeito de cada acontecimento. Medidas em blocos e milissegundos.
import { BOARD_WIDTH, VISIBLE_ROWS } from '../rules/board';
import type { ClearedRow, GameEvent } from '../rules/events';
import type { Play } from '../rules/game';
import type { Piece } from '../rules/pieces';

/** 0 é a jogada básica. */
export type Intensity = 0 | 1 | 2 | 3 | 4;

export interface EffectSize {
  /** Quanto a luz avança além de cada borda do tabuleiro. */
  readonly reach: number;
  /** Área do retângulo que contém a luz no tamanho máximo. */
  readonly area: number;
  readonly duration: number;
  readonly particles: number;
  readonly rings: number;
  /** Tamanho do tremor, em pixels, ou 0 sem tremor. */
  readonly shake: number;
  /** Espessura da borda com movimento reduzido, em pixels. */
  readonly border: number;
}

export interface PlayEffect extends EffectSize {
  readonly kind: 'play';
  readonly intensity: Intensity;
  readonly spin: boolean;
  /** Reforço da sequência difícil. */
  readonly hard: boolean;
  readonly rows: readonly ClearedRow[];
  /** Peça que fez a jogada, de onde saem os fragmentos do T-Spin. */
  readonly piece: Piece;
}

export interface ComboEffect {
  readonly kind: 'combo';
  readonly combo: number;
  /** Lado do quadrado alcançado pelas faíscas. */
  readonly side: number;
  readonly area: number;
  readonly duration: number;
  readonly particles: number;
}

export type Effect =
  | PlayEffect
  | ComboEffect
  | { readonly kind: 'levelUp' }
  | {
      readonly kind: 'lock';
      readonly piece: Piece;
      readonly from: Piece;
      /** Linhas que saíram com a peça. */
      readonly rows: readonly number[];
    };

type Base = Omit<EffectSize, 'area'>;

const BASIC_BY_LINES: readonly Base[] = [
  { duration: 400, particles: 16 },
  { duration: 550, particles: 32 },
  { duration: 700, particles: 48 },
].map((size) => ({ reach: 3, rings: 0, shake: 0, border: 2, ...size }));

const BY_INTENSITY: Record<Exclude<Intensity, 0>, Base> = {
  1: { reach: 1, duration: 750, particles: 54, rings: 1, shake: 0, border: 3 },
  2: { reach: 2, duration: 850, particles: 80, rings: 2, shake: 0, border: 4 },
  3: { reach: 4, duration: 1000, particles: 110, rings: 3, shake: 6, border: 5 },
  4: { reach: 6, duration: 1200, particles: 110, rings: 4, shake: 8, border: 6 },
};

const HARD_REACH = 1;
const HARD_MS = 200;

const MAX_COMBO = 5;
const COMBO_MS = 400;
const PARTICLES_PER_COMBO = 4;

export function intensityOf({ spin, lines }: Pick<Play, 'spin' | 'lines'>): Intensity {
  if (spin === 'mini') {
    return 1;
  }
  if (spin === 'full') {
    return lines === 0 ? 2 : lines === 3 ? 4 : 3;
  }
  return lines === 4 ? 3 : 0;
}

export function playSize(
  play: Pick<Play, 'spin' | 'lines' | 'difficultBonus'>,
): EffectSize & { intensity: Intensity } {
  const intensity = intensityOf(play);
  const base = intensity === 0 ? BASIC_BY_LINES[play.lines - 1] : BY_INTENSITY[intensity];
  const reach = base.reach + (play.difficultBonus ? HARD_REACH : 0);
  const width = BOARD_WIDTH + 2 * reach;
  return {
    ...base,
    intensity,
    reach,
    duration: base.duration + (play.difficultBonus ? HARD_MS : 0),
    // A jogada básica ilumina só as linhas. As demais, todo o contorno do tabuleiro.
    area: width * (intensity === 0 ? play.lines : VISIBLE_ROWS + 2 * reach),
  };
}

/** Cresce do combo 1 ao 5 e depois se mantém. */
export function comboSize(combo: number): ComboEffect {
  const step = Math.min(combo, MAX_COMBO);
  const side = step + 2;
  return {
    kind: 'combo',
    combo,
    side,
    area: side * side,
    duration: COMBO_MS,
    particles: step * PARTICLES_PER_COMBO,
  };
}

/** Efeitos dos acontecimentos, na ordem. Cada jogada tem um único efeito grande. */
export function effectsFor(events: readonly GameEvent[]): Effect[] {
  const effects: Effect[] = [];
  let piece: Piece | undefined;
  events.forEach((event, index) => {
    if (event.type === 'lock') {
      piece = event.piece;
      const next = events[index + 1];
      const rows = next?.type === 'play' ? next.rows.map(({ row }) => row) : [];
      effects.push({ kind: 'lock', piece, from: event.from, rows });
    } else if (event.type === 'play' && piece) {
      const { play, rows, combo } = event;
      effects.push({
        kind: 'play',
        ...playSize(play),
        spin: play.spin !== 'none',
        hard: play.difficultBonus,
        rows,
        piece,
      });
      if (combo > 0) {
        effects.push(comboSize(combo));
      }
    } else if (event.type === 'levelUp') {
      effects.push({ kind: 'levelUp' });
    }
  });
  return effects;
}
