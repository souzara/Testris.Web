import { expect, test } from '@playwright/test';
import {
  blocks,
  DROPS_TO_LOSE,
  expectPlaying,
  expectStats,
  gameOver,
  loseGame,
  MATCH_BAGS,
  MATCH_ROUNDS,
  openGame,
  play,
  pressTimes,
  ready,
  shownPieces,
  spawned,
  squareAt,
  startGame,
} from './game-page';

test('uma partida completa, da abertura até jogar de novo', async ({ page }) => {
  await openGame(page, ...MATCH_BAGS);
  await expect(ready(page).getByRole('heading', { name: 'Testris' })).toBeVisible();
  await expect(ready(page).getByRole('table', { name: 'Controles' })).toBeVisible();
  await ready(page).getByRole('button', { name: 'Jogar' }).click();
  await expectPlaying(page);
  await expectStats(page, 0, 1, 0);

  for (const [index, { moves, score, level, next }] of MATCH_ROUNDS.entries()) {
    await play(page, moves);
    await expectStats(page, score, level, (index + 1) * 4);
    expect(await blocks(page)).toEqual(spawned(next));
  }

  // Derrubadas no centro, as peças caem cada vez menos linhas, de 19 até nenhuma.
  await loseGame(page);
  const score = 2702 + 2 * (19 + 17 + 15 + 13 + 11 + 10 + 8 + 6 + 5 + 3 + 1);
  await expect(gameOver(page).getByRole('heading', { name: 'Fim de jogo' })).toBeVisible();
  await expectStats(page, score, 2, 12, '#panel-game-over');

  await gameOver(page).getByRole('button', { name: 'Jogar de novo' }).click();
  await expectPlaying(page);
  await expectStats(page, 0, 1, 0);
  expect(await blocks(page)).toEqual(squareAt(4, -1));
});

test('a partida continua com uma peça parcialmente visível e termina quando a nova não cabe', async ({
  page,
}) => {
  await startGame(page, 'ZJILTOS', 'JSLTIOZ');
  await pressTimes(page, 'Space', 10);
  await expectPlaying(page);
  const queue = await shownPieces(page, '#queue');
  await page.keyboard.press('Space');
  // A T ficou com um bloco acima da área visível, no lugar em que a I nasceria.
  await expect(gameOver(page)).toBeVisible();
  expect(await blocks(page)).toHaveLength(10 * 4 + 3);
  // A I não entrou em jogo: continua no topo da fila.
  expect(queue).toBe('IOZZJ');
  expect(await shownPieces(page, '#queue')).toBe(queue);
});

test('depois de clicar em "Jogar", Espaço e Enter executam uma única ação', async ({ page }) => {
  await openGame(page);
  await ready(page).getByRole('button', { name: 'Jogar' }).click();
  await page.keyboard.press('Space');
  const once = [...spawned('I'), ...squareAt(4, 18)];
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
    await pressTimes(page, 'Space', DROPS_TO_LOSE - 1);
    await expectPlaying(page);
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
