import { expect, test, type Page } from '@playwright/test';
import {
  blocks,
  blockSize,
  expectPlay,
  FIRST_FOUR_LINES,
  FOUR_LINES_BAGS,
  FOUR_LINES_SETUP,
  FRAME_MS,
  gameOver,
  ghost,
  loseGame,
  openGame,
  paused,
  PIECES,
  play,
  ready,
  SECOND_FOUR_LINES,
  startGame,
} from './game-page';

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
      for (const element of document.querySelectorAll('#game, #scoreboard dd, .side, .side *')) {
        const name = element.id || element.className || element.tagName;
        if (!inside(element, screen)) found.push(`fora da tela: ${name}`);
        if (element.scrollWidth > element.clientWidth) found.push(`texto cortado: ${name}`);
      }
      const panel = document.querySelector('#panel-ready:not([hidden]), .panel:not([hidden])');
      for (const element of panel?.querySelectorAll('*') ?? []) {
        // A página tem as tabelas de gestos e de teclas, e mostra só uma delas.
        if (!element.checkVisibility()) continue;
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
  // Textos mais longos juntos, difíceis de obter jogando. Com o relógio parado, eles ficam.
  await page.keyboard.press('c');
  await page.evaluate(() => {
    document.querySelector('#play-name')!.textContent = 'T-Spin mini simples';
    document.querySelector('#play-bonus')!.textContent = 'Sequência difícil';
    document.querySelector('#combo')!.textContent = 'Combo 12';
  });
  await expectFits();
  await expectPlay(page, 'T-Spin mini simples', 'Sequência difícil', 'Combo 12');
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
  const size = await blockSize(page);
  const middle = Math.floor(size / 2);
  // Dentro do contorno da peça fantasma, a partir de cada lado do bloco.
  const near = Math.floor(size / 9);
  const far = size - 1 - near;

  for (const piece of PIECES) {
    // A linha 0 tem a base da peça que acabou de nascer.
    const [column] = (await blocks(page))[0].split(',').map(Number);
    const color = await pixel(page, column * size + middle, middle);
    const ratio = contrast(color, background);
    measured.push(`${piece}: rgb(${color.join(', ')}) ${ratio.toFixed(2)}:1`);

    expect(ratio, piece).toBeGreaterThanOrEqual(3);
    expect(hue(color), piece).toBeGreaterThanOrEqual(hues[piece][0]);
    expect(hue(color), piece).toBeLessThanOrEqual(hues[piece][1]);
    for (const x of [column * size, column * size + size - 1, (column + 1) * size]) {
      const edge = await pixel(page, x, middle);
      expect(contrast(color, edge), `contorno da ${piece}`).toBeGreaterThanOrEqual(3);
    }

    // A fantasma tem o contorno na cor da peça e o centro na cor do fundo.
    const shadow = await ghost(page);
    expect(shadow, piece).toHaveLength(4);
    for (const cell of shadow) {
      const [left, top] = cell.split(',').map((value) => Number(value) * size);
      for (const [x, y] of [[near, middle], [far, middle], [middle, near], [middle, far]]) {
        expect(await pixel(page, left + x, top + y), `fantasma da ${piece}`).toEqual(color);
      }
      expect(await pixel(page, left + middle, top + middle), `centro da ${piece}`).toEqual(background);
    }
    await page.keyboard.press('Space');
  }
  test.info().annotations.push({ type: 'contraste das peças', description: measured.join(' | ') });
});

test('os textos têm contraste de 4,5:1, mesmo no painel sobre qualquer peça', async ({ page }) => {
  /**
   * Menor contraste de cada tela, com a cor calculada pelo navegador para cada texto visível e a
   * opacidade do elemento e dos que o contêm.
   */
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
        const overBoard = parent.closest('.panel') !== null;
        const ancestors: Element[] = [];
        for (let node: Element | null = parent; node; node = node.parentElement) {
          ancestors.unshift(node);
        }
        let opacity = 1;
        const layers = [];
        for (const node of ancestors) {
          const style = getComputedStyle(node);
          opacity *= Number(style.opacity);
          if (overBoard && !node.closest('.panel')) continue;
          const [r, g, b, a] = parse(style.backgroundColor);
          layers.push([r, g, b, a * opacity]);
        }
        const [r, g, b, a] = parse(getComputedStyle(parent).color);
        layers.push([r, g, b, a * opacity]);
        found.push({ text, layers, overBoard });
      }
      return found;
    });
    expect(texts.length).toBeGreaterThan(0);
    const ratios = texts.flatMap(({ text, layers, overBoard }) =>
      (overBoard ? boardColors : [[255, 255, 255] as Rgb]).map((base) => {
        const paint = (below: Rgb, [r, g, b, a]: number[]) =>
          [r, g, b].map((value, i) => value * a + below[i] * (1 - a)) as Rgb;
        const background = layers.slice(0, -1).reduce(paint, base);
        return { text, ratio: contrast(paint(background, layers.at(-1)!), background) };
      }),
    );
    const worst = ratios.reduce((min, item) => (item.ratio < min.ratio ? item : min));
    return { ...worst, texts: texts.map(({ text }) => text) };
  };

  // O pior fundo possível de um painel é uma peça clara: usa as cores lidas do Canvas.
  await startGame(page, ...FOUR_LINES_BAGS);
  const colors: Rgb[] = [await pixel(page, 0, 0)];
  const size = await blockSize(page);
  for (const moves of FOUR_LINES_SETUP) {
    const [column] = (await blocks(page))[0].split(',').map(Number);
    colors.push(await pixel(page, Math.floor((column + 0.5) * size), Math.floor(size / 2)));
    await play(page, moves);
  }
  expect(new Set(colors.map(String)).size).toBe(1 + PIECES.length);
  // Deixa na tela todos os textos dos painéis novos.
  await play(page, FIRST_FOUR_LINES + SECOND_FOUR_LINES);
  await page.clock.runFor(100 + FRAME_MS);
  await page.keyboard.press('c');

  const measured: string[] = [];
  const check = async (name: string) => {
    const { text, ratio, texts } = await lowest(colors);
    measured.push(`${name}: ${ratio.toFixed(2)}:1 em "${text}"`);
    expect(ratio, `${name}: ${text}`).toBeGreaterThanOrEqual(4.5);
    return texts;
  };
  expect(await check('partida')).toEqual(
    expect.arrayContaining([
      'Peça guardada',
      'Bloqueada',
      'Quatro linhas',
      'Sequência difícil',
      'Combo 1',
      'Próximas peças',
    ]),
  );
  await page.keyboard.press('p');
  await expect(paused(page)).toBeVisible();
  await check('pausa');
  await page.keyboard.press('p');
  await loseGame(page);
  await check('fim de jogo');
  await page.reload();
  await expect(ready(page)).toBeVisible();
  expect(await check('início')).toContain('Vazia');
  test.info().annotations.push({ type: 'contraste dos textos', description: measured.join(' | ') });
});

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
    /^Guardar ou trocar a peça\s*C$/,
    /^Pausar e continuar\s*P ou Esc$/,
    /^Reiniciar \(na pausa\)\s*R$/,
    /^Começar e jogar de novo\s*Enter$/,
  ]);

  await page.keyboard.press('Enter');
  await page.keyboard.press('c');
  await page.keyboard.press('p');
  await expect(
    paused(page).getByRole('row', { name: /^Guardar ou trocar a peça\s*C$/ }),
  ).toBeVisible();
  await page.keyboard.press('p');
  await loseGame(page);
  const over = gameOver(page);
  await expect(over).toHaveCSS('background-color', /rgba\(.+, 0\.\d+\)/);
  await expect(page.locator('#game')).toBeVisible();
  await expect(over.locator('dt')).toHaveText(['Pontos', 'Nível', 'Linhas']);
  await expect(page.locator('html')).not.toHaveAttribute('data-canvas-text');
});
