import { beforeEach, describe, expect, test } from 'vitest';
import { GestureRecognizer, type GestureTarget } from './gestures';

const BLOCK = 24;
const START = { x: 100, y: 100, time: 1000 };

let gestures: GestureRecognizer;
beforeEach(() => {
  gestures = new GestureRecognizer();
});

/** Posições e tempos relativos ao ponto em que o dedo encostou. */
const down = (target: GestureTarget = 'right', id = 1, at = 0) =>
  gestures.down(id, target, START.x, START.y, START.time + at);
const move = (dx: number, dy: number, at: number, id = 1) =>
  gestures.move(id, START.x + dx, START.y + dy, START.time + at, BLOCK);
const up = (dx: number, dy: number, at: number, id = 1) =>
  gestures.up(id, START.x + dx, START.y + dy, START.time + at, BLOCK);
const tick = (at: number) => gestures.tick(START.time + at);

const columns = (direction: 'left' | 'right', count: number) => ({
  type: 'move',
  direction,
  columns: count,
});

describe('toque', () => {
  test.each([
    ['left', { type: 'rotate', direction: 'left' }],
    ['right', { type: 'rotate', direction: 'right' }],
    ['hold', { type: 'hold' }],
    ['pause', { type: 'pause' }],
  ] as const)('em %s executa a sua ação', (target, action) => {
    down(target);
    expect(up(0, 0, 100)).toEqual([action]);
  });

  test.each([
    [9.9, 250, true],
    [10, 250, false],
    [9.9, 251, false],
  ])('andando %d px em %d ms, é reconhecido: %s', (distance, time, recognized) => {
    for (const target of ['right', 'hold', 'pause'] as const) {
      for (const [dx, dy] of [
        [distance, 0],
        [-distance, 0],
        [0, distance],
        [0, -distance],
      ]) {
        down(target);
        expect(up(dx, dy, time), `${target} ${dx},${dy}`).toHaveLength(recognized ? 1 : 0);
      }
    }
  });

  test('a distância é medida em linha reta', () => {
    down();
    expect(up(7, 7, 100)).toHaveLength(1);
    down();
    expect(up(8, 8, 100)).toEqual([]);
  });

  test('deixa de valer se o dedo andou 10 px e voltou', () => {
    down();
    move(0, 12, 50);
    expect(up(0, 0, 100)).toEqual([]);
    down('hold');
    move(12, 0, 50);
    expect(up(0, 0, 100)).toEqual([]);
  });
});

describe('arrastar para os lados', () => {
  test('cada largura de coluna move uma coluna, sem girar ao soltar', () => {
    down();
    expect(move(23, 0, 50)).toEqual([]);
    expect(move(24, 0, 60)).toEqual([columns('right', 1)]);
    expect(move(47, 0, 70)).toEqual([]);
    expect(move(48, 0, 80)).toEqual([columns('right', 1)]);
    expect(up(48, 0, 90)).toEqual([]);
  });

  test('um só evento pode mover várias colunas, inclusive ao soltar', () => {
    down();
    expect(move(-80, 5, 300)).toEqual([columns('left', 3)]);
    expect(up(-125, 5, 310)).toEqual([columns('left', 2)]);
  });

  test('inverter o sentido conta a partir da última coluna movida', () => {
    down();
    move(48, 0, 50);
    expect(move(25, 0, 60)).toEqual([]);
    expect(move(24, 0, 70)).toEqual([columns('left', 1)]);
  });

  test('descartar o excesso faz a volta contar de onde o dedo está', () => {
    down();
    move(40, 0, 50);
    expect(gestures.pendingDirection).toBe('right');
    gestures.discardExcess();
    expect(gestures.pendingDirection).toBeUndefined();
    expect(move(17, 0, 60)).toEqual([]);
    expect(move(16, 0, 70)).toEqual([columns('left', 1)]);
  });
});

describe('direção', () => {
  test('a diagonal exata conta como vertical', () => {
    down();
    expect(up(48, 48, 200)).toEqual([{ type: 'hardDrop' }]);
    down();
    expect(up(49, 48, 200)).toEqual([columns('right', 2)]);
  });

  test('não muda até o dedo sair da tela', () => {
    down();
    move(12, 0, 50);
    expect(move(12, 200, 100)).toEqual([]);
    expect(tick(400)).toEqual([]);
    expect(up(12, 200, 410)).toEqual([]);

    down();
    move(0, 12, 50);
    expect(move(100, 12, 100)).toEqual([]);
    expect(up(100, 12, 110)).toEqual([]);
  });

  test('arrastar para cima ou segurar sem mover não faz nada', () => {
    down();
    move(0, -12, 50);
    expect(move(0, 100, 100)).toEqual([]);
    expect(tick(300)).toEqual([]);
    expect(up(0, 100, 200)).toEqual([]);

    down();
    expect(tick(5000)).toEqual([]);
    expect(up(0, 0, 5000)).toEqual([]);
  });
});

describe('acelerar e derrubar', () => {
  test.each([
    [47.9, 250, []],
    [48, 250, ['hardDrop']],
    [48, 251, ['startSoftDrop', 'stopSoftDrop']],
    [10, 250, []],
    [10, 251, ['startSoftDrop', 'stopSoftDrop']],
    [9.9, 251, []],
  ])('descer %d px e soltar em %d ms resulta em %j', (distance, time, expected) => {
    down();
    expect(up(0, distance, time).map(({ type }) => type)).toEqual(expected);
  });

  test('acelera com o dedo parado, só depois de 250 ms, e para ao soltar', () => {
    down();
    expect(move(0, 60, 100)).toEqual([]);
    expect(tick(250)).toEqual([]);
    expect(tick(251)).toEqual([{ type: 'startSoftDrop' }]);
    expect(tick(300)).toEqual([]);
    expect(move(0, 0, 400)).toEqual([]);
    expect(up(0, 200, 500)).toEqual([{ type: 'stopSoftDrop' }]);
  });

  test('depois de 250 ms, acelera ao completar 10 px para baixo', () => {
    down();
    expect(move(0, 9, 400)).toEqual([]);
    expect(move(0, 10, 500)).toEqual([{ type: 'startSoftDrop' }]);
  });
});

describe('dois dedos', () => {
  test.each([
    ['arrasta', 24, 0],
    ['desce', 0, 24],
  ])('enquanto o primeiro %s, o segundo só serve para toque', (_, dx, dy) => {
    down('left', 1);
    move(dx, dy, 50, 1);

    for (const [target, type] of [
      ['right', 'rotate'],
      ['hold', 'hold'],
      ['pause', 'pause'],
    ] as const) {
      down(target, 2, 60);
      expect(up(0, 0, 100, 2)).toMatchObject([{ type }]);
    }
    for (const [x, y] of [[100, 0], [0, 100]]) {
      down('right', 2, 60);
      expect(move(x, y, 100, 2)).toEqual([]);
      expect(up(x, y, 120, 2)).toEqual([]);
    }
  });

  test('o segundo não interrompe o primeiro nem assume o gesto depois dele', () => {
    down('left', 1);
    move(24, 0, 50, 1);
    down('right', 2, 60);
    move(50, 0, 70, 2);
    expect(move(48, 0, 80, 1)).toEqual([columns('right', 1)]);
    up(48, 0, 90, 1);
    expect(move(200, 0, 100, 2)).toEqual([]);
    expect(up(200, 0, 110, 2)).toEqual([]);
  });

  test('o segundo conduz a peça se o primeiro só está parado', () => {
    down('left', 1);
    down('right', 2);
    expect(move(24, 0, 50, 2)).toEqual([columns('right', 1)]);
    expect(move(24, 0, 60, 1)).toEqual([]);
  });
});

describe('interrupção', () => {
  test('o cancelamento só para a aceleração', () => {
    down();
    expect(gestures.cancel(1)).toEqual([]);
    down();
    move(0, 60, 100);
    expect(gestures.cancel(1)).toEqual([]);
    expect(up(0, 60, 110)).toEqual([]);
    down();
    move(0, 60, 300);
    expect(gestures.cancel(1)).toEqual([{ type: 'stopSoftDrop' }]);
  });

  test('encerrar tudo ignora os dedos até encostarem de novo', () => {
    down('left', 1);
    move(0, 30, 300, 1);
    down('right', 2);
    expect(gestures.endAll()).toEqual([{ type: 'stopSoftDrop' }]);
    expect(tick(400)).toEqual([]);
    expect(move(100, 30, 400, 1)).toEqual([]);
    expect(up(100, 30, 410, 1)).toEqual([]);
    expect(up(0, 0, 100, 2)).toEqual([]);
    down('left', 1);
    expect(up(0, 0, 100, 1)).toHaveLength(1);
  });
});
