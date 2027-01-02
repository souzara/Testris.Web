// Reconhecimento dos gestos: não depende da página, do relógio nem das regras do jogo.
// Posições e tamanho do bloco em pixels de CSS, tempos em milissegundos.
import type { MoveDirection } from '../rules/game';
import type { RotationDirection } from '../rules/pieces';

/** Distância a partir da qual o dedo deixa de ser um toque e assume uma direção. */
export const DRAG_DISTANCE_PX = 10;
/** Duração máxima de um toque e de um deslize rápido. */
export const QUICK_GESTURE_MS = 250;
/** Descida mínima do deslize rápido, em blocos. */
export const HARD_DROP_BLOCKS = 2;

/** Onde o dedo encostou: uma metade do tabuleiro, a peça guardada ou o ícone de pausa. */
export type GestureTarget = 'left' | 'right' | 'hold' | 'pause';

export type GestureAction =
  | { readonly type: 'move'; readonly direction: MoveDirection; readonly columns: number }
  | { readonly type: 'rotate'; readonly direction: RotationDirection }
  | { readonly type: 'startSoftDrop' }
  | { readonly type: 'stopSoftDrop' }
  | { readonly type: 'hardDrop' }
  | { readonly type: 'hold' }
  | { readonly type: 'pause' };

/**
 * - `undecided`: ainda pode ser um toque.
 * - `horizontal`, `down` e `dropping`: conduz a peça. Só um dedo por vez.
 * - `ignored`: nada mais acontece até o dedo encostar de novo.
 */
type FingerState = 'undecided' | 'horizontal' | 'down' | 'dropping' | 'ignored';

interface Finger {
  readonly target: GestureTarget;
  readonly startX: number;
  readonly startY: number;
  readonly startTime: number;
  x: number;
  y: number;
  /** Posição a partir da qual a próxima coluna é contada. */
  referenceX: number;
  state: FingerState;
}

const TAP_ACTIONS: Record<GestureTarget, GestureAction> = {
  left: { type: 'rotate', direction: 'left' },
  right: { type: 'rotate', direction: 'right' },
  hold: { type: 'hold' },
  pause: { type: 'pause' },
};

export class GestureRecognizer {
  private readonly fingers = new Map<number, Finger>();

  /** Sentido do arraste que ainda não completou uma coluna. */
  get pendingDirection(): MoveDirection | undefined {
    const finger = this.leadingFinger();
    if (finger?.state !== 'horizontal' || finger.x === finger.referenceX) {
      return undefined;
    }
    return finger.x < finger.referenceX ? 'left' : 'right';
  }

  down(id: number, target: GestureTarget, x: number, y: number, time: number): void {
    this.fingers.set(id, {
      target,
      startX: x,
      startY: y,
      startTime: time,
      x,
      y,
      referenceX: x,
      state: 'undecided',
    });
  }

  move(id: number, x: number, y: number, time: number, blockSize: number): GestureAction[] {
    const finger = this.fingers.get(id);
    if (!finger) {
      return [];
    }
    finger.x = x;
    finger.y = y;
    if (finger.state === 'undecided') {
      finger.state = this.chooseDirection(finger);
    }
    return finger.state === 'horizontal'
      ? moveColumns(finger, blockSize)
      : startSoftDrop(finger, time);
  }

  /** Inicia a aceleração de um dedo parado, quando o tempo do deslize rápido termina. */
  tick(time: number): GestureAction[] {
    return [...this.fingers.values()].flatMap((finger) => startSoftDrop(finger, time));
  }

  up(id: number, x: number, y: number, time: number, blockSize: number): GestureAction[] {
    // O último movimento pode vir só aqui.
    const actions = this.move(id, x, y, time, blockSize);
    const finger = this.fingers.get(id);
    if (!finger) {
      return [];
    }
    this.fingers.delete(id);
    const quick = time - finger.startTime <= QUICK_GESTURE_MS;
    if (finger.state === 'dropping') {
      actions.push({ type: 'stopSoftDrop' });
    } else if (finger.state === 'undecided' && quick) {
      actions.push(TAP_ACTIONS[finger.target]);
    } else if (
      finger.state === 'down' &&
      quick &&
      y - finger.startY >= HARD_DROP_BLOCKS * blockSize
    ) {
      actions.push({ type: 'hardDrop' });
    }
    return actions;
  }

  /** Toque interrompido pelo sistema. */
  cancel(id: number): GestureAction[] {
    const finger = this.fingers.get(id);
    this.fingers.delete(id);
    return finger?.state === 'dropping' ? [{ type: 'stopSoftDrop' }] : [];
  }

  /** Encerra os gestos em andamento: cada dedo só volta a agir ao encostar de novo. */
  endAll(): GestureAction[] {
    const dropping = this.leadingFinger()?.state === 'dropping';
    this.fingers.clear();
    return dropping ? [{ type: 'stopSoftDrop' }] : [];
  }

  /** Descarta o arraste além da parede, para a volta contar a partir de onde o dedo está. */
  discardExcess(): void {
    const finger = this.leadingFinger();
    if (finger) {
      finger.referenceX = finger.x;
    }
  }

  /** O dedo que conduz a peça, arrastando, descendo ou acelerando. */
  private leadingFinger(): Finger | undefined {
    return [...this.fingers.values()].find(
      ({ state }) => state === 'horizontal' || state === 'down' || state === 'dropping',
    );
  }

  private chooseDirection({ target, startX, startY, x, y }: Finger): FingerState {
    const dx = x - startX;
    const dy = y - startY;
    if (Math.hypot(dx, dy) < DRAG_DISTANCE_PX) {
      return 'undecided';
    }
    const onBoard = target === 'left' || target === 'right';
    if (!onBoard || this.leadingFinger()) {
      return 'ignored';
    }
    if (Math.abs(dx) > Math.abs(dy)) {
      return 'horizontal';
    }
    return dy > 0 ? 'down' : 'ignored';
  }
}

function moveColumns(finger: Finger, blockSize: number): GestureAction[] {
  const columns = Math.trunc((finger.x - finger.referenceX) / blockSize);
  if (columns === 0) {
    return [];
  }
  finger.referenceX += columns * blockSize;
  return [
    { type: 'move', direction: columns < 0 ? 'left' : 'right', columns: Math.abs(columns) },
  ];
}

function startSoftDrop(finger: Finger, time: number): GestureAction[] {
  if (
    finger.state !== 'down' ||
    finger.y - finger.startY < DRAG_DISTANCE_PX ||
    time - finger.startTime <= QUICK_GESTURE_MS
  ) {
    return [];
  }
  finger.state = 'dropping';
  return [{ type: 'startSoftDrop' }];
}
