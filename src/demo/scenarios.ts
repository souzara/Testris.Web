// Partidas prontas para a página de demonstração, paradas um passo antes da jogada.
import { createBoard, type Board, type Cell } from '../rules/board';
import { createGame, type GameState } from '../rules/game';
import { pieceBlocks, type Piece, type PieceType } from '../rules/pieces';

interface Scenario {
  /** Identifica a situação no endereço: `/?demo=<nome>`. */
  readonly name: string;
  readonly title: string;
  readonly game: Partial<GameState>;
}

const QUEUE: readonly PieceType[] = ['L', 'S', 'O', 'J', 'Z', 'I', 'T', 'L', 'O', 'S'];
/** Cores dos blocos já fixados, em ciclo. */
const FILL: readonly PieceType[] = ['J', 'J', 'L', 'L', 'S', 'S', 'Z', 'Z', 'O', 'I'];

/** Tabuleiro com as últimas linhas cheias, menos nas colunas informadas, da mais alta à base. */
function boardWithGaps(...rows: number[][]): Board {
  const empty = createBoard();
  const first = empty.length - rows.length;
  return empty.map((row, y) =>
    y < first
      ? row
      : row.map((_, x): Cell => (rows[y - first].includes(x) ? null : FILL[(x + y) % FILL.length])),
  );
}

/** Partida com uma I em pé sobre a coluna vazia da direita. Derrubar limpa as linhas. */
function lines(count: number, overrides: Partial<GameState> = {}): Partial<GameState> {
  return {
    board: boardWithGaps(...Array<number[]>(count).fill([9])),
    piece: { type: 'I', rotation: 'R', x: 7, y: 22 },
    ...overrides,
  };
}

/** Partida com a T já encaixada por uma rotação. Derrubar completa o T-Spin. */
function spin(piece: Pick<Piece, 'rotation' | 'y'>, ...rows: number[][]): Partial<GameState> {
  return { board: boardWithGaps(...rows), piece: { type: 'T', x: 3, ...piece }, rotationKick: 0 };
}

const ALL_BUT_3 = [0, 1, 2, 4, 5, 6, 7, 8, 9];
const pointingUp = { rotation: '0', y: 38 } as const;
const pointingDown = { rotation: '2', y: 37 } as const;
const pointingRight = { rotation: 'R', y: 37 } as const;

const SPIN_TRIPLE = spin(pointingRight, [4], [4, 5], [4]);
/** Repetidas: depois da primeira, outra I entra em jogo para mais quatro linhas. */
const FOUR_LINES = lines(12, { queue: Array<PieceType>(8).fill('I') });

const atLevel = (level: number): Partial<GameState> => ({
  piece: { type: 'T', rotation: '0', x: 3, y: 19 },
  level,
  lines: (level - 1) * 10,
});

export const SCENARIOS: readonly Scenario[] = [
  { name: 'simples', title: 'Simples (básica)', game: lines(1) },
  { name: 'dupla', title: 'Dupla (básica)', game: lines(2) },
  { name: 'tripla', title: 'Tripla (básica)', game: lines(3) },
  { name: 'mini', title: 'T-Spin mini (1)', game: spin(pointingUp, ALL_BUT_3, [0, 3, 4, 5]) },
  { name: 'mini-simples', title: 'T-Spin mini simples (1)', game: spin(pointingUp, ALL_BUT_3, [3, 4, 5]) },
  { name: 't-spin', title: 'T-Spin (2)', game: spin(pointingDown, ALL_BUT_3, [0, 3, 4, 5], [0, 4]) },
  { name: 'quatro', title: 'Quatro linhas (3), três vezes', game: FOUR_LINES },
  { name: 't-spin-simples', title: 'T-Spin simples (3)', game: spin(pointingDown, ALL_BUT_3, [0, 3, 4, 5], [4]) },
  { name: 't-spin-dupla', title: 'T-Spin dupla (3)', game: spin(pointingDown, ALL_BUT_3, [3, 4, 5], [4]) },
  { name: 't-spin-tripla', title: 'T-Spin tripla (4)', game: SPIN_TRIPLE },
  {
    name: 'quatro-dificil',
    title: 'Quatro linhas em sequência difícil',
    game: lines(4, { difficultStreak: true }),
  },
  {
    name: 't-spin-tripla-dificil',
    title: 'T-Spin tripla em sequência difícil',
    game: { ...SPIN_TRIPLE, difficultStreak: true },
  },
  ...[1, 2, 3, 4, 5].map((combo) => ({
    name: `combo-${combo}`,
    title: `Combo ${combo}`,
    game: lines(1, { clearStreak: combo }),
  })),
  { name: 'nivel', title: 'Subida de nível', game: lines(1, { lines: 9 }) },
  {
    name: 'tudo',
    title: 'Quatro linhas com combo 5 e subida de nível',
    game: lines(4, { clearStreak: 5, lines: 16, level: 2 }),
  },
  ...[1, 10, 15].map((level) => ({
    name: `nivel-${level}`,
    title: `Partida no nível ${level}`,
    game: atLevel(level),
  })),
];

/** Partida pausada na situação escolhida. Continuar também libera o áudio. */
export function demoGame(name: string): GameState | undefined {
  const scenario = SCENARIOS.find((candidate) => candidate.name === name);
  if (!scenario) {
    return undefined;
  }
  const game: GameState = {
    ...createGame(),
    status: 'paused',
    queue: QUEUE,
    pieceCount: 1,
    ...scenario.game,
  };
  const rows = game.piece ? pieceBlocks(game.piece).map(([, y]) => y) : [];
  return { ...game, lowestRow: Math.max(...rows) };
}
