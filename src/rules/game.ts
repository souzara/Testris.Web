// Regras do jogo: este módulo não pode depender do desenho, do Canvas nem da página.
import { clearLines, createBoard, fits, HIDDEN_ROWS, placePiece, type Board } from './board';
import {
  drawPieceType,
  pieceBlocks,
  rotationCandidates,
  spawnPiece,
  type Piece,
  type Random,
  type RotationDirection,
} from './pieces';

export type GameStatus = 'ready' | 'playing' | 'paused' | 'gameOver';
export type MoveDirection = 'left' | 'right';

export interface GameState {
  readonly status: GameStatus;
  readonly board: Board;
  /** Peça em queda. Só existe com a partida em andamento ou pausada. */
  readonly piece: Piece | null;
  readonly score: number;
  readonly level: number;
  readonly lines: number;
  /** Fração já percorrida da próxima linha de queda, de 0 a 1. */
  readonly fallProgress: number;
  /** Tempo de ajuste já gasto, em milissegundos. */
  readonly lockElapsed: number;
  readonly lockResets: number;
  /** Linha mais baixa já alcançada pelo bloco inferior da peça. */
  readonly lowestRow: number;
}

export const LOCK_DELAY_MS = 500;
export const MAX_LOCK_RESETS = 15;

const MAX_SPEED_LEVEL = 15;
const SOFT_DROP_FACTOR = 20;
const LINES_PER_LEVEL = 10;
const LINE_POINTS = [0, 100, 300, 500, 800];
const SOFT_DROP_POINTS = 1;
const HARD_DROP_POINTS = 2;

/** Absorve o erro de arredondamento ao somar frações de milissegundo. */
const TIME_TOLERANCE_MS = 1e-6;

export function createGame(): GameState {
  return {
    status: 'ready',
    board: createBoard(),
    piece: null,
    score: 0,
    level: 1,
    lines: 0,
    fallProgress: 0,
    lockElapsed: 0,
    lockResets: 0,
    lowestRow: 0,
  };
}

/** Inicia a partida a partir da abertura ou do fim de jogo. */
export function startGame(state: GameState, random: Random): GameState {
  return state.status === 'ready' || state.status === 'gameOver' ? newGame(random) : state;
}

export function restartGame(state: GameState, random: Random): GameState {
  return state.status === 'paused' ? newGame(random) : state;
}

export function pauseGame(state: GameState): GameState {
  return state.status === 'playing' ? { ...state, status: 'paused' } : state;
}

export function resumeGame(state: GameState): GameState {
  return state.status === 'paused' ? { ...state, status: 'playing' } : state;
}

export function movePiece(state: GameState, direction: MoveDirection): GameState {
  if (state.status !== 'playing' || !state.piece) {
    return state;
  }
  const moved = { ...state.piece, x: state.piece.x + (direction === 'left' ? -1 : 1) };
  return fits(state.board, moved) ? adjustPiece(state, state.piece, moved) : state;
}

export function rotatePiece(state: GameState, direction: RotationDirection): GameState {
  if (state.status !== 'playing' || !state.piece) {
    return state;
  }
  const rotated = rotationCandidates(state.piece, direction).find((piece) =>
    fits(state.board, piece),
  );
  return rotated ? adjustPiece(state, state.piece, rotated) : state;
}

export function hardDrop(state: GameState, random: Random): GameState {
  if (state.status !== 'playing' || !state.piece) {
    return state;
  }
  let piece = state.piece;
  while (!isGrounded(state.board, piece)) {
    piece = oneRowDown(piece);
  }
  const distance = piece.y - state.piece.y;
  const score = state.score + distance * HARD_DROP_POINTS;
  return lockPiece({ ...state, score }, piece, random);
}

/**
 * Aplica o tempo decorrido, um evento por vez (próxima linha ou fim do ajuste). Assim, o
 * resultado não depende de como o tempo foi dividido em quadros.
 */
export function advance(
  state: GameState,
  elapsedMs: number,
  softDropping: boolean,
  random: Random,
): GameState {
  let current = state;
  let remaining = elapsedMs;

  while (current.status === 'playing' && current.piece) {
    const grounded = isGrounded(current.board, current.piece);
    const lockTimeLeft = LOCK_DELAY_MS - current.lockElapsed;

    if (grounded && lockTimeLeft <= TIME_TOLERANCE_MS) {
      current = lockPiece(current, current.piece, random);
      continue;
    }
    if (remaining <= 0) {
      break;
    }
    if (grounded) {
      const step = Math.min(remaining, lockTimeLeft);
      current = { ...current, lockElapsed: current.lockElapsed + step };
      remaining -= step;
      continue;
    }

    const rowMs = fallIntervalMs(current.level) / (softDropping ? SOFT_DROP_FACTOR : 1);
    const timeToNextRow = (1 - current.fallProgress) * rowMs;
    const reachesRow = remaining >= timeToNextRow - TIME_TOLERANCE_MS;
    const step = reachesRow ? timeToNextRow : remaining;
    // Com os reinícios esgotados, o tempo de ajuste corre mesmo fora do apoio.
    if (current.lockResets >= MAX_LOCK_RESETS) {
      current = { ...current, lockElapsed: current.lockElapsed + step };
    }
    if (reachesRow) {
      const score = current.score + (softDropping ? SOFT_DROP_POINTS : 0);
      current = trackLowestRow({ ...current, score, fallProgress: 0 }, oneRowDown(current.piece!));
    } else {
      current = { ...current, fallProgress: current.fallProgress + step / rowMs };
    }
    remaining -= step;
  }
  return current;
}

export function fallIntervalMs(level: number): number {
  const steps = Math.min(level, MAX_SPEED_LEVEL) - 1;
  return 1000 * (0.8 - steps * 0.007) ** steps;
}

function newGame(random: Random): GameState {
  return spawnNext({ ...createGame(), status: 'playing' }, random);
}

function oneRowDown(piece: Piece): Piece {
  return { ...piece, y: piece.y + 1 };
}

function isGrounded(board: Board, piece: Piece): boolean {
  return !fits(board, oneRowDown(piece));
}

function bottomRow(piece: Piece): number {
  return Math.max(...pieceBlocks(piece).map(([, y]) => y));
}

/** Aplica um movimento ou rotação que coube, gastando um reinício se a peça estava apoiada. */
function adjustPiece(state: GameState, from: Piece, to: Piece): GameState {
  const resets = state.lockResets < MAX_LOCK_RESETS && isGrounded(state.board, from);
  return trackLowestRow(
    resets ? { ...state, lockElapsed: 0, lockResets: state.lockResets + 1 } : state,
    to,
  );
}

/** Troca a posição da peça e renova o ajuste se ela chegou à sua linha mais baixa. */
function trackLowestRow(state: GameState, piece: Piece): GameState {
  const row = bottomRow(piece);
  return row > state.lowestRow
    ? { ...state, piece, lowestRow: row, lockElapsed: 0, lockResets: 0 }
    : { ...state, piece };
}

function lockPiece(state: GameState, piece: Piece, random: Random): GameState {
  const placed = placePiece(state.board, piece);
  if (bottomRow(piece) < HIDDEN_ROWS) {
    return { ...state, status: 'gameOver', board: placed, piece: null };
  }
  const { board, cleared } = clearLines(placed);
  const lines = state.lines + cleared;
  return spawnNext(
    {
      ...state,
      board,
      lines,
      score: state.score + LINE_POINTS[cleared] * state.level,
      level: Math.floor(lines / LINES_PER_LEVEL) + 1,
    },
    random,
  );
}

function spawnNext(state: GameState, random: Random): GameState {
  const spawned = spawnPiece(drawPieceType(random));
  if (!fits(state.board, spawned)) {
    return { ...state, status: 'gameOver', piece: null };
  }
  const piece = isGrounded(state.board, spawned) ? spawned : oneRowDown(spawned);
  return {
    ...state,
    piece,
    fallProgress: 0,
    lockElapsed: 0,
    lockResets: 0,
    lowestRow: bottomRow(piece),
  };
}
