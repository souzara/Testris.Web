import type { Play } from '../rules/game';
import type { TSpin } from '../rules/t-spin';

/** Nomes por quantidade de linhas. */
const NAMES: Record<TSpin, readonly string[]> = {
  none: ['', 'Simples', 'Dupla', 'Tripla', 'Quatro linhas'],
  mini: ['T-Spin mini', 'T-Spin mini simples', 'T-Spin mini dupla'],
  full: ['T-Spin', 'T-Spin simples', 'T-Spin dupla', 'T-Spin tripla'],
};

export function playName({ spin, lines }: Pick<Play, 'spin' | 'lines'>): string {
  return NAMES[spin][lines];
}
