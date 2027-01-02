import { expect, test, type Page } from '@playwright/test';
import {
  blocks,
  expectPlaying,
  expectStats,
  FRAME_MS,
  gameOver,
  paused,
  ready,
  shownPieces,
  spawned,
  squareAt,
} from './game-page';
import { Fingers, QUICK_MS, startTouchGame } from './touch';

const T_FALLING = ['4,1', '3,2', '4,2', '5,2'];
const T_RIGHT = ['4,1', '4,2', '5,2', '4,3'];
const T_LEFT = ['4,1', '3,2', '4,2', '4,3'];
/** A primeira O no fundo e a peça seguinte, a I, no alto. */
const DROPPED_ONCE = [...spawned('I'), ...squareAt(4, 18)];

/** Uma T já dentro do tabuleiro, com todos os blocos visíveis. */
async function startWithT(page: Page): Promise<Fingers> {
  const fingers = await startTouchGame(page, 'T');
  await page.clock.runFor(2000 + FRAME_MS);
  expect(await blocks(page)).toEqual(T_FALLING);
  return fingers;
}

test.describe('tocar', () => {
  test('gira à direita na metade direita e à esquerda na esquerda', async ({ page }) => {
    const fingers = await startWithT(page);
    await fingers.tap(5.2, 10);
    expect(await blocks(page)).toEqual(T_RIGHT);
    await fingers.tap(4.8, 10);
    expect(await blocks(page)).toEqual(T_FALLING);
    await fingers.tap(4.8, 10);
    expect(await blocks(page)).toEqual(T_LEFT);
  });

  for (const [name, distance, time, expected] of [
    ['9 px em 250 ms gira', 9, QUICK_MS, T_RIGHT],
    ['10 px não gira', 10, 0, T_FALLING],
    ['251 ms não gira', 0, QUICK_MS + 1, T_FALLING],
  ] as const) {
    test(name, async ({ page }) => {
      const fingers = await startWithT(page);
      await fingers.down(8, 10);
      if (distance) await fingers.moveBy(distance, 0);
      await page.clock.runFor(time);
      await fingers.up();
      expect(await blocks(page)).toEqual(expected);
    });
  }

  test('segurar sem mover e arrastar para cima não fazem nada', async ({ page }) => {
    const fingers = await startWithT(page);
    await fingers.down(8, 10);
    await page.clock.runFor(600);
    await fingers.up();
    await fingers.down(8, 15);
    await fingers.moveBy(0, -5 * fingers.block);
    // A direção não muda: descer ou ir para o lado depois também não age.
    await fingers.moveBy(3 * fingers.block, 8 * fingers.block);
    await fingers.up();
    expect(await blocks(page)).toEqual(T_FALLING);
    await expectStats(page, 0, 1, 0);
  });

  test('na peça guardada, guarda uma vez por peça', async ({ page }) => {
    const fingers = await startTouchGame(page, 'TLSOZIJ');
    await fingers.tapOn(page, '#hold-area');
    expect(await shownPieces(page, '#held')).toBe('T');
    expect(await blocks(page)).toEqual(spawned('L'));
    await fingers.tapOn(page, '#hold-area');
    expect(await shownPieces(page, '#held')).toBe('T');
    await expect(page.locator('#held-state')).toHaveText('Bloqueada');

    await fingers.flick();
    await fingers.tapOn(page, '#held-state');
    expect(await shownPieces(page, '#held')).toBe('S');
  });
});

test.describe('arrastar para os lados', () => {
  test('move uma coluna a cada largura percorrida, sem girar ao soltar', async ({ page }) => {
    const fingers = await startWithT(page);
    const columnsOf = async () => Math.min(...(await blocks(page)).map((cell) => parseInt(cell)));
    await fingers.down(8, 10);
    await fingers.moveBy(-(fingers.block - 1), 0);
    expect(await columnsOf()).toBe(3);
    await fingers.moveBy(-1, 0);
    expect(await columnsOf()).toBe(2);
    await fingers.moveBy(-fingers.block, 0);
    expect(await columnsOf()).toBe(1);
    // Parado com o dedo na tela, não repete como a tecla.
    await page.clock.runFor(600);
    expect(await columnsOf()).toBe(1);
    // Várias colunas em um só movimento.
    await fingers.moveBy(5 * fingers.block, 0);
    await fingers.up();
    expect(await blocks(page)).toEqual(['7,1', '6,2', '7,2', '8,2']);
  });

  test('além da parede, a volta começa após uma coluna, mesmo fora do tabuleiro', async ({
    page,
  }) => {
    const fingers = await startTouchGame(page);
    await fingers.down(5, 10);
    await fingers.moveBy(4.5 * fingers.block, 0);
    expect(await blocks(page)).toEqual(squareAt(8, -1));
    // O dedo passa da borda direita do tabuleiro.
    await fingers.moveBy(1.5 * fingers.block, 0);
    await fingers.moveBy(-(fingers.block - 1), 0);
    expect(await blocks(page)).toEqual(squareAt(8, -1));
    await fingers.moveBy(-1, 0);
    expect(await blocks(page)).toEqual(squareAt(7, -1));
    await fingers.up();
  });

  test('encontra um bloco, descarta o excesso e volta após uma coluna', async ({ page }) => {
    const fingers = await startTouchGame(page, 'IO');
    // Uma I em pé, na coluna 0, e a O abaixo do topo dela.
    await fingers.tap(8, 10);
    await fingers.down(8, 10);
    await fingers.moveBy(-7 * fingers.block, 0);
    await fingers.up();
    await fingers.flick();
    await fingers.down(5, 2);
    await fingers.moveBy(0, 12);
    await page.clock.runFor(QUICK_MS + FRAME_MS + 18 * 50);
    await fingers.up();
    await fingers.down(8, 10);
    await fingers.moveBy(-6 * fingers.block, 0);
    const left = async () => {
      const columns = (await blocks(page)).map((cell) => parseInt(cell)).filter((x) => x > 0);
      return Math.min(...columns);
    };
    expect(await left()).toBe(1);
    await fingers.moveBy(fingers.block, 0);
    expect(await left()).toBe(2);
    await fingers.up();
  });

  test('a direção não muda até soltar: descer depois não acelera nem derruba', async ({ page }) => {
    const fingers = await startTouchGame(page);
    await fingers.down(5, 4);
    await fingers.moveBy(-fingers.block, 0);
    await fingers.moveBy(0, 8 * fingers.block);
    await fingers.up();
    await fingers.down(5, 4);
    await fingers.moveBy(-fingers.block, 0);
    await fingers.moveBy(0, 8 * fingers.block);
    await page.clock.runFor(600);
    await fingers.up();
    expect(await blocks(page)).toEqual(squareAt(2, -1));
    await expectStats(page, 0, 1, 0);
  });
});

test.describe('arrastar para baixo', () => {
  test('devagar acelera até soltar, sem derrubar', async ({ page }) => {
    const fingers = await startTouchGame(page);
    await fingers.down(5, 4);
    await fingers.moveBy(0, 10);
    await page.clock.runFor(QUICK_MS);
    expect(await blocks(page)).toEqual(squareAt(4, -1));
    await page.clock.runFor(250 + FRAME_MS);
    await fingers.moveBy(0, 5 * fingers.block);
    const falling = await blocks(page);
    expect(falling).toEqual(squareAt(4, 4));
    await fingers.up();
    await expectStats(page, 5, 1, 0);
    await page.clock.runFor(400);
    expect(await blocks(page)).toEqual(falling);
    await expectStats(page, 5, 1, 0);
  });

  test('deslizar dois blocos em 250 ms derruba uma única vez', async ({ page }) => {
    const fingers = await startTouchGame(page);
    await fingers.down(5, 4);
    await fingers.moveBy(0, 2 * fingers.block);
    await page.clock.runFor(QUICK_MS);
    await fingers.up();
    expect(await blocks(page)).toEqual(DROPPED_ONCE);
    await expectStats(page, 38, 1, 0);
    await page.clock.runFor(500);
    expect(await blocks(page)).toEqual(DROPPED_ONCE);
  });

  test('dois blocos em 251 ms não derruba', async ({ page }) => {
    const fingers = await startTouchGame(page);
    await fingers.down(5, 4);
    await fingers.moveBy(0, 2 * fingers.block);
    await page.clock.runFor(QUICK_MS + 1);
    await fingers.up();
    expect(await blocks(page)).toEqual(squareAt(4, -1));
  });

  test('menos de dois blocos em 250 ms não acelera nem derruba', async ({ page }) => {
    const fingers = await startTouchGame(page);
    for (const distance of [10, 2 * fingers.block - 1]) {
      await fingers.down(5, 4);
      await fingers.moveBy(0, distance);
      await page.clock.runFor(QUICK_MS);
      await fingers.up();
    }
    expect(await blocks(page)).toEqual(squareAt(4, -1));
    await expectStats(page, 0, 1, 0);
  });

  test('a diagonal exata conta como vertical', async ({ page }) => {
    const fingers = await startTouchGame(page);
    await fingers.down(5, 4);
    await fingers.moveBy(3 * fingers.block, 3 * fingers.block);
    await fingers.up();
    expect(await blocks(page)).toEqual(DROPPED_ONCE);
  });
});

test.describe('fim do gesto', () => {
  test('a peça seguinte não responde ao dedo que acelerou a anterior até fixar', async ({
    page,
  }) => {
    const fingers = await startTouchGame(page);
    await fingers.down(5, 4);
    await fingers.moveBy(0, 12);
    // 19 linhas a 50 ms e 500 ms de ajuste.
    await page.clock.runFor(QUICK_MS + 19 * 50 + 500 + 3 * FRAME_MS);
    expect(await blocks(page)).toEqual(DROPPED_ONCE);
    await page.clock.runFor(500);
    await fingers.moveBy(-3 * fingers.block, 0);
    await fingers.moveBy(0, 4 * fingers.block);
    expect(await blocks(page)).toEqual(DROPPED_ONCE);
    await fingers.up();
    expect(await blocks(page)).toEqual(DROPPED_ONCE);

    await fingers.down(5, 4);
    await fingers.moveBy(-fingers.block, 0);
    expect((await blocks(page))[0]).toBe('2,0');
    await fingers.up();
  });

  test('guardar com o segundo dedo encerra o arraste do primeiro', async ({ page }) => {
    const fingers = await startTouchGame(page, 'TLSOZIJ');
    await fingers.down(5, 10);
    await fingers.moveBy(-fingers.block, 0);
    await fingers.tapOn(page, '#hold-area', 1);
    expect(await shownPieces(page, '#held')).toBe('T');
    await fingers.moveBy(-2 * fingers.block, 0);
    await fingers.up();
    expect(await blocks(page)).toEqual(spawned('L'));
  });

  for (const [name, move] of [
    ['toque', 0],
    ['deslize rápido', 3],
  ] as const) {
    test(`${name} interrompido pelo sistema não age`, async ({ page }) => {
      const fingers = await startWithT(page);
      await fingers.down(8, 4);
      if (move) await fingers.moveBy(0, move * fingers.block);
      await fingers.cancel();
      await page.clock.runFor(300);
      expect(await blocks(page)).toEqual(T_FALLING);
      await expectStats(page, 0, 1, 0);
    });
  }

  test('a aceleração interrompida pelo sistema para', async ({ page }) => {
    const fingers = await startTouchGame(page);
    await fingers.down(5, 4);
    await fingers.moveBy(0, 12);
    await page.clock.runFor(QUICK_MS + 250 + FRAME_MS);
    await fingers.cancel();
    const stopped = await blocks(page);
    expect(stopped).toEqual(squareAt(4, 4));
    await page.clock.runFor(500);
    expect(await blocks(page)).toEqual(stopped);
  });

  test('pausar com o segundo dedo encerra o gesto, mesmo ao continuar', async ({ page }) => {
    const fingers = await startTouchGame(page);
    await fingers.down(5, 4);
    await fingers.moveBy(0, 12);
    await page.clock.runFor(QUICK_MS + 250 + FRAME_MS);
    await fingers.tapOn(page, '#pause', 1);
    await expect(paused(page)).toBeVisible();
    const before = await blocks(page);

    // O primeiro dedo nunca saiu da tela.
    await page.keyboard.press('p');
    await expectPlaying(page);
    await page.clock.runFor(500);
    await fingers.moveBy(3 * fingers.block, 0);
    await fingers.moveBy(0, 6 * fingers.block);
    await fingers.up();
    expect(await blocks(page)).toEqual(before);

    await fingers.down(5, 4);
    await fingers.moveBy(fingers.block, 0);
    await fingers.up();
    expect(await blocks(page)).toEqual(squareAt(5, 4));
  });
});

test.describe('dois dedos', () => {
  test('o segundo gira enquanto o primeiro arrasta, e não move', async ({ page }) => {
    const fingers = await startWithT(page);
    await fingers.down(8, 10);
    await fingers.moveBy(-fingers.block, 0);
    await fingers.tap(9, 15, 1);
    expect(await blocks(page)).toEqual(['3,1', '3,2', '4,2', '3,3']);
    await fingers.moveBy(-fingers.block, 0);
    const afterBoth = ['2,1', '2,2', '3,2', '2,3'];
    expect(await blocks(page)).toEqual(afterBoth);

    await fingers.down(5, 4, 1);
    await fingers.moveBy(3 * fingers.block, 0, 1);
    await fingers.up(1);
    await fingers.down(5, 4, 1);
    await fingers.moveBy(0, 4 * fingers.block, 1);
    await fingers.up(1);
    expect(await blocks(page)).toEqual(afterBoth);

    await fingers.moveBy(2 * fingers.block, 0);
    await fingers.up();
    expect(await blocks(page)).toEqual(['4,1', '4,2', '5,2', '4,3']);
  });

  test('o segundo gira enquanto o primeiro acelera, sem parar a aceleração', async ({ page }) => {
    const fingers = await startWithT(page);
    await fingers.down(5, 4);
    await fingers.moveBy(0, 12);
    await page.clock.runFor(QUICK_MS + 100 + FRAME_MS);
    await fingers.tap(9, 15, 1);
    const turned = await blocks(page);
    const top = (cells: string[]) => Math.min(...cells.map((cell) => Number(cell.split(',')[1])));
    expect(turned.filter((cell) => cell.startsWith('4,'))).toHaveLength(3);
    await page.clock.runFor(250);
    expect(top(await blocks(page))).toBe(top(turned) + 5);
    await fingers.up();
  });
});

test('joga, pausa, continua, reinicia e joga de novo só com toque', async ({ page }) => {
  const fingers = await startTouchGame(page);
  const pause = page.getByRole('button', { name: 'Pausar' });
  await fingers.flick();
  await expectStats(page, 38, 1, 0);

  await pause.tap();
  await expect(paused(page)).toBeVisible();
  await paused(page).getByRole('button', { name: 'Continuar' }).tap();
  await expectPlaying(page);
  await expectStats(page, 38, 1, 0);

  await pause.tap();
  await paused(page).getByRole('button', { name: 'Reiniciar' }).tap();
  await expectPlaying(page);
  await expectStats(page, 0, 1, 0);

  const lose = async () => {
    for (let i = 0; i < 20 && !(await gameOver(page).isVisible()); i++) {
      await fingers.flick();
    }
    await expect(gameOver(page)).toBeVisible();
  };
  await lose();
  await gameOver(page).getByRole('button', { name: 'Jogar de novo' }).tap();
  await expectPlaying(page);
  await expectStats(page, 0, 1, 0);
  await lose();
  await gameOver(page).getByRole('button', { name: 'Ver recordes' }).tap();
  await expect(ready(page)).toBeVisible();
  await expect(page.locator('#records tr')).toHaveCount(2);
});
