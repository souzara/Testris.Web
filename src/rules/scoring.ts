import type { TSpin } from './t-spin';

export interface Streaks {
  /** Peças seguidas que limparam linhas. */
  readonly clearStreak: number;
  /** Se a última limpeza foi uma jogada difícil. */
  readonly difficultStreak: boolean;
}

export interface PlayScore extends Streaks {
  readonly points: number;
  /** Se a jogada recebeu o bônus de sequência difícil. */
  readonly difficultBonus: boolean;
}

/** Pontos por quantidade de linhas. O mini não tem como limpar três. */
const POINTS: Record<TSpin, readonly number[]> = {
  none: [0, 100, 300, 500, 800],
  mini: [100, 200, 400],
  full: [400, 800, 1200, 1600],
};
const COMBO_POINTS = 50;
const DIFFICULT_MULTIPLIER = 1.5;

/** Número do combo ativo, ou 0 sem combo. A primeira limpeza ainda não é combo. */
export function comboNumber(clearStreak: number): number {
  return Math.max(0, clearStreak - 1);
}

/** Pontua uma peça fixada. `level` é o nível antes da jogada. */
export function scorePlay(
  spin: TSpin,
  lines: number,
  level: number,
  previous: Streaks,
): PlayScore {
  const base = POINTS[spin][lines] * level;
  if (lines === 0) {
    return {
      points: base,
      clearStreak: 0,
      difficultStreak: previous.difficultStreak,
      difficultBonus: false,
    };
  }
  const difficult = spin !== 'none' || lines === 4;
  const difficultBonus = difficult && previous.difficultStreak;
  const clearStreak = previous.clearStreak + 1;
  return {
    points:
      base * (difficultBonus ? DIFFICULT_MULTIPLIER : 1) +
      COMBO_POINTS * comboNumber(clearStreak) * level,
    clearStreak,
    difficultStreak: difficult,
    difficultBonus,
  };
}
