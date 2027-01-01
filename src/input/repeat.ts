import type { MoveDirection } from '../rules/game';

export const REPEAT_DELAY_MS = 170;
export const REPEAT_INTERVAL_MS = 30;

/** Absorve o erro de arredondamento ao somar frações de milissegundo. */
const TIME_TOLERANCE_MS = 1e-6;

/** Repetição lateral. Com as duas direções presas, vale a última pressionada. */
export class LateralRepeat {
  private held: MoveDirection[] = [];
  private timeLeft = 0;

  /** Tempo até o próximo movimento repetido, ou infinito se nenhuma tecla está presa. */
  get timeToNextMs(): number {
    return this.held.length > 0 ? this.timeLeft : Infinity;
  }

  press(direction: MoveDirection): void {
    this.held = [...this.held.filter((other) => other !== direction), direction];
    this.timeLeft = REPEAT_DELAY_MS;
  }

  release(direction: MoveDirection): void {
    const wasActive = this.held.at(-1) === direction;
    this.held = this.held.filter((other) => other !== direction);
    if (wasActive) {
      this.timeLeft = REPEAT_DELAY_MS;
    }
  }

  clear(): void {
    this.held = [];
  }

  /** Consome um tempo de até `timeToNextMs` e devolve a direção, se for hora de mover. */
  elapse(ms: number): MoveDirection | undefined {
    const active = this.held.at(-1);
    if (!active) {
      return undefined;
    }
    this.timeLeft -= ms;
    if (this.timeLeft > TIME_TOLERANCE_MS) {
      return undefined;
    }
    this.timeLeft += REPEAT_INTERVAL_MS;
    return active;
  }
}
