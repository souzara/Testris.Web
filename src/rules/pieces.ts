export type PieceType = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';
export type Rotation = '0' | 'R' | '2' | 'L';
export type RotationDirection = 'right' | 'left';

/** Devolve um número em [0, 1), como `Math.random`. */
export type Random = () => number;

/** Coluna e linha, com a linha crescendo para baixo. */
export type Point = readonly [x: number, y: number];

export interface Piece {
  readonly type: PieceType;
  readonly rotation: Rotation;
  /** Canto superior esquerdo da caixa da peça no tabuleiro. */
  readonly x: number;
  readonly y: number;
}

export const PIECE_TYPES: readonly PieceType[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

const ROTATIONS: readonly Rotation[] = ['0', 'R', '2', 'L'];

// O bloco mais baixo nasce na última linha oculta (19).
const SPAWN_X = 3;
const SPAWN_Y = 18;

const SPAWN_SHAPES: Record<PieceType, readonly Point[]> = {
  I: [[0, 1], [1, 1], [2, 1], [3, 1]],
  O: [[1, 0], [2, 0], [1, 1], [2, 1]],
  T: [[1, 0], [0, 1], [1, 1], [2, 1]],
  S: [[1, 0], [2, 0], [0, 1], [1, 1]],
  Z: [[0, 0], [1, 0], [1, 1], [2, 1]],
  J: [[0, 0], [0, 1], [1, 1], [2, 1]],
  L: [[2, 0], [0, 1], [1, 1], [2, 1]],
};

const SHAPES = Object.fromEntries(
  PIECE_TYPES.map((type) => [type, allRotations(type)]),
) as Record<PieceType, Record<Rotation, readonly Point[]>>;

function allRotations(type: PieceType): Record<Rotation, readonly Point[]> {
  const spawn = SPAWN_SHAPES[type];
  if (type === 'O') {
    return { '0': spawn, R: spawn, '2': spawn, L: spawn };
  }
  const size = type === 'I' ? 4 : 3;
  const turn = (shape: readonly Point[]) => shape.map(([x, y]): Point => [size - 1 - y, x]);
  const right = turn(spawn);
  const half = turn(right);
  return { '0': spawn, R: right, '2': half, L: turn(half) };
}

type KickTable = Record<string, readonly Point[]>;

// Tabelas do SRS como publicadas: aqui, e só aqui, `y` positivo é para cima.
const KICKS_JLSTZ: KickTable = {
  '0R': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  '2R': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  R0: [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  R2: [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  '2L': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  '0L': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  L2: [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  L0: [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
};

const KICKS_I: KickTable = {
  '0R': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  L2: [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
  R0: [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  '2L': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
  R2: [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  '0L': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
  '2R': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
  L0: [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
};

const NO_KICKS: readonly Point[] = [[0, 0]];

/** Grupo com as sete peças em ordem aleatória, com a mesma chance para todas as ordens. */
export function shuffledBag(random: Random): PieceType[] {
  const remaining = [...PIECE_TYPES];
  return PIECE_TYPES.map(() => remaining.splice(Math.floor(random() * remaining.length), 1)[0]);
}

export function spawnPiece(type: PieceType): Piece {
  return { type, rotation: '0', x: SPAWN_X, y: SPAWN_Y };
}

/** Posições dos quatro blocos da peça no tabuleiro. */
export function pieceBlocks(piece: Piece): Point[] {
  return SHAPES[piece.type][piece.rotation].map(([x, y]): Point => [piece.x + x, piece.y + y]);
}

/** Posições a tentar ao girar a peça, na ordem do SRS. */
export function rotationCandidates(piece: Piece, direction: RotationDirection): Piece[] {
  const step = direction === 'right' ? 1 : 3;
  const rotation = ROTATIONS[(ROTATIONS.indexOf(piece.rotation) + step) % 4];
  return kicksFor(piece.type, piece.rotation + rotation).map(([x, y]) => ({
    type: piece.type,
    rotation,
    x: piece.x + x,
    y: piece.y - y,
  }));
}

function kicksFor(type: PieceType, transition: string): readonly Point[] {
  if (type === 'O') {
    return NO_KICKS;
  }
  return (type === 'I' ? KICKS_I : KICKS_JLSTZ)[transition];
}
