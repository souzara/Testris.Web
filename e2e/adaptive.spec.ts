import { expect, test, type Page } from '@playwright/test';
import {
  blocks,
  blockSize,
  expectFits,
  expectPlaying,
  gameOver,
  loseGame,
  openGame,
  paused,
  pressTimes,
  readScore,
  ready,
  shownPieces,
  spawned,
  squareAt,
  startGame,
} from './game-page';
import { recordRows, saveRecords, TEN_RECORDS } from './saved-records';

const pause = (page: Page) => page.getByRole('button', { name: 'Pausar' });

for (const [width, height, block] of [
  [1280, 600, 28],
  [1920, 1080, 40],
]) {
  test(`todas as telas cabem em ${width} × ${height}, com dez recordes`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openGame(page);
    await saveRecords(page, TEN_RECORDS);
    await expect(recordRows(page)).toHaveCount(10);
    await expectFits(page);
    await page.keyboard.press('Enter');
    await page.keyboard.press('c');
    await expectFits(page);
    expect(await blockSize(page)).toBe(block);
    await pause(page).click();
    await expect(paused(page)).toBeVisible();
    await expectFits(page);
    await paused(page).getByRole('button', { name: 'Continuar' }).click();
    await loseGame(page);
    await expectFits(page);
    await saveRecords(page, []);
    await page.keyboard.press('Enter');
    await loseGame(page);
    await expect(page.locator('#record-title')).toContainText('Primeiro lugar!');
    await expectFits(page);
  });
}

test('redimensionar ajusta o jogo e mantém a partida, na pausa e no fim também', async ({ page }) => {
  await startGame(page, 'TLSOZIJ');
  await page.keyboard.press('c');
  await page.keyboard.press('Space');
  await page.clock.runFor(1000);
  const read = async () => ({
    blocks: await blocks(page),
    queue: await shownPieces(page, '#queue'),
    held: await shownPieces(page, '#held'),
    score: await readScore(page),
  });
  const resizeAndCompare = async () => {
    const before = await read();
    expect(before.held).toBe('T');
    for (const [width, height, block] of [
      [1920, 1080, 40],
      [360, 640, 24],
      [1280, 600, 28],
    ]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => blockSize(page)).toBe(block);
      expect(await read()).toEqual(before);
    }
  };

  await resizeAndCompare();
  await expectPlaying(page);
  await page.keyboard.press('p');
  await resizeAndCompare();
  await expect(paused(page)).toBeVisible();
  await page.keyboard.press('p');
  await loseGame(page);
  await resizeAndCompare();
  await expect(gameOver(page)).toBeVisible();
});

test('com a janela baixa no computador, o pedido de girar não aparece', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 400 });
  await startGame(page);
  await expect(page.locator('#rotate')).toBeHidden();
  await page.keyboard.press('ArrowLeft');
  expect(await blocks(page)).toEqual(squareAt(3, -1));
});

test('o mouse não controla a peça nem guarda, mas aciona o ícone de pausa', async ({ page }) => {
  await startGame(page, 'T');
  const before = await blocks(page);
  const { x, y, width, height } = (await page.locator('#game').boundingBox())!;
  const [middle, top] = [x + width / 2, y + height / 4];
  await page.mouse.click(x + width * 0.8, top);
  await page.mouse.click(x + width * 0.2, top);
  for (const [dx, dy] of [[width / 3, 0], [-width / 3, 0], [0, height / 2]]) {
    await page.mouse.move(middle, top);
    await page.mouse.down();
    await page.mouse.move(middle + dx, top + dy, { steps: 5 });
    await page.mouse.up();
  }
  await page.mouse.move(middle, top);
  await page.mouse.down();
  await page.mouse.move(middle, top + height / 4);
  await page.clock.runFor(600);
  await page.mouse.up();
  await page.locator('#hold-area').click();
  expect(await blocks(page)).toEqual(before);
  await expect(page.locator('#held-state')).toHaveText('Vazia');

  await pause(page).click();
  await expect(paused(page)).toBeVisible();
});

test.describe('botões da pausa pelo teclado', () => {
  for (const key of ['Enter', 'Space']) {
    for (const name of ['Continuar', 'Reiniciar']) {
      test(`${key} aciona ${name}, e as teclas do jogo voltam a responder`, async ({ page }) => {
        await startGame(page);
        await page.keyboard.press('Space');
        await page.keyboard.press('p');
        const button = paused(page).getByRole('button', { name });
        await page.keyboard.press('Tab');
        // Entre os dois botões ficam silenciar e os dois volumes.
        if (name === 'Reiniciar') await pressTimes(page, 'Tab', 4);
        await expect(button).toBeFocused();
        await page.keyboard.press(key);

        await expectPlaying(page);
        const restarted = name === 'Reiniciar';
        expect(await readScore(page)).toBe(restarted ? 0 : 38);
        await page.keyboard.press('Space');
        expect(await readScore(page)).toBeGreaterThan(restarted ? 0 : 38);
        expect((await blocks(page)).slice(0, 2)).toEqual(spawned(restarted ? 'I' : 'T').slice(0, 2));
      });
    }
  }
});

test('o primeiro botão e a ordem da tela inicial seguem o protótipo', async ({ page }) => {
  await openGame(page);
  await expect(ready(page).locator('h1, button, caption').filter({ visible: true })).toHaveText([
    /Testris/,
    'Jogar',
    /Som\s+ligado/,
    'Recordes',
    'Controles',
  ]);
});
