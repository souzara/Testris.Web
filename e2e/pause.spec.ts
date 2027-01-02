import { expect, test, type Page } from '@playwright/test';
import {
  blocks,
  expectPlaying,
  expectStats,
  FRAME_MS,
  gameOver,
  leaveWindow,
  loseGame,
  openGame,
  paused,
  pressTimes,
  ready,
  returnToWindow,
  setTabHidden,
  spawned,
  squareAt,
  startGame,
} from './game-page';

test('na pausa, a peça não cai nem responde, e a queda continua do mesmo ponto', async ({ page }) => {
  await startGame(page);
  await page.clock.runFor(1500);
  await page.keyboard.press('p');
  const before = await blocks(page);

  for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'x', 'z', 'c', 'Space', 'Enter']) {
    await page.keyboard.press(key);
  }
  await page.keyboard.down('ArrowDown');
  await page.clock.runFor(5000);
  await page.keyboard.up('ArrowDown');
  expect(await blocks(page)).toEqual(before);
  await expectStats(page, 0, 1, 0);

  await page.keyboard.press('p');
  await page.clock.runFor(500 - FRAME_MS);
  expect(await blocks(page)).toEqual(before);
  await page.clock.runFor(2 * FRAME_MS);
  expect(await blocks(page)).toEqual(squareAt(4, 1));
});

test('o tempo de ajuste restante é preservado na pausa', async ({ page }) => {
  await startGame(page);
  // 19 linhas a 50 ms cada até o fundo, mais 300 ms de ajuste.
  await page.keyboard.down('ArrowDown');
  await page.clock.runFor(19 * 50);
  await page.keyboard.up('ArrowDown');
  await page.clock.runFor(300);
  await page.keyboard.press('p');
  await page.clock.runFor(5000);
  await page.keyboard.press('p');

  await page.clock.runFor(200 - FRAME_MS);
  expect(await blocks(page)).toEqual(squareAt(4, 18));
  await page.clock.runFor(2 * FRAME_MS);
  expect(await blocks(page)).toEqual([...spawned('I'), ...squareAt(4, 18)]);
});

test('o painel de pausa tem os botões de continuar e reiniciar e os controles', async ({ page }) => {
  await startGame(page);
  await page.keyboard.press('Escape');
  const panel = paused(page);
  await expect(panel.getByRole('heading', { name: 'Jogo pausado' })).toBeVisible();
  await expect(panel.getByRole('button')).toHaveText(['Continuar', /Som\s+ligado/, 'Reiniciar']);
  await expect(panel.getByRole('row', { name: /^Pausar e continuar\s*P ou Esc$/ })).toBeVisible();
  await expect(panel.getByRole('row', { name: /^Reiniciar \(na pausa\)\s*R$/ })).toBeVisible();
  await expect(panel.getByRole('table', { name: 'Controles' })).toBeVisible();
});

const exits: [string, (page: Page) => Promise<void>, (page: Page) => Promise<void>][] = [
  ['janela', leaveWindow, returnToWindow],
  ['aba', (page) => setTabHidden(page, true), (page) => setTabHidden(page, false)],
];

for (const [name, leave, comeBack] of exits) {
  test.describe(`troca de ${name}`, () => {
    test('pausa a partida, que só continua quando o jogador retoma', async ({ page }) => {
      await startGame(page);
      await leave(page);
      await expect(paused(page)).toBeVisible();
      await comeBack(page);
      await page.clock.runFor(5000);
      await expect(paused(page)).toBeVisible();
      expect(await blocks(page)).toEqual(squareAt(4, -1));

      await page.keyboard.press('p');
      await expectPlaying(page);
    });

    test('não muda o estado na tela inicial, na pausa nem no fim de jogo', async ({ page }) => {
      await openGame(page);
      const leaveAndReturn = async () => {
        await leave(page);
        await comeBack(page);
        await page.clock.runFor(100);
      };

      await leaveAndReturn();
      await expect(ready(page)).toBeVisible();
      await page.keyboard.press('Enter');
      await page.keyboard.press('p');
      await leaveAndReturn();
      await expect(paused(page)).toBeVisible();
      await page.keyboard.press('p');
      await loseGame(page);
      await leaveAndReturn();
      await expect(gameOver(page)).toBeVisible();
    });
  });
}

const interruptions: [string, (page: Page) => Promise<void>][] = [
  ['pausar', (page) => page.keyboard.press('p')],
  ['trocar de janela', leaveWindow],
  ['trocar de aba', (page) => setTabHidden(page, true)],
];

for (const [name, interrupt] of interruptions) {
  test(`${name} com teclas presas não deixa a peça se movendo sozinha`, async ({ page }) => {
    await startGame(page);
    await pressTimes(page, 'ArrowRight', 2);
    await page.keyboard.down('ArrowDown');
    await page.keyboard.down('ArrowLeft');
    await interrupt(page);
    await expect(paused(page)).toBeVisible();

    await page.keyboard.press('p');
    await page.clock.runFor(900);

    expect(await blocks(page)).toEqual(squareAt(5, -1));
    await expectStats(page, 0, 1, 0);
  });
}
