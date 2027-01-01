import {
  advance,
  createGame,
  hardDrop,
  holdPiece,
  movePiece,
  pauseGame,
  restartGame,
  resumeGame,
  rotatePiece,
  startGame,
  type GameState,
} from '../rules/game';
import type { Random } from '../rules/pieces';
import type { KeyAction } from './keyboard';
import { LateralRepeat } from './repeat';

/** Junta as teclas presas, o tempo decorrido e as regras. */
export class GameController {
  private state: GameState;
  private readonly repeat = new LateralRepeat();
  private softDropping = false;

  constructor(
    private readonly random: Random,
    initial: GameState = createGame(),
  ) {
    this.state = initial;
  }

  get game(): GameState {
    return this.state;
  }

  /** `repeated` indica a repetição do sistema, que nunca executa uma ação. */
  press(action: KeyAction, repeated = false): void {
    if (repeated) {
      return;
    }
    switch (action) {
      case 'left':
      case 'right':
        if (this.state.status === 'playing') {
          this.repeat.press(action);
          this.adjust(movePiece(this.state, action));
        }
        break;
      case 'softDrop':
        this.softDropping = this.state.status === 'playing';
        break;
      case 'hardDrop':
        this.update(hardDrop(this.state, this.random));
        break;
      case 'rotateRight':
        this.adjust(rotatePiece(this.state, 'right'));
        break;
      case 'rotateLeft':
        this.adjust(rotatePiece(this.state, 'left'));
        break;
      case 'hold':
        this.update(holdPiece(this.state, this.random));
        break;
      case 'togglePause':
        this.update(
          this.state.status === 'paused' ? resumeGame(this.state) : pauseGame(this.state),
        );
        break;
      case 'restart':
        this.update(restartGame(this.state, this.random));
        break;
      case 'start':
        this.update(startGame(this.state, this.random));
        break;
    }
  }

  release(action: KeyAction): void {
    if (action === 'left' || action === 'right') {
      this.repeat.release(action);
    } else if (action === 'softDrop') {
      this.softDropping = false;
    }
  }

  pause(): void {
    this.update(pauseGame(this.state));
  }

  /** Avança o tempo, com cada movimento repetido no seu instante exato dentro do intervalo. */
  advance(elapsedMs: number): void {
    let remaining = elapsedMs;
    while (remaining > 0 && this.state.status === 'playing') {
      const step = Math.min(remaining, this.repeat.timeToNextMs);
      this.update(advance(this.state, step, this.softDropping, this.random));
      const direction = this.repeat.elapse(step);
      if (direction) {
        this.adjust(movePiece(this.state, direction));
      }
      remaining -= step;
    }
  }

  /** Um ajuste pode apoiar uma peça com o tempo já vencido, que então se fixa na hora. */
  private adjust(next: GameState): void {
    this.update(advance(next, 0, false, this.random));
  }

  private update(next: GameState): void {
    this.state = next;
    // Fora da partida, nenhuma tecla fica presa: para agir de novo, precisa de um novo toque.
    if (next.status !== 'playing') {
      this.repeat.clear();
      this.softDropping = false;
    }
  }
}
