import { describe, expect, test } from 'vitest';
import { createGame, type GameState } from '../rules/game';
import { GameController } from './controller';
import type { KeyAction } from './keyboard';

/** Sorteio que começa cada grupo pela peça T. Toda peça nasce com a caixa na coluna 3. */
const randomT = () => 2.5 / 7;

function started(): GameController {
  const controller = new GameController(randomT);
  controller.press('start');
  return controller;
}

const column = (controller: GameController) => controller.game.piece?.x;
const row = (controller: GameController) => controller.game.piece?.y;

describe('repetição lateral', () => {
  test('move na hora, repete após 170 ms e depois a cada 30 ms', () => {
    const controller = started();
    controller.press('left');
    expect(column(controller)).toBe(2);
    controller.advance(169);
    expect(column(controller)).toBe(2);
    controller.advance(1);
    expect(column(controller)).toBe(1);
    controller.advance(30);
    expect(column(controller)).toBe(0);
  });

  test('um só avanço aplica todas as repetições do intervalo', () => {
    const controller = started();
    controller.press('right');
    controller.advance(200);
    expect(column(controller)).toBe(6);
  });

  test('com as duas direções, vale a última pressionada', () => {
    const controller = started();
    controller.press('left');
    controller.press('right');
    expect(column(controller)).toBe(3);
    controller.advance(170);
    expect(column(controller)).toBe(4);
    controller.release('right');
    expect(column(controller)).toBe(4);
    controller.advance(170);
    expect(column(controller)).toBe(3);
  });

  test('continua de uma peça para a próxima', () => {
    const controller = started();
    controller.press('left');
    controller.advance(160);
    controller.press('hardDrop');
    expect(column(controller)).toBe(3);
    controller.advance(10);
    expect(column(controller)).toBe(2);
  });

  test('queda e movimento dão o mesmo resultado a 60 Hz e a 144 Hz', () => {
    const play = (hz: number) => {
      const controller = started();
      const hold = (action: KeyAction, seconds: number) => {
        controller.press(action);
        for (let frame = 0; frame < hz * seconds; frame++) {
          controller.advance(1000 / hz);
        }
        controller.release(action);
      };
      hold('left', 1);
      hold('softDrop', 1);
      hold('right', 1);
      return controller.game;
    };
    const slow = play(60);
    const fast = play(144);
    expect(slow.piece).toEqual(fast.piece);
    expect(slow.board).toEqual(fast.board);
    expect(slow.score).toBe(fast.score);
  });
});

describe('teclas presas', () => {
  test('a repetição do sistema nunca executa uma ação', () => {
    const controller = new GameController(randomT);
    controller.press('start', true);
    expect(controller.game.status).toBe('ready');
    controller.press('start');
    const before = controller.game;
    for (const action of ['left', 'softDrop', 'hardDrop', 'rotateRight', 'rotateLeft', 'hold', 'togglePause'] as const) {
      controller.press(action, true);
    }
    expect(controller.game).toEqual(before);
    controller.press('togglePause');
    controller.press('togglePause', true);
    controller.press('restart', true);
    expect(controller.game.status).toBe('paused');
  });

  test('acelerar vale enquanto a tecla está pressionada', () => {
    const controller = started();
    controller.press('softDrop');
    controller.advance(100);
    expect(row(controller)).toBe(21);
    controller.release('softDrop');
    controller.advance(100);
    expect(row(controller)).toBe(21);
  });

  test('pausar limpa as teclas, e elas precisam de um novo toque', () => {
    const controller = started();
    controller.press('left');
    controller.press('softDrop');
    controller.pause();
    controller.press('right');
    controller.press('softDrop');
    controller.advance(5000);
    controller.press('togglePause');
    controller.advance(500);
    expect(controller.game).toMatchObject({ status: 'playing', score: 0, piece: { x: 2, y: 19 } });
  });

  test('o fim da partida limpa as teclas', () => {
    const controller = started();
    while (controller.game.status === 'playing') {
      controller.press('left');
      controller.press('hardDrop');
    }
    controller.press('start');
    controller.advance(500);
    expect(controller.game).toMatchObject({ status: 'playing', piece: { x: 3, y: 19 } });
  });
});

describe('peça guardada', () => {
  test('a tecla guarda a peça e só volta a agir depois da fixação', () => {
    const controller = started();
    const [next] = controller.game.queue;
    controller.press('hold');
    expect(controller.game).toMatchObject({ held: 'T', piece: { type: next } });
    const before = controller.game;
    controller.press('hold');
    expect(controller.game).toBe(before);
    controller.press('hardDrop');
    controller.press('hold');
    expect(controller.game).toMatchObject({ held: before.queue[0], piece: { type: 'T' } });
  });
});

describe('ciclo da partida', () => {
  test('R só reinicia na pausa', () => {
    const controller = started();
    controller.press('hardDrop');
    const before = controller.game;
    controller.press('restart');
    expect(controller.game).toBe(before);
    controller.press('togglePause');
    controller.press('restart');
    expect(controller.game).toEqual(started().game);
  });

  test('a pausa automática só vale durante a partida', () => {
    const ready = new GameController(randomT);
    ready.pause();
    expect(ready.game.status).toBe('ready');

    const controller = started();
    controller.pause();
    controller.pause();
    expect(controller.game.status).toBe('paused');
  });

  test('uma peça com o tempo vencido no ar se fixa quando um movimento a apoia', () => {
    // Livre na coluna 6 e apoiada na coluna 7, sobre um bloco na parede direita.
    const game = createGame();
    const initial: GameState = {
      ...game,
      status: 'playing',
      board: game.board.map((cells, y) =>
        y === 32 ? cells.map((_, x) => (x === 9 ? 'I' : null)) : cells,
      ),
      piece: { type: 'T', rotation: '0', x: 6, y: 30 },
      lowestRow: 31,
      lockResets: 15,
      lockElapsed: 600,
    };
    const controller = new GameController(randomT, initial);
    controller.press('right');
    expect(controller.game.board[31][9]).toBe('T');
  });
});

describe('ações do toque', () => {
  test('mover informa se a peça se moveu, e consultar não altera o estado', () => {
    const controller = started();
    for (const expected of [2, 1, 0]) {
      expect(controller.canMove('left')).toBe(true);
      expect(controller.move('left')).toBe(true);
      expect(column(controller)).toBe(expected);
    }
    const before = controller.game;
    expect(controller.canMove('left')).toBe(false);
    expect(controller.move('left')).toBe(false);
    expect(controller.game).toBe(before);
  });

  test('a aceleração do toque e a da tecla são independentes', () => {
    const controller = started();
    const fallen = (ms: number) => {
      const before = row(controller)!;
      controller.advance(ms);
      return row(controller)! - before;
    };
    controller.press('softDrop');
    controller.startTouchDrop();
    controller.stopTouchDrop();
    expect(fallen(100)).toBe(2);
    controller.startTouchDrop();
    controller.release('softDrop');
    expect(fallen(100)).toBe(2);
    controller.stopTouchDrop();
    expect(fallen(100)).toBe(0);
  });

  test('a aceleração do toque termina com a peça, mesmo em um só avanço', () => {
    const touch = started();
    touch.startTouchDrop();
    // 19 linhas a 50 ms e 500 ms de ajuste, mais 400 ms da peça seguinte.
    touch.advance(19 * 50 + 500 + 400);
    expect(touch.game.pieceCount).toBe(2);
    expect(touch.game.score).toBe(19);

    const keyboard = started();
    keyboard.press('softDrop');
    keyboard.advance(19 * 50 + 500 + 400);
    expect(keyboard.game.score).toBe(19 + 8);
  });

  test('pausar encerra a aceleração do toque', () => {
    const controller = started();
    controller.startTouchDrop();
    controller.pause();
    controller.press('togglePause');
    controller.advance(400);
    expect(controller.game.score).toBe(0);
  });
});

describe('fim de jogo', () => {
  function withEnding() {
    const ended: GameState[] = [];
    const controller = new GameController(randomT, createGame(), (game) => ended.push(game));
    controller.press('start');
    const lose = () => {
      while (controller.game.status === 'playing') {
        controller.press('hardDrop');
      }
    };
    return { controller, ended, lose };
  }

  test('é avisado uma única vez por partida, antes de a seguinte começar', () => {
    const { controller, ended, lose } = withEnding();
    lose();
    const first = controller.game;
    controller.press('start');
    expect(ended).toEqual([first]);
    expect(first.score).toBeGreaterThan(0);
    lose();
    controller.press('hardDrop');
    controller.advance(1000);
    expect(ended).toHaveLength(2);
  });

  test('não é avisado ao pausar nem ao reiniciar', () => {
    const { controller, ended } = withEnding();
    controller.press('hardDrop');
    controller.press('togglePause');
    controller.press('restart');
    expect(ended).toEqual([]);
  });

  test('volta para a tela inicial só a partir do fim de jogo', () => {
    const { controller, lose } = withEnding();
    controller.showStart();
    expect(controller.game.status).toBe('playing');
    lose();
    controller.showStart();
    expect(controller.game).toEqual(createGame());
  });
});

describe('acontecimentos', () => {
  const types = (controller: GameController) => controller.takeEvents().map(({ type }) => type);

  test('são entregues uma única vez, na ordem, mesmo vários no mesmo avanço', () => {
    const controller = started();
    controller.press('left');
    controller.advance(200);
    controller.press('rotateRight');
    controller.press('hardDrop');
    expect(types(controller)).toEqual(['start', 'move', 'move', 'move', 'rotate', 'lock']);
    expect(types(controller)).toEqual([]);
    expect(controller.game.events).toEqual([]);
  });

  test('verificar se a peça pode mover não gera acontecimento', () => {
    const controller = started();
    controller.takeEvents();
    expect(controller.canMove('left')).toBe(true);
    controller.press('softDrop');
    controller.advance(300);
    expect(types(controller)).toEqual([]);
  });

  test('o que aconteceu antes da pausa continua na fila', () => {
    const controller = started();
    controller.press('left');
    controller.pause();
    expect(types(controller)).toEqual(['start', 'move']);
  });
});
