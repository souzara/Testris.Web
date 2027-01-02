import { expect, test } from '@playwright/test';
import { recordAudio, recordedAudio, takeSounds } from './fake-audio';
import { blocks, expectPlaying, openGame, paused, ready } from './game-page';
import { startTouchGame } from './touch';

test.beforeEach(({ page }) => recordAudio(page));

test('no início e na pausa, o toque silencia e ajusta os volumes', async ({ page }) => {
  await openGame(page, 'T');
  for (const screen of [ready(page), paused(page)]) {
    if (screen !== ready(page) && !(await screen.isVisible())) {
      await ready(page).getByRole('button', { name: 'Jogar' }).tap();
      await page.getByRole('button', { name: 'Pausar' }).tap();
    }
    const mute = screen.getByRole('button', { name: /Som/ });
    const slider = screen.getByRole('slider', { name: /Música/ });
    const { width, height } = (await slider.boundingBox())!;
    await slider.tap({ position: { x: width - 2, y: height - 12 } });
    await expect(slider).toHaveValue('100');
    await slider.tap({ position: { x: width / 2, y: height - 12 } });
    await expect(slider).toHaveValue('50');
    await expect(screen.getByRole('slider', { name: /Efeitos/ })).toHaveValue('80');
    await expect
      .poll(async () => (await recordedAudio(page)).notes.some(({ output }) => output === 'music'))
      .toBe(true);
    await mute.tap();
    await expect(mute).toHaveAccessibleName('Som silenciado');
    await mute.tap();
    await expect(mute).toHaveAccessibleName('Som ligado');
  }
});

test('arrastar várias colunas de uma vez toca um único som de mover', async ({ page }) => {
  const fingers = await startTouchGame(page);
  await takeSounds(page);
  await fingers.down(5, 10);
  await fingers.moveBy(3 * fingers.block, 0);
  await fingers.up();
  expect((await blocks(page))[0]).toBe('7,0');
  expect(await takeSounds(page)).toEqual(['move']);
});

test('silenciar na partida com outro dedo no tabuleiro não pausa nem mexe na peça', async ({ page }) => {
  const fingers = await startTouchGame(page, 'T');
  const before = await blocks(page);
  await fingers.down(5, 10);
  await fingers.tapOn(page, '#quick-mute', 1);
  await expect(page.locator('#quick-mute')).toHaveText('Mudo');
  await page.clock.runFor(300);
  await fingers.up();
  await expectPlaying(page);
  expect(await blocks(page)).toEqual(before);
  await fingers.tapOn(page, '#quick-mute');
  await expect(page.locator('#quick-mute')).toHaveText('Som');
});

test('com o celular deitado, a música para e o ícone gira, menos com movimento reduzido', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await startTouchGame(page);
  await page.clock.runFor(1000);
  await page.setViewportSize({ width: 640, height: 360 });
  await expect(page.locator('#rotate')).toBeVisible();
  const turning = () =>
    page.locator('#rotate .device').evaluate((element) => element.getAnimations().length);
  expect(await turning()).toBe(1);
  await takeSounds(page);
  await page.clock.runFor(2000);
  expect((await recordedAudio(page)).notes).toEqual([]);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(turning).toBe(0);
});
