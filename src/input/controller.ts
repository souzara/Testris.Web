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
  type MoveDirection,
} from '../rules/game';
import type { GameEvent } from '../rules/events';
import type { Random } from '../rules/pieces';
import type { KeyAction } from './keyboard';
import { LateralRepeat } from './repeat';

/** Junta as teclas presas, as ações do toque, o tempo decorrido e as regras. */
export class GameController {
  private state: GameState;
  private readonly repeat = new LateralRepeat();
  private softDropping = false;
  /** Número da peça acelerada pelo toque. A aceleração não passa para a seguinte. */
  private touchDropPiece: number | undefined;
  private events: GameEvent[] = [];

  constructor(
    private readonly random: Random,
    initial: GameState = createGame(),
    /** Chamado uma única vez por partida, quando ela chega ao fim de jogo. */
    private readonly onGameOver?: (game: GameState) => void,
  ) {
    this.state = initial;
  }

  get game(): GameState {
    return this.state;
  }

  /** Entrega, uma única vez e na ordem, o que aconteceu desde a última chamada. */
  takeEvents(): GameEvent[] {
    const events = this.events;
    this.events = [];
    return events;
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

  /** Volta do fim de jogo para a tela inicial. */
  showStart(): void {
    if (this.state.status === 'gameOver') {
      this.update(createGame());
    }
  }

  /** Move uma coluna, sem a repetição lateral do teclado, e informa se a peça se moveu. */
  move(direction: MoveDirection): boolean {
    const moved = movePiece(this.state, direction);
    if (moved === this.state) {
      return false;
    }
    this.adjust(moved);
    return true;
  }

  canMove(direction: MoveDirection): boolean {
    return movePiece(this.state, direction) !== this.state;
  }

  startTouchDrop(): void {
    if (this.state.status === 'playing') {
      this.touchDropPiece = this.state.pieceCount;
    }
  }

  stopTouchDrop(): void {
    this.touchDropPiece = undefined;
  }

  /** Avança o tempo, com cada movimento repetido no seu instante exato dentro do intervalo. */
  advance(elapsedMs: number): void {
    let remaining = elapsedMs;
    while (remaining > 0 && this.state.status === 'playing') {
      const step = Math.min(remaining, this.repeat.timeToNextMs);
      this.update(this.fall(step));
      const direction = this.repeat.elapse(step);
      if (direction) {
        this.adjust(movePiece(this.state, direction));
      }
      remaining -= step;
    }
  }

  /** Com ↓ pressionada, a aceleração vale para qualquer peça. Pelo toque, só para a dele. */
  private fall(elapsedMs: number): GameState {
    return this.softDropping || this.touchDropPiece === undefined
      ? advance(this.state, elapsedMs, this.softDropping, this.random)
      : advance(this.state, elapsedMs, true, this.random, this.touchDropPiece);
  }

  /** Um ajuste pode apoiar uma peça com o tempo já vencido, que então se fixa na hora. */
  private adjust(next: GameState): void {
    this.update(advance(next, 0, false, this.random));
  }

  private update(next: GameState): void {
    const ended = next.status === 'gameOver' && this.state.status !== 'gameOver';
    if (next.events.length > 0) {
      this.events.push(...next.events);
      next = { ...next, events: [] };
    }
    this.state = next;
    // Fora da partida, nenhuma tecla fica presa: para agir de novo, precisa de um novo toque.
    if (next.status !== 'playing') {
      this.repeat.clear();
      this.softDropping = false;
      this.touchDropPiece = undefined;
    }
    if (ended) {
      this.onGameOver?.(next);
    }
  }
}
