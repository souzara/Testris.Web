import { expect, test, type Page } from '@playwright/test';
import { blocks, gameOver, loseGame, openGame, paused, PIECES, ready, startGame } from './game-page';

type Rgb = [number, number, number];

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

function hue([r, g, b]: Rgb): number {
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  const sector =
    max === r ? (g - b) / range : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return (sector * 60 + 360) % 360;
}

function pixel(page: Page, x: number, y: number): Promise<Rgb> {
  return page.locator('#game').evaluate(
    (canvas, [left, top]) => {
      const context = (canvas as HTMLCanvasElement).getContext('2d')!;
      return [...context.getImageData(left, top, 1, 1).data].slice(0, 3) as [number, number, number];
    },
    [x, y],
  );
}

test('tudo cabe sem rolagem em 1280 × 600, com o tabuleiro no centro e o placar à direita', async ({
  page,
}) => {
  const expectFits = async () => {
    const problems = await page.evaluate(() => {
      const root = document.documentElement;
      const found: string[] = [];
      if (root.scrollWidth > innerWidth || root.scrollHeight > innerHeight) {
        found.push('a página rola');
      }
      const inside = (element: Element, area: { left: number; top: number; right: number; bottom: number }) => {
        const box = element.getBoundingClientRect();
        return box.left >= area.left && box.top >= area.top && box.right <= area.right && box.bottom <= area.bottom;
      };
      const screen = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      for (const element of document.querySelectorAll('#game, #scoreboard, #scoreboard dd')) {
        if (!inside(element, screen)) found.push(`fora da tela: ${element.id || element.className}`);
      }
      const panel = document.querySelector('.panel:not([hidden])');
      for (const element of panel?.querySelectorAll('*') ?? []) {
        if (!inside(element, panel!.getBoundingClientRect())) {
          found.push(`fora do painel: ${element.textContent}`);
        }
      }
      return found;
    });
    expect(problems).toEqual([]);
  };

  expect(page.viewportSize()).toEqual({ width: 1280, height: 600 });
  await openGame(page);
  await expect(ready(page)).toBeVisible();
  await expectFits();

  const board = (await page.locator('#game').boundingBox())!;
  const scoreboard = (await page.locator('#scoreboard').boundingBox())!;
  expect(Math.abs(board.x + board.width / 2 - 640)).toBeLessThanOrEqual(1);
  expect(board.height / board.width).toBe(2);
  expect(scoreboard.x).toBeGreaterThan(board.x + board.width);

  await page.keyboard.press('Enter');
  await expectFits();
  await page.keyboard.press('p');
  await expect(paused(page)).toBeVisible();
  await expectFits();
  await page.keyboard.press('p');
  await loseGame(page);
  await expectFits();
});

test('as peças têm as cores definidas, contraste de 3:1 e contorno entre os blocos', async ({
  page,
}) => {
  const hues: Record<string, [number, number]> = {
    I: [175, 200],
    O: [43, 65],
    T: [260, 300],
    S: [100, 160],
    Z: [0, 12],
    J: [205, 245],
    L: [18, 38],
  };
  const measured: string[] = [];
  await startGame(page, PIECES);
  const background = await pixel(page, 0, 0);

  for (const piece of PIECES) {
    // A linha 0 tem a base da peça que acabou de nascer.
    const [column] = (await blocks(page))[0].split(',').map(Number);
    const color = await pixel(page, column * 27 + 13, 13);
    const ratio = contrast(color, background);
    measured.push(`${piece}: rgb(${color.join(', ')}) ${ratio.toFixed(2)}:1`);

    expect(ratio, piece).toBeGreaterThanOrEqual(3);
    expect(hue(color), piece).toBeGreaterThanOrEqual(hues[piece][0]);
    expect(hue(color), piece).toBeLessThanOrEqual(hues[piece][1]);
    for (const x of [column * 27, column * 27 + 26, column * 27 + 27]) {
      const edge = await pixel(page, x, 13);
      expect(contrast(color, edge), `contorno da ${piece}`).toBeGreaterThanOrEqual(3);
    }
    await page.keyboard.press('Space');
  }
  test.info().annotations.push({ type: 'contraste das peças', description: measured.join(' | ') });
});

test('os textos têm contraste de 4,5:1, mesmo no painel sobre qualquer peça', async ({ page }) => {
  /** Menor contraste de cada tela, com a cor calculada pelo navegador para cada texto visível. */
  const lowest = async (boardColors: Rgb[]) => {
    const texts = await page.evaluate(() => {
      const parse = (color: string) => {
        const [r, g, b, a = 1] = color.match(/[\d.]+/g)!.map(Number);
        return [r, g, b, a];
      };
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const found = [];
      while (walker.nextNode()) {
        const parent = walker.currentNode.parentElement!;
        const text = walker.currentNode.textContent!.trim();
        if (!text || !parent.checkVisibility()) continue;
        const layers = [];
        for (let node: Element | null = parent; node; node = node.parentElement) {
          layers.unshift(parse(getComputedStyle(node).backgroundColor));
          if (node.matches('.panel')) break;
        }
        const overBoard = parent.closest('.panel') !== null;
        found.push({ text, color: parse(getComputedStyle(parent).color), layers, overBoard });
      }
      return found;
    });
    expect(texts.length).toBeGreaterThan(0);
    const ratios = texts.flatMap(({ text, color, layers, overBoard }) =>
      (overBoard ? boardColors : [[255, 255, 255] as Rgb]).map((base) => {
        const background = layers.reduce<Rgb>(
          (below, [r, g, b, a]) =>
            [r, g, b].map((value, i) => value * a + below[i] * (1 - a)) as Rgb,
          base,
        );
        return { text, ratio: contrast(color.slice(0, 3) as Rgb, background) };
      }),
    );
    return ratios.reduce((min, item) => (item.ratio < min.ratio ? item : min));
  };

  // O pior fundo possível de um painel é uma peça clara: usa as cores lidas do Canvas.
  await startGame(page, PIECES);
  const colors: Rgb[] = [await pixel(page, 0, 0)];
  for (let i = 0; i < PIECES.length; i++) {
    const [column] = (await blocks(page))[0].split(',').map(Number);
    colors.push(await pixel(page, column * 27 + 13, 13));
    await page.keyboard.press('Space');
  }

  const measured: string[] = [];
  const check = async (name: string) => {
    const { text, ratio } = await lowest(colors);
    measured.push(`${name}: ${ratio.toFixed(2)}:1 em "${text}"`);
    expect(ratio, `${name}: ${text}`).toBeGreaterThanOrEqual(4.5);
  };
  await check('partida');
  await page.keyboard.press('p');
  await expect(paused(page)).toBeVisible();
  await check('pausa');
  await page.keyboard.press('p');
  await dropUntilOver(page);
  await check('fim de jogo');
  await page.reload();
  await expect(ready(page)).toBeVisible();
  await check('início');
  test.info().annotations.push({ type: 'contraste dos textos', description: measured.join(' | ') });
});

async function dropUntilOver(page: Page): Promise<void> {
  for (let i = 0; i < 20 && !(await gameOver(page).isVisible()); i++) {
    await page.keyboard.press('Space');
  }
  await expect(gameOver(page)).toBeVisible();
}

test('os textos são da página, em português, e o tabuleiro aparece atrás dos painéis', async ({
  page,
}) => {
  await page.addInitScript(() => {
    for (const method of ['fillText', 'strokeText'] as const) {
      CanvasRenderingContext2D.prototype[method] = () => {
        document.documentElement.dataset.canvasText = 'true';
      };
    }
  });
  await openGame(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
  await expect(page.locator('#scoreboard dt')).toHaveText(['Pontos', 'Nível', 'Linhas']);
  await expect(ready(page).getByRole('row')).toHaveText([
    /^Mover para os lados\s*← →$/,
    /^Acelerar a queda\s*↓$/,
    /^Derrubar de uma vez\s*Espaço$/,
    /^Girar à direita\s*↑ ou X$/,
    /^Girar à esquerda\s*Z$/,
    /^Pausar e continuar\s*P ou Esc$/,
    /^Reiniciar \(na pausa\)\s*R$/,
    /^Começar e jogar de novo\s*Enter$/,
  ]);

  await page.keyboard.press('Enter');
  await loseGame(page);
  const over = gameOver(page);
  await expect(over).toHaveCSS('background-color', /rgba\(.+, 0\.\d+\)/);
  await expect(page.locator('#game')).toBeVisible();
  await expect(over.locator('dt')).toHaveText(['Pontos', 'Nível', 'Linhas']);
  await expect(page.locator('html')).not.toHaveAttribute('data-canvas-text');
});
