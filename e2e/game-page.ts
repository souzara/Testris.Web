import { expect, type Page } from '@playwright/test';

/** Mesma ordem do sorteio em `src/rules/pieces.ts`. */
export const PIECES = 'IOTSZJL';

/** Um quadro do relógio controlado, a tolerância dos tempos no navegador. */
export const FRAME_MS = 16;

export const ready = (page: Page) => page.locator('#panel-ready');
export const paused = (page: Page) => page.locator('#panel-paused');
export const gameOver = (page: Page) => page.locator('#panel-game-over');

/** Abre a página com o relógio parado e as peças sorteadas na ordem dada, em ciclo. */
export async function openGame(page: Page, pieces = 'O'): Promise<void> {
  const start = new Date('2026-01-01T12:00:00Z').getTime();
  await page.clock.install({ time: start });
  await page.addInitScript(
    (draws) => {
      let next = 0;
      Math.random = () => draws[next++ % draws.length];
    },
    [...pieces].map((piece) => (PIECES.indexOf(piece) + 0.5) / PIECES.length),
  );
  await page.goto('/');
  await expect(ready(page)).toBeVisible();
  await page.clock.pauseAt(start + 60_000);
}

export async function startGame(page: Page, pieces?: string): Promise<void> {
  await openGame(page, pieces);
  await page.keyboard.press('Enter');
  await expectPlaying(page);
}

export async function expectPlaying(page: Page): Promise<void> {
  await expect(ready(page)).toBeHidden();
  await expect(paused(page)).toBeHidden();
  await expect(gameOver(page)).toBeHidden();
}

export async function pressTimes(page: Page, key: string, times: number): Promise<void> {
  for (let i = 0; i < times; i++) {
    await page.keyboard.press(key);
  }
}

/** Empilha peças O no centro até a última se fixar inteira acima da área visível. */
export async function loseGame(page: Page): Promise<void> {
  await pressTimes(page, 'Space', 11);
  await expect(gameOver(page)).toBeVisible();
}

/**
 * Blocos vistos no Canvas, como "coluna,linha" a partir de 0, de cima para baixo. O canto do
 * Canvas tem sempre a cor do fundo, porque o contorno dos blocos também a usa.
 */
export function blocks(page: Page): Promise<string[]> {
  return page.locator('#game').evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const context = canvas.getContext('2d')!;
    const colorAt = (x: number, y: number) => context.getImageData(x, y, 1, 1).data.join();
    const background = colorAt(0, 0);
    const size = canvas.width / 10;
    const found: string[] = [];
    for (let row = 0; row < canvas.height / size; row++) {
      for (let column = 0; column < 10; column++) {
        if (colorAt((column + 0.5) * size, (row + 0.5) * size) !== background) {
          found.push(`${column},${row}`);
        }
      }
    }
    return found;
  });
}

/** Blocos de uma peça O pela coluna e pela linha do canto superior esquerdo. */
export function squareAt(column: number, row: number): string[] {
  return [row, row + 1]
    .filter((y) => y >= 0)
    .flatMap((y) => [`${column},${y}`, `${column + 1},${y}`]);
}

export async function expectStats(
  page: Page,
  score: number,
  level: number,
  lines: number,
  container = '#scoreboard',
): Promise<void> {
  await expect(page.locator(`${container} dd`)).toHaveText([score, level, lines].map(String));
}

/** Simula a saída para outra janela, que o navegador sem janela não reproduz. */
export function leaveWindow(page: Page): Promise<void> {
  return page.evaluate(() => void window.dispatchEvent(new Event('blur')));
}

export function returnToWindow(page: Page): Promise<void> {
  return page.evaluate(() => void window.dispatchEvent(new Event('focus')));
}

/** Simula a troca de aba, pelo mesmo motivo. */
export function setTabHidden(page: Page, hidden: boolean): Promise<void> {
  return page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: value ? 'hidden' : 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}
