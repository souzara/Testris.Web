// Regras do jogo: este módulo não pode depender do desenho, do Canvas nem da página.
import { clearLines, createBoard, fits, HIDDEN_ROWS, placePiece, type Board } from './board';
import type { ClearedRow, GameEvent } from './events';
import {
  pieceBlocks,
  rotationCandidates,
  shuffledBag,
  spawnPiece,
  type Piece,
  type PieceType,
  type Random,
  type RotationDirection,
} from './pieces';
import { comboNumber, scorePlay, type Streaks } from './scoring';
import { detectTSpin, type TSpin } from './t-spin';

export type GameStatus = 'ready' | 'playing' | 'paused' | 'gameOver';
export type MoveDirection = 'left' | 'right';

/** Peça fixada que limpou linhas ou foi T-Spin. */
export interface Play {
  readonly spin: TSpin;
  readonly lines: number;
  readonly difficultBonus: boolean;
  /** Se a jogada anterior era igual e ainda estava no seu tempo de exibição. */
  readonly repeated: boolean;
}

export interface GameState extends Streaks {
  readonly status: GameStatus;
  readonly board: Board;
  /** Peça em queda. Só existe com a partida em andamento ou pausada. */
  readonly piece: Piece | null;
  /** Quantas peças já entraram em jogo na partida. Identifica a peça atual. */
  readonly pieceCount: number;
  /** Próximas peças, na ordem em que entram. */
  readonly queue: readonly PieceType[];
  readonly held: PieceType | null;
  /** Se a troca já foi usada e está bloqueada até a peça em jogo se fixar. */
  readonly holdUsed: boolean;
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
  /** Ajuste do SRS usado pela rotação, ou `null` se a última ação não foi uma rotação. */
  readonly rotationKick: number | null;
  readonly lastPlay: Play | null;
  /** Tempo de partida desde a última jogada, em milissegundos. */
  readonly playElapsed: number;
  /** O que aconteceu, em ordem, e ainda não foi entregue pelo controlador. */
  readonly events: readonly GameEvent[];
}

/** Quantidade de próximas peças mostradas, sempre disponível na fila durante a partida. */
export const NEXT_COUNT = 5;

export const LOCK_DELAY_MS = 500;
export const MAX_LOCK_RESETS = 15;
export const PLAY_VISIBLE_MS = 2000;
/** Intervalo sem o nome que separa duas jogadas iguais seguidas. */
export const REPEATED_PLAY_GAP_MS = 100;

const MAX_SPEED_LEVEL = 15;
const SOFT_DROP_FACTOR = 20;
const LINES_PER_LEVEL = 10;
const SOFT_DROP_POINTS = 1;
const HARD_DROP_POINTS = 2;

/** Absorve o erro de arredondamento ao somar frações de milissegundo. */
const TIME_TOLERANCE_MS = 1e-6;

export function createGame(): GameState {
  return {
    status: 'ready',
    board: createBoard(),
    piece: null,
    pieceCount: 0,
    queue: [],
    held: null,
    holdUsed: false,
    score: 0,
    level: 1,
    lines: 0,
    fallProgress: 0,
    lockElapsed: 0,
    lockResets: 0,
    lowestRow: 0,
    rotationKick: null,
    clearStreak: 0,
    difficultStreak: false,
    lastPlay: null,
    playElapsed: 0,
    events: [],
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
  return fits(state.board, moved)
    ? adjustPiece(withEvent({ ...state, rotationKick: null }, { type: 'move' }), state.piece, moved)
    : state;
}

export function rotatePiece(state: GameState, direction: RotationDirection): GameState {
  if (state.status !== 'playing' || !state.piece) {
    return state;
  }
  const candidates = rotationCandidates(state.piece, direction);
  const rotationKick = candidates.findIndex((piece) => fits(state.board, piece));
  return rotationKick >= 0
    ? adjustPiece(
        withEvent({ ...state, rotationKick }, { type: 'rotate' }),
        state.piece,
        candidates[rotationKick],
      )
    : state;
}

/** Guarda a peça atual e traz a guardada ou, na primeira vez, a próxima da fila. */
export function holdPiece(state: GameState, random: Random): GameState {
  if (state.status !== 'playing' || !state.piece || state.holdUsed) {
    return state;
  }
  const next = withEvent({ ...state, held: state.piece.type, holdUsed: true }, { type: 'hold' });
  return state.held ? spawn(next, state.held) : spawnNext(next, random);
}

/** Posição em que a peça se fixaria se fosse derrubada agora. */
export function dropPosition(board: Board, piece: Piece): Piece {
  let dropped = piece;
  while (!isGrounded(board, dropped)) {
    dropped = oneRowDown(dropped);
  }
  return dropped;
}

export function hardDrop(state: GameState, random: Random): GameState {
  if (state.status !== 'playing' || !state.piece) {
    return state;
  }
  const piece = dropPosition(state.board, state.piece);
  const distance = piece.y - state.piece.y;
  const score = state.score + distance * HARD_DROP_POINTS;
  const rotationKick = distance > 0 ? null : state.rotationKick;
  return lockPiece({ ...state, score, rotationKick }, piece, random, state.piece);
}

/**
 * Aplica o tempo decorrido, um evento por vez (próxima linha ou fim do ajuste). Assim, o
 * resultado não depende de como o tempo foi dividido em quadros.
 *
 * Com `softDropPiece`, a aceleração só vale para a peça com esse `pieceCount`.
 */
export function advance(
  state: GameState,
  elapsedMs: number,
  softDropping: boolean,
  random: Random,
  softDropPiece?: number,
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
      current = {
        ...current,
        lockElapsed: current.lockElapsed + step,
        playElapsed: current.playElapsed + step,
      };
      remaining -= step;
      continue;
    }

    const accelerated =
      softDropping && (softDropPiece === undefined || softDropPiece === current.pieceCount);
    const rowMs = fallIntervalMs(current.level) / (accelerated ? SOFT_DROP_FACTOR : 1);
    const timeToNextRow = (1 - current.fallProgress) * rowMs;
    const reachesRow = remaining >= timeToNextRow - TIME_TOLERANCE_MS;
    const step = reachesRow ? timeToNextRow : remaining;
    current = { ...current, playElapsed: current.playElapsed + step };
    // Com os reinícios esgotados, o tempo de ajuste corre mesmo fora do apoio.
    if (current.lockResets >= MAX_LOCK_RESETS) {
      current = { ...current, lockElapsed: current.lockElapsed + step };
    }
    if (reachesRow) {
      const score = current.score + (accelerated ? SOFT_DROP_POINTS : 0);
      current = trackLowestRow(
        { ...current, score, fallProgress: 0, rotationKick: null },
        oneRowDown(current.piece!),
      );
    } else {
      current = { ...current, fallProgress: current.fallProgress + step / rowMs };
    }
    remaining -= step;
  }
  return current;
}

/** Última jogada, enquanto o seu nome deve aparecer na tela. */
export function visiblePlay(state: GameState): Play | null {
  const { lastPlay, playElapsed } = state;
  if (!lastPlay || !isPlayShowing(state)) {
    return null;
  }
  // Só a partida em andamento esconde: a pausa ou o fim de jogo no intervalo mostram o nome.
  const inGap =
    lastPlay.repeated &&
    state.status === 'playing' &&
    playElapsed < REPEATED_PLAY_GAP_MS - TIME_TOLERANCE_MS;
  return inGap ? null : lastPlay;
}

function isPlayShowing(state: GameState): boolean {
  return state.playElapsed < PLAY_VISIBLE_MS - TIME_TOLERANCE_MS;
}

export function fallIntervalMs(level: number): number {
  const steps = Math.min(level, MAX_SPEED_LEVEL) - 1;
  return 1000 * (0.8 - steps * 0.007) ** steps;
}

function newGame(random: Random): GameState {
  return spawnNext(withEvent({ ...createGame(), status: 'playing' }, { type: 'start' }), random);
}

function withEvent(state: GameState, event: GameEvent): GameState {
  return { ...state, events: [...state.events, event] };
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

/** `droppedFrom` é a posição de onde a peça foi derrubada, se ela não se fixou sozinha. */
function lockPiece(
  before: GameState,
  piece: Piece,
  random: Random,
  droppedFrom?: Piece,
): GameState {
  const state = withEvent(before, {
    type: 'lock',
    piece,
    from: droppedFrom ?? piece,
    dropped: droppedFrom !== undefined,
  });
  const placed = placePiece(state.board, piece);
  if (bottomRow(piece) < HIDDEN_ROWS) {
    return endGame({ ...state, board: placed });
  }
  const spin = detectTSpin(state.board, piece, state.rotationKick);
  const { board, cleared } = clearLines(placed);
  const lines = state.lines + cleared;
  const { points, clearStreak, difficultStreak, difficultBonus } = scorePlay(
    spin,
    cleared,
    state.level,
    state,
  );
  let locked: GameState = {
    ...state,
    board,
    lines,
    score: state.score + points,
    level: Math.floor(lines / LINES_PER_LEVEL) + 1,
    clearStreak,
    difficultStreak,
    holdUsed: false,
  };
  if (cleared > 0 || spin !== 'none') {
    locked = recordPlay(locked, spin, completeRows(placed), difficultBonus);
  }
  if (locked.level > state.level) {
    locked = withEvent(locked, { type: 'levelUp', level: locked.level });
  }
  return spawnNext(locked, random);
}

function completeRows(board: Board): ClearedRow[] {
  return board.flatMap((cells, row) => (cells.includes(null) ? [] : [{ row, cells }]));
}

function endGame(state: GameState): GameState {
  return withEvent({ ...state, status: 'gameOver', piece: null }, { type: 'gameOver' });
}

function recordPlay(
  state: GameState,
  spin: TSpin,
  rows: readonly ClearedRow[],
  difficultBonus: boolean,
): GameState {
  const lines = rows.length;
  const previous = state.lastPlay;
  const repeated =
    previous?.spin === spin && previous.lines === lines && isPlayShowing(state);
  const play: Play = { spin, lines, difficultBonus, repeated };
  return withEvent(
    { ...state, lastPlay: play, playElapsed: 0 },
    { type: 'play', play, rows, combo: comboNumber(state.clearStreak) },
  );
}

function spawnNext(state: GameState, random: Random): GameState {
  const queue = [...state.queue];
  while (queue.length <= NEXT_COUNT) {
    queue.push(...shuffledBag(random));
  }
  const [type, ...rest] = queue;
  const next = spawn({ ...state, queue: rest }, type);
  // A peça que não coube não entrou em jogo: a fila continua como estava.
  return next.status === 'gameOver' ? { ...next, queue: state.queue } : next;
}

function spawn(state: GameState, type: PieceType): GameState {
  const spawned = spawnPiece(type);
  if (!fits(state.board, spawned)) {
    return endGame(state);
  }
  const piece = isGrounded(state.board, spawned) ? spawned : oneRowDown(spawned);
  return {
    ...state,
    piece,
    pieceCount: state.pieceCount + 1,
    fallProgress: 0,
    lockElapsed: 0,
    lockResets: 0,
    lowestRow: bottomRow(piece),
    rotationKick: null,
  };
}
