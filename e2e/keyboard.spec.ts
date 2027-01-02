import { expect, test } from '@playwright/test';
import {
  blocks,
  expectPlaying,
  expectStats,
  FRAME_MS,
  gameOver,
  loseGame,
  openGame,
  paused,
  spawned,
  squareAt,
  startGame,
} from './game-page';

test.describe('ação de cada tecla', () => {
  const turnedRight = ['4,1', '4,2', '5,2', '4,3'];
  const turnedLeft = ['4,1', '3,2', '4,2', '4,3'];

  for (const [key, expected] of [
    ['ArrowLeft', ['3,1', '2,2', '3,2', '4,2']],
    ['ArrowRight', ['5,1', '4,2', '5,2', '6,2']],
    ['ArrowUp', turnedRight],
    ['x', turnedRight],
    ['X', turnedRight],
    ['z', turnedLeft],
    ['Z', turnedLeft],
    ['c', spawned('I')],
    ['C', spawned('I')],
    ['Space', [...spawned('I'), '4,18', '3,19', '4,19', '5,19']],
  ] as const) {
    test(`${key} age sobre a peça`, async ({ page }) => {
      await startGame(page, 'T');
      await page.clock.runFor(2000 + FRAME_MS);
      expect(await blocks(page)).toEqual(['4,1', '3,2', '4,2', '5,2']);

      await page.keyboard.press(key);

      expect(await blocks(page)).toEqual(expected);
    });
  }

  test('↓ acelera 20 vezes e pontua enquanto está pressionada', async ({ page }) => {
    await startGame(page);
    await page.keyboard.down('ArrowDown');
    await page.clock.runFor(250 + FRAME_MS);
    await page.keyboard.up('ArrowDown');

    expect(await blocks(page)).toEqual(squareAt(4, 4));
    await expectStats(page, 5, 1, 0);

    await page.clock.runFor(500);
    expect(await blocks(page)).toEqual(squareAt(4, 4));
  });

  for (const key of ['p', 'P', 'Escape']) {
    test(`${key} pausa e continua`, async ({ page }) => {
      await startGame(page);
      await page.keyboard.press(key);
      await expect(paused(page)).toBeVisible();
      await page.keyboard.press(key);
      await expectPlaying(page);
    });
  }

  for (const key of ['r', 'R']) {
    test(`${key} reinicia do zero na pausa e não faz nada durante a partida`, async ({ page }) => {
      await startGame(page);
      await page.keyboard.press('Space');
      await page.keyboard.press(key);
      await expectStats(page, 38, 1, 0);
      expect(await blocks(page)).toHaveLength(4 + 4);

      await page.keyboard.press('p');
      await page.keyboard.press(key);

      await expectPlaying(page);
      await expectStats(page, 0, 1, 0);
      expect(await blocks(page)).toEqual(squareAt(4, -1));
    });
  }
});

test('no nível 1, a peça desce uma linha por segundo', async ({ page }) => {
  await startGame(page);
  await page.clock.runFor(1000 - FRAME_MS);
  expect(await blocks(page)).toEqual(squareAt(4, -1));
  await page.clock.runFor(2 * FRAME_MS);
  expect(await blocks(page)).toEqual(squareAt(4, 0));
});

test('nenhuma tecla do jogo rola a página, em qualquer estado', async ({ page }) => {
  await page.setViewportSize({ width: 300, height: 300 });
  await openGame(page);
  await page.evaluate(() => {
    // A página se ajusta à tela e não rola sozinha: a altura extra dá o que rolar.
    document.body.style.height = '1000px';
    window.scrollTo(0, 100);
    // Registrado depois do jogo: vê se ele já bloqueou a ação do navegador.
    window.addEventListener('keydown', (event) => {
      document.body.dataset.blocked = String(event.defaultPrevented);
    });
  });
  const scrollTop = () => page.evaluate(() => window.scrollY);
  expect(await scrollTop()).toBe(100);

  const expectBlocked = async (keys: string[]) => {
    for (const key of keys) {
      await page.keyboard.press(key);
      await expect(page.locator('body'), key).toHaveAttribute('data-blocked', 'true');
    }
  };
  const common = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'x', 'z', 'c', 'Space'];

  await expectBlocked([...common, 'r', 'p', 'Escape', 'Enter']);
  await expectPlaying(page);
  await expectBlocked([...common, 'r', 'Enter', 'p']);
  await expect(paused(page)).toBeVisible();
  await expectBlocked([...common, 'Enter', 'r']);
  await expectPlaying(page);
  await loseGame(page);
  await expectBlocked([...common, 'r', 'p', 'Escape']);
  await expect(gameOver(page)).toBeVisible();
  expect(await scrollTop()).toBe(100);

  // Controle: a página rola com uma tecla que não é do jogo.
  await page.keyboard.press('PageDown');
  await expect.poll(scrollTop).toBeGreaterThan(100);
});

test('atalhos com Ctrl, Alt ou Cmd ficam com o navegador, jogando e na pausa', async ({ page }) => {
  await startGame(page);
  const sendShortcuts = () =>
    page.evaluate(() => {
      const keys = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', ' ', 'x', 'z', 'c', 'p', 'r'];
      const blocked: string[] = [];
      for (const modifier of ['ctrlKey', 'altKey', 'metaKey']) {
        for (const key of [...keys, 'Escape', 'Enter']) {
          const init = { key, [modifier]: true, bubbles: true, cancelable: true };
          if (!document.body.dispatchEvent(new KeyboardEvent('keydown', init))) {
            blocked.push(`${modifier} + ${key}`);
          }
        }
      }
      return blocked;
    });

  expect(await sendShortcuts()).toEqual([]);
  await expectPlaying(page);
  await page.clock.runFor(500);
  expect(await blocks(page)).toEqual(squareAt(4, -1));

  await page.keyboard.press('p');
  expect(await sendShortcuts()).toEqual([]);
  await expect(paused(page)).toBeVisible();
  expect(await blocks(page)).toEqual(squareAt(4, -1));
  await expectStats(page, 0, 1, 0);
});

test.describe('tecla mantida pressionada', () => {
  test('← move na hora, repete após 0,17 s e segue a cada 0,03 s', async ({ page }) => {
    await startGame(page);
    await page.keyboard.down('ArrowLeft');
    expect(await blocks(page)).toEqual(squareAt(3, -1));
    await page.clock.runFor(165);
    expect(await blocks(page)).toEqual(squareAt(3, -1));
    await page.clock.runFor(5 + FRAME_MS);
    expect(await blocks(page)).toEqual(squareAt(2, -1));
    await page.clock.runFor(30);
    expect(await blocks(page)).toEqual(squareAt(1, -1));

    await page.keyboard.up('ArrowLeft');
    await page.clock.runFor(300);
    expect(await blocks(page)).toEqual(squareAt(1, -1));
  });

  test('com ← e → juntas, vale a última pressionada', async ({ page }) => {
    await startGame(page);
    await page.keyboard.down('ArrowLeft');
    await page.keyboard.down('ArrowRight');
    expect(await blocks(page)).toEqual(squareAt(4, -1));
    await page.clock.runFor(170 + FRAME_MS);
    expect(await blocks(page)).toEqual(squareAt(5, -1));
  });

  // O segundo `down` sem soltar gera a repetição do sistema.
  test('girar, derrubar, guardar, pausar, reiniciar e começar agem uma única vez', async ({ page }) => {
    await openGame(page, 'T');
    const hold = async (key: string) => {
      await page.keyboard.down(key);
      await page.keyboard.down(key);
      await page.keyboard.down(key);
    };

    await hold('Enter');
    await expectPlaying(page);
    await page.keyboard.up('Enter');

    for (const [key, expected] of [
      ['ArrowUp', ['4,0', '5,0', '4,1']],
      ['z', ['3,0', '4,0', '5,0']],
      ['x', ['4,0', '5,0', '4,1']],
    ] as const) {
      await hold(key);
      expect(await blocks(page), key).toEqual(expected);
      await page.keyboard.up(key);
    }

    await hold('Space');
    await page.keyboard.up('Space');
    expect(await blocks(page)).toHaveLength(4 + 4);

    // A troca volta a valer com a fixação, mas a tecla ainda presa não a aciona.
    await hold('c');
    const afterHold = await blocks(page);
    expect(afterHold).toEqual([...spawned('O'), ...afterHold.slice(2)]);
    await page.keyboard.press('Space');
    await page.keyboard.down('c');
    expect((await blocks(page)).slice(0, 2)).toEqual(spawned('S'));
    await expect(page.locator('#held-state')).toHaveText('');
    await page.keyboard.up('c');

    for (const key of ['p', 'Escape']) {
      await hold(key);
      await expect(paused(page)).toBeVisible();
      await page.keyboard.up(key);
      await page.keyboard.press(key);
      await expectPlaying(page);
    }

    await page.keyboard.press('p');
    await hold('r');
    await expectPlaying(page);
    await page.keyboard.press('p');
    await page.keyboard.down('r');
    await expect(paused(page)).toBeVisible();
  });
});
