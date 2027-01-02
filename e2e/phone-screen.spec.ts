import { expect, test, type Page } from '@playwright/test';
import {
  blocks,
  blockSize,
  expectFits,
  expectPlaying,
  gameOver,
  loseGame,
  miniatures,
  openGame,
  paused,
  ready,
  squareAt,
} from './game-page';
import { recordRows, saveRecords, TEN_RECORDS } from './saved-records';
import { Fingers, startTouchGame } from './touch';

const PORTRAIT = { width: 360, height: 640 };
const LANDSCAPE = { width: 640, height: 360 };
const rotate = (page: Page) => page.locator('#rotate');
const zoomScale = (page: Page) => page.evaluate(() => visualViewport!.scale);

async function pinchOut(fingers: Fingers): Promise<void> {
  await fingers.downAt(150, 300, 0);
  await fingers.downAt(210, 300, 1);
  for (let i = 0; i < 8; i++) {
    await fingers.moveBy(-10, 0, 0);
    await fingers.moveBy(10, 0, 1);
  }
  await fingers.up(1);
  await fingers.up(0);
}

for (const [height, minimum] of [
  [640, 24],
  [560, 20],
] as const) {
  test(`as telas cabem em 360 × ${height}, com dez recordes`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height });
    await openGame(page);
    await expectFits(page);
    await saveRecords(page, TEN_RECORDS);
    await expect(recordRows(page)).toHaveCount(10);
    // Com as barras do navegador, a lista cheia rola dentro da tela inicial.
    if (height === 640) await expectFits(page);

    await ready(page).getByRole('button', { name: 'Jogar' }).tap();
    await page.locator('#hold-area').tap();
    await page.evaluate(() => {
      document.querySelector('#play-name')!.textContent = 'T-Spin mini simples';
      document.querySelector('#play-bonus')!.textContent = 'Sequência difícil';
      document.querySelector('#combo')!.textContent = 'Combo 12';
      for (const score of document.querySelectorAll('[data-stat="score"]')) {
        score.textContent = '1234567';
      }
    });
    await expectFits(page);
    const box = (await page.locator('#game').boundingBox())!;
    expect(box.width / 10).toBeGreaterThanOrEqual(minimum);
    const overlaps = await page.evaluate(() => {
      const areas = ['#hold-area', '.plays > :first-child', '.plays > :last-child', '#quick-mute', '#pause', '#game', '.side-info'];
      const boxes = areas.map((area) => document.querySelector(area)!.getBoundingClientRect());
      return areas.flatMap((a, i) =>
        areas.slice(i + 1).flatMap((b, j) => {
          const [one, two] = [boxes[i], boxes[i + 1 + j]];
          const apart =
            one.right <= two.left || two.right <= one.left || one.bottom <= two.top || two.bottom <= one.top;
          return apart ? [] : [`${a} sobre ${b}`];
        }),
      );
    });
    expect(overlaps).toEqual([]);

    await page.getByRole('button', { name: 'Pausar' }).tap();
    await expect(paused(page)).toBeVisible();
    await expectFits(page);
    await paused(page).getByRole('button', { name: 'Continuar' }).tap();
    await loseGame(page);
    await expectFits(page);
    // O aviso mais alto, o do primeiro lugar.
    await saveRecords(page, []);
    await ready(page).getByRole('button', { name: 'Jogar' }).tap();
    await loseGame(page);
    await expect(page.locator('#record-title')).toContainText('Primeiro lugar!');
    await expectFits(page);
  });
}

test('as miniaturas têm blocos de 18 px, como no computador', async ({ page }) => {
  await startTouchGame(page);
  await page.keyboard.press('c');
  const sizes = async (panel: '#queue' | '#held') =>
    (await miniatures(page, panel)).map(({ size }) => Math.floor(size / 2));
  expect(await sizes('#held')).toEqual([18]);
  expect(await sizes('#queue')).toEqual(Array(5).fill(18));
});

test('a tela inicial ensina os gestos, e não as teclas', async ({ page }) => {
  await openGame(page);
  await expect(ready(page).getByRole('table', { name: 'Gestos' }).getByRole('row')).toHaveText([
    /^Mover\s*Arraste para os lados$/,
    /^Girar\s*Toque na metade direita ou esquerda$/,
    /^Acelerar\s*Desça devagar e segure$/,
    /^Derrubar\s*Deslize rápido para baixo$/,
    /^Guardar ou trocar\s*Toque na peça guardada$/,
    /^Pausar\s*Toque no ícone de pausa$/,
  ]);
  await expect(page.getByRole('table', { name: 'Controles' })).toHaveCount(0);
});

test('as áreas de toque têm ao menos 44 × 44 px', async ({ page }) => {
  await openGame(page);
  const check = async () => {
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('button, input, #hold-area')]
        .filter((element) => element.checkVisibility({ visibilityProperty: true }))
        .map((element) => ({ name: element.id || element.getAttribute('aria-label') || element.textContent, box: element.getBoundingClientRect() }))
        .filter(({ box }) => box.width < 44 || box.height < 44)
        .map(({ name }) => name),
    );
    expect(small).toEqual([]);
  };
  await check();
  await ready(page).getByRole('button', { name: 'Jogar' }).tap();
  await check();
  await page.getByRole('button', { name: 'Pausar' }).tap();
  await check();
  await paused(page).getByRole('button', { name: 'Continuar' }).tap();
  await loseGame(page);
  await check();
});

for (const density of [2, 3]) {
  test.describe(`densidade ${density}×`, () => {
    test.use({ deviceScaleFactor: density });

    test('cada bloco tem um número inteiro de pixels físicos', async ({ page }) => {
      await startTouchGame(page);
      const block = await blockSize(page);
      expect(block).toBe(24 * density);
      const canvases = await page.evaluate(() =>
        ['#game', '#queue', '#held'].map((selector) => {
          const canvas = document.querySelector<HTMLCanvasElement>(selector)!;
          const { left, top, width, height } = canvas.getBoundingClientRect();
          const scale = devicePixelRatio;
          return {
            scale: [canvas.width / width, canvas.height / height],
            offset: selector === '#game' ? [(left * scale) % 1, (top * scale) % 1] : [0, 0],
          };
        }),
      );
      expect(canvases).toEqual(Array(3).fill({ scale: [density, density], offset: [0, 0] }));
    });
  });
}

test.describe('celular deitado', () => {
  test('pausa a partida, que volta intacta e só segue em Continuar', async ({ page }) => {
    const fingers = await startTouchGame(page);
    await fingers.flick();
    await page.clock.runFor(1000);
    const before = await blocks(page);

    await page.setViewportSize(LANDSCAPE);
    await expect(rotate(page)).toBeVisible();
    await expect(rotate(page)).toContainText('Volte o celular em pé');
    await expect(rotate(page)).toContainText('A partida está pausada');
    await page.clock.runFor(3000);

    for (const key of ['p', 'Escape', 'r', 'Enter', 'Space', 'Tab', 'Enter', 'Space']) {
      await page.keyboard.press(key);
    }
    for (const x of [100, 220, 320, 420, 540]) {
      for (const y of [60, 180, 300]) {
        await page.touchscreen.tap(x, y);
      }
    }
    await expect(rotate(page)).toBeVisible();
    await page.setViewportSize(PORTRAIT);
    await expect(rotate(page)).toBeHidden();
    await expect(paused(page)).toBeVisible();
    await page.clock.runFor(3000);
    await expect(paused(page)).toBeVisible();
    expect(await blocks(page)).toEqual(before);

    await paused(page).getByRole('button', { name: 'Continuar' }).tap();
    await expectPlaying(page);
    expect(await blocks(page)).toEqual(before);
  });

  test('mostra o pedido no início e no fim, e nada inicia a partida', async ({ page }) => {
    await page.setViewportSize(LANDSCAPE);
    await openGame(page);
    const tryToPlay = async () => {
      await expect(rotate(page)).toBeVisible();
      await expect(rotate(page)).toContainText('O jogo funciona só com o celular em pé.');
      for (const key of ['Enter', 'Space', 'Tab', 'Enter', 'Space', 'r']) {
        await page.keyboard.press(key);
      }
      for (const x of [200, 320, 440]) {
        for (const y of [40, 100, 180, 260, 320]) {
          await page.touchscreen.tap(x, y);
        }
      }
      await page.setViewportSize(PORTRAIT);
      await expect(rotate(page)).toBeHidden();
    };
    await tryToPlay();
    await expect(ready(page)).toBeVisible();

    await ready(page).getByRole('button', { name: 'Jogar' }).tap();
    await loseGame(page);
    await page.setViewportSize(LANDSCAPE);
    await tryToPlay();
    await expect(gameOver(page)).toBeVisible();
  });

  test('em um tablet deitado, o pedido não aparece e o toque funciona', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    const fingers = await startTouchGame(page);
    await expect(rotate(page)).toBeHidden();
    await expectFits(page);
    await fingers.down(5, 10);
    await fingers.moveBy(fingers.block, 0);
    await fingers.up();
    expect(await blocks(page)).toEqual(squareAt(5, -1));
  });
});

test('jogar não amplia, não rola nem seleciona texto, e o zoom fica livre fora da partida', async ({
  page,
}) => {
  const fingers = await startTouchGame(page);
  const touchAction = (selector: string) =>
    page.locator(selector).evaluate((element) => getComputedStyle(element).touchAction);
  await pinchOut(fingers);
  await fingers.down(5, 2);
  await fingers.moveBy(0, 15 * fingers.block);
  await page.clock.runFor(300);
  await fingers.up();
  // Dois toques seguidos e um toque longo sobre um texto.
  await fingers.tapOn(page, '#scoreboard');
  await fingers.tapOn(page, '#scoreboard');
  await fingers.downOn(page, '#scoreboard div:first-child dt');
  await page.waitForTimeout(800);
  await fingers.up();

  await expectPlaying(page);
  expect(await zoomScale(page)).toBe(1);
  expect(await page.evaluate(() => [scrollX, scrollY, getSelection()!.toString()])).toEqual([0, 0, '']);
  for (const selector of ['#game', '#scoreboard', '#hold-area', '#pause']) {
    expect(await touchAction(selector), selector).toBe('none');
  }
  await expect(page.locator('html')).toHaveCSS('overscroll-behavior', 'none');
  await expect(page.locator('#scoreboard')).toHaveCSS('user-select', 'none');

  await page.getByRole('button', { name: 'Pausar' }).tap();
  expect(await touchAction('#panel-paused')).toBe('auto');
  await expect(page.locator('#panel-paused')).toHaveCSS('user-select', 'auto');
  await pinchOut(fingers);
  await expect.poll(() => zoomScale(page)).toBeGreaterThan(1);
});
