import { expect, test } from '@playwright/test';
import {
  blocks,
  expectPlaying,
  expectStats,
  gameOver,
  loseGame,
  openGame,
  pressTimes,
  ready,
  squareAt,
  startGame,
} from './game-page';

test('uma partida completa, da abertura até jogar de novo', async ({ page }) => {
  await openGame(page);
  await expect(ready(page).getByRole('heading', { name: 'Testris' })).toBeVisible();
  await expect(ready(page).getByRole('table', { name: 'Controles' })).toBeVisible();
  await ready(page).getByRole('button', { name: 'Jogar' }).click();
  await expectPlaying(page);
  await expectStats(page, 0, 1, 0);

  // Cinco peças O lado a lado: 19 linhas de queda cada (38 pontos) e 2 linhas completas (300).
  for (let round = 1; round <= 5; round++) {
    for (const [key, times] of [
      ['ArrowLeft', 4],
      ['ArrowLeft', 2],
      ['ArrowRight', 0],
      ['ArrowRight', 2],
      ['ArrowRight', 4],
    ] as const) {
      await pressTimes(page, key, times);
      await page.keyboard.press('Space');
    }
    await expectStats(page, round * 490, round === 5 ? 2 : 1, round * 2);
    expect(await blocks(page)).toEqual(squareAt(4, -1));
  }

  // Cada peça O empilhada no centro cai duas linhas a menos que a anterior, de 19 até 1.
  await loseGame(page);
  const score = 2450 + 2 * (19 + 17 + 15 + 13 + 11 + 9 + 7 + 5 + 3 + 1);
  await expect(gameOver(page).getByRole('heading', { name: 'Fim de jogo' })).toBeVisible();
  await expectStats(page, score, 2, 10, '#panel-game-over');

  await gameOver(page).getByRole('button', { name: 'Jogar de novo' }).click();
  await expectPlaying(page);
  await expectStats(page, 0, 1, 0);
  expect(await blocks(page)).toEqual(squareAt(4, -1));
});

test('a partida continua com uma peça parcialmente visível e termina quando a nova não cabe', async ({
  page,
}) => {
  await startGame(page, 'OOOOOOOOOTO');
  await pressTimes(page, 'Space', 9);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Space');
  // A T ficou com um bloco acima da área visível, no lugar em que a nova O nasceria.
  await expect(gameOver(page)).toBeVisible();
  expect(await blocks(page)).toHaveLength(9 * 4 + 3);
});

test('depois de clicar em "Jogar", Espaço e Enter executam uma única ação', async ({ page }) => {
  await openGame(page);
  await ready(page).getByRole('button').click();
  await page.keyboard.press('Space');
  const once = [...squareAt(4, -1), ...squareAt(4, 18)];
  expect(await blocks(page)).toEqual(once);
  await expectStats(page, 38, 1, 0);
  await page.keyboard.press('Enter');
  expect(await blocks(page)).toEqual(once);
  await expectStats(page, 38, 1, 0);
});

for (const key of ['Enter', 'Space']) {
  test(`os botões recebem foco com Tab e funcionam com ${key}`, async ({ page }) => {
    await openGame(page);
    const start = ready(page).getByRole('button', { name: 'Jogar' });
    await page.keyboard.press('Tab');
    await expect(start).toBeFocused();
    await expect(start).toHaveCSS('outline-style', 'solid');
    await expect(start).toHaveCSS('outline-width', '3px');
    await page.keyboard.press(key);
    await expectPlaying(page);
    expect(await blocks(page)).toEqual(squareAt(4, -1));

    await loseGame(page);
    const again = gameOver(page).getByRole('button', { name: 'Jogar de novo' });
    await expect(again).not.toBeFocused();
    await page.keyboard.press('Tab');
    await expect(again).toBeFocused();
    await expect(again).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press(key);
    await expectPlaying(page);
    await expectStats(page, 0, 1, 0);
  });

  test(`perder com ${key} pressionado não inicia outra partida`, async ({ page }) => {
    await startGame(page);
    await pressTimes(page, 'Space', 10);
    await page.keyboard.down(key);
    await page.keyboard.down('Space');
    await expect(gameOver(page)).toBeVisible();
    await page.keyboard.down(key);
    await page.keyboard.up(key);
    await page.clock.runFor(1000);
    await expect(gameOver(page)).toBeVisible();
  });
}

test('Espaço logo após perder não inicia outra partida, e Enter inicia', async ({ page }) => {
  await startGame(page);
  await loseGame(page);
  await expect(page.locator('button:focus')).toHaveCount(0);
  await pressTimes(page, 'Space', 2);
  await expect(gameOver(page)).toBeVisible();
  await page.keyboard.press('Enter');
  await expectPlaying(page);
  await expectStats(page, 0, 1, 0);
});
