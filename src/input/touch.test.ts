import { beforeEach, describe, expect, test } from 'vitest';
import { createBoard } from '../rules/board';
import { createGame, type GameState } from '../rules/game';
import { GameController } from './controller';
import { TouchInput } from './touch';
import type { GestureTarget } from './gestures';

/** Sorteio que começa cada grupo pela peça T, que nasce com a caixa na coluna 3. */
const randomT = () => 2.5 / 7;
const BLOCK = 24;

let controller: GameController;
let touch: TouchInput;
let now: number;

function start(overrides: Partial<GameState> = {}): void {
  const first = new GameController(randomT);
  first.press('start');
  controller = new GameController(randomT, { ...first.game, ...overrides });
  touch = new TouchInput(controller);
  now = 0;
}
beforeEach(() => start());

/** Passa o tempo como a página, com um quadro a cada 16 ms. */
function wait(ms: number): void {
  for (let left = ms; left > 0; left -= 16) {
    const step = Math.min(left, 16);
    now += step;
    controller.advance(step);
    touch.sync(now);
  }
}

const down = (target: GestureTarget = 'right', id = 1) => touch.down(id, target, 0, 0, now);
const move = (x: number, y: number, id = 1) => touch.move(id, x, y, now, BLOCK);
const up = (x: number, y: number, id = 1) => touch.up(id, x, y, now, BLOCK);
const tap = (target: GestureTarget, id = 1) => {
  down(target, id);
  up(0, 0, id);
};

const column = () => controller.game.piece?.x;
const row = () => controller.game.piece?.y;
const rotation = () => controller.game.piece?.rotation;

test('tocar gira para o lado da metade tocada', () => {
  tap('right');
  expect(rotation()).toBe('R');
  tap('left');
  tap('left');
  expect(rotation()).toBe('L');
});

describe('arrastar para os lados', () => {
  test('move coluna por coluna até a parede, e a volta conta do ponto em que o dedo está', () => {
    down();
    move(-BLOCK, 0);
    expect(column()).toBe(2);
    move(-10.4 * BLOCK, 0);
    expect(column()).toBe(0);
    move(-9.5 * BLOCK, 0);
    expect(column()).toBe(0);
    move(-9.4 * BLOCK, 0);
    expect(column()).toBe(1);
    up(-9.4 * BLOCK, 0);
    expect(rotation()).toBe('0');
  });

  test('a sobra de menos de uma coluna contra a parede também é descartada', () => {
    down();
    move(-3 * BLOCK, 0);
    move(-3.5 * BLOCK, 0);
    move(-2.6 * BLOCK, 0);
    expect(column()).toBe(0);
    move(-2.5 * BLOCK, 0);
    expect(column()).toBe(1);
  });

  test('para em um bloco do tabuleiro', () => {
    const board = createBoard().map((cells) => cells.map((cell, x) => (x === 7 ? 'J' : cell)));
    start({ board });
    down();
    move(5 * BLOCK, 0);
    expect(column()).toBe(4);
    move(4 * BLOCK, 0);
    expect(column()).toBe(3);
  });

  test('não aciona a repetição lateral do teclado', () => {
    down();
    move(-BLOCK, 0);
    wait(500);
    expect(column()).toBe(2);
  });
});

describe('descer', () => {
  test('devagar acelera só enquanto o dedo está na tela', () => {
    down();
    move(0, 12);
    wait(240);
    const before = row()!;
    wait(16 + 500);
    const after = row()!;
    expect(after - before).toBeGreaterThanOrEqual(9);
    up(0, 12);
    wait(500);
    expect(row()! - after).toBeLessThanOrEqual(1);
    expect(controller.game.pieceCount).toBe(1);
  });

  test('rápido derruba uma única vez', () => {
    down();
    move(0, 60);
    wait(100);
    up(0, 60);
    expect(controller.game.pieceCount).toBe(2);
    wait(300);
    expect(controller.game.pieceCount).toBe(2);
  });

  test('menos de dois blocos em até 250 ms não faz nada', () => {
    const before = controller.game;
    down();
    move(0, 2 * BLOCK - 1);
    up(0, 2 * BLOCK - 1);
    expect(controller.game).toBe(before);
  });
});

describe('fim do gesto com a troca de peça', () => {
  test('a aceleração não passa para a peça seguinte', () => {
    down();
    move(0, 30);
    while (controller.game.pieceCount === 1) {
      wait(16);
    }
    const first = row()!;
    wait(480);
    expect(row()! - first).toBeLessThanOrEqual(1);
    move(5 * BLOCK, 30);
    up(5 * BLOCK, 30);
    expect(column()).toBe(3);
    tap('right');
    expect(rotation()).toBe('R');
  });

  test('guardar com o segundo dedo encerra o arraste, mas guardar bloqueado não', () => {
    down('left', 1);
    move(BLOCK, 0, 1);
    tap('hold', 2);
    expect(controller.game.held).toBe('T');
    const spawnColumn = column()!;
    move(3 * BLOCK, 0, 1);
    expect(column()).toBe(spawnColumn);

    down('left', 3);
    move(-BLOCK, 0, 3);
    tap('hold', 2);
    move(-2 * BLOCK, 0, 3);
    expect(column()).toBe(spawnColumn - 2);
  });

  test('um arraste de várias colunas não move a peça que entra no meio dele', () => {
    // Peça com o tempo de ajuste vencido: o primeiro movimento a apoia e a fixa.
    const board = createBoard().map((cells, y) =>
      cells.map((cell, x) => (y === 30 && x === 6 ? 'J' : cell)),
    );
    start({
      board,
      piece: { type: 'T', rotation: '0', x: 3, y: 28 },
      lockElapsed: 500,
      lockResets: 15,
      lowestRow: 35,
    });
    down();
    move(4 * BLOCK, 0);
    expect(controller.game.pieceCount).toBe(2);
    expect(column()).toBe(3);
    move(8 * BLOCK, 0);
    expect(column()).toBe(3);
  });
});

test('o segundo dedo gira sem interromper o arraste nem a aceleração do primeiro', () => {
  down('left', 1);
  move(BLOCK, 0, 1);
  tap('right', 2);
  expect(rotation()).toBe('R');
  move(2 * BLOCK, 0, 1);
  expect(column()).toBe(5);
  up(2 * BLOCK, 0, 1);

  down('left', 1);
  move(0, 12, 1);
  wait(260);
  tap('right', 2);
  const before = row()!;
  wait(200);
  expect(row()! - before).toBeGreaterThanOrEqual(3);
});

test('um toque interrompido não gira nem derruba, e a aceleração para', () => {
  const before = controller.game;
  down();
  touch.cancel(1);
  down();
  move(0, 60);
  touch.cancel(1);
  expect(controller.game).toBe(before);

  down();
  move(0, 60);
  wait(300);
  touch.cancel(1);
  const stopped = row()!;
  wait(500);
  expect(row()! - stopped).toBeLessThanOrEqual(1);
});

test('pausar encerra o gesto, e continuar exige um novo toque', () => {
  down('left', 1);
  move(0, 30, 1);
  wait(300);
  tap('pause', 2);
  expect(controller.game.status).toBe('paused');
  controller.press('togglePause');
  const before = { x: column(), y: row()! };
  wait(500);
  move(3 * BLOCK, 30, 1);
  up(3 * BLOCK, 30, 1);
  expect(column()).toBe(before.x);
  expect(row()! - before.y).toBeLessThanOrEqual(1);
});

test('um dedo que encostou fora da partida não age quando ela começa', () => {
  controller = new GameController(randomT, createGame());
  touch = new TouchInput(controller);
  down();
  controller.press('start');
  up(0, 0);
  expect(rotation()).toBe('0');
});
