import type { GameController } from './controller';
import { GestureRecognizer, type GestureAction, type GestureTarget } from './gestures';

/**
 * Aplica os gestos à partida. Um gesto vale só para a peça em que começou: quando ela se fixa ou é
 * trocada, ou quando a partida para, todos os gestos terminam.
 */
export class TouchInput {
  private readonly gestures = new GestureRecognizer();
  private pieceCount = 0;

  constructor(private readonly controller: GameController) {}

  /** Acompanha o relógio. Deve ser chamado depois de cada avanço da partida. */
  sync(time: number): void {
    if (this.pieceChanged()) {
      this.end();
      return;
    }
    this.apply(this.gestures.tick(time));
    this.discardBlockedDrag();
  }

  down(id: number, target: GestureTarget, x: number, y: number, time: number): void {
    this.sync(time);
    if (this.controller.game.status === 'playing') {
      this.gestures.down(id, target, x, y, time);
    }
  }

  move(id: number, x: number, y: number, time: number, blockSize: number): void {
    this.sync(time);
    this.apply(this.gestures.move(id, x, y, time, blockSize));
    this.discardBlockedDrag();
  }

  up(id: number, x: number, y: number, time: number, blockSize: number): void {
    this.sync(time);
    this.apply(this.gestures.up(id, x, y, time, blockSize));
  }

  cancel(id: number): void {
    this.apply(this.gestures.cancel(id));
  }

  private pieceChanged(): boolean {
    const { status, pieceCount } = this.controller.game;
    return status !== 'playing' || pieceCount !== this.pieceCount;
  }

  private end(): void {
    this.gestures.endAll();
    this.controller.stopTouchDrop();
    this.pieceCount = this.controller.game.pieceCount;
  }

  private apply(actions: GestureAction[]): void {
    for (const action of actions) {
      this.run(action);
      if (this.pieceChanged()) {
        this.end();
        return;
      }
    }
  }

  private run(action: GestureAction): void {
    switch (action.type) {
      case 'move':
        // Uma coluna por vez: a peça pode encontrar um bloco ou se fixar no meio do arraste.
        for (let i = 0; i < action.columns && !this.pieceChanged(); i++) {
          if (!this.controller.move(action.direction)) {
            this.gestures.discardExcess();
            break;
          }
        }
        break;
      case 'rotate':
        this.controller.press(action.direction === 'left' ? 'rotateLeft' : 'rotateRight');
        break;
      case 'startSoftDrop':
        this.controller.startTouchDrop();
        break;
      case 'stopSoftDrop':
        this.controller.stopTouchDrop();
        break;
      case 'hardDrop':
      case 'hold':
        this.controller.press(action.type);
        break;
      case 'pause':
        this.controller.pause();
        break;
    }
  }

  /** Sem isto, a sobra de menos de uma coluna contra a parede atrasaria a volta. */
  private discardBlockedDrag(): void {
    const direction = this.gestures.pendingDirection;
    if (direction && !this.controller.canMove(direction)) {
      this.gestures.discardExcess();
    }
  }
}
