import { expect, test, type Page } from '@playwright/test';
import {
  blocks,
  blockSize,
  expectFits,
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
import { lowest, textContrasts } from './contrast';
import { recordRows, saveRecords, TEN_RECORDS } from './saved-records';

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

function pixel(page: Page, x: number, y: number, canvas = '#game'): Promise<Rgb> {
  return page.locator(canvas).evaluate(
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
  expect(page.viewportSize()).toEqual({ width: 1280, height: 600 });
  await openGame(page);
  await expect(ready(page)).toBeVisible();
  await expectFits(page);

  const board = (await page.locator('#game').boundingBox())!;
  const scoreboard = (await page.locator('#scoreboard').boundingBox())!;
  expect(Math.abs(board.x + board.width / 2 - 640)).toBeLessThanOrEqual(1);
  expect(board.height / board.width).toBe(2);
  expect(scoreboard.x).toBeGreaterThan(board.x + board.width);

  await page.keyboard.press('Enter');
  await expectFits(page);
  // Textos mais longos juntos, difíceis de obter jogando. Com o relógio parado, eles ficam.
  await page.keyboard.press('c');
  await page.evaluate(() => {
    document.querySelector('#play-name')!.textContent = 'T-Spin mini simples';
    document.querySelector('#play-bonus')!.textContent = 'Sequência difícil';
    document.querySelector('#combo')!.textContent = 'Combo 12';
  });
  await expectFits(page);
  await expectPlay(page, 'T-Spin mini simples', 'Sequência difícil', 'Combo 12');
  await page.keyboard.press('p');
  await expect(paused(page)).toBeVisible();
  await expectFits(page);
  await page.keyboard.press('p');
  await loseGame(page);
  await expectFits(page);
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
  // O fundo do tabuleiro fica em outro Canvas, atrás do que tem os blocos.
  const board = await pixel(page, middle, middle, '#effects');
  // Dentro do contorno da peça fantasma, a partir de cada lado do bloco.
  const near = Math.floor(size / 9);
  const far = size - 1 - near;

  for (const piece of PIECES) {
    // A linha 0 tem a base da peça que acabou de nascer.
    const [column] = (await blocks(page))[0].split(',').map(Number);
    const color = await pixel(page, column * size + middle, middle);
    const ratio = contrast(color, board);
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

test('os textos têm contraste de 4,5:1 em todas as telas, na imagem final', async ({ page }) => {
  const measured: string[] = [];
  const check = async (name: string) => {
    const texts = await textContrasts(page);
    const worst = lowest(texts);
    measured.push(`${name}: ${worst.ratio.toFixed(2)}:1 em "${worst.name}"`);
    expect(worst.ratio, `${name}: ${worst.name}`).toBeGreaterThanOrEqual(4.5);
    return texts.map((text) => text.name);
  };
  await openGame(page, ...FOUR_LINES_BAGS);
  expect(await check('início sem recordes')).toContain('Nenhum recorde ainda.');
  await saveRecords(page, TEN_RECORDS);
  await expect(recordRows(page)).toHaveCount(10);
  expect(await check('início com recordes')).toEqual(expect.arrayContaining(['1º ★', '80%', 'ligado']));
  await ready(page).getByRole('button', { name: /Som/ }).click();
  expect(await check('início silenciado')).toContain('silenciado');

  // Deixa na tela todos os textos da partida.
  await page.keyboard.press('Escape');
  await ready(page).getByRole('button', { name: 'Jogar' }).click();
  await play(page, FOUR_LINES_SETUP.join('') + FIRST_FOUR_LINES + SECOND_FOUR_LINES);
  await page.clock.runFor(100 + FRAME_MS);
  await page.keyboard.press('c');
  expect(await check('partida')).toEqual(
    expect.arrayContaining([
      'Peça guardada',
      'Bloqueada',
      'Quatro linhas',
      'Sequência difícil',
      'Combo 1',
      'Próximas peças',
      'Mudo',
    ]),
  );
  await page.keyboard.press('p');
  await expect(paused(page)).toBeVisible();
  await check('pausa');
  await page.keyboard.press('p');
  await loseGame(page);
  expect(await check('fim de jogo')).toContain('Fim de jogo');
  await saveRecords(page, []);
  await page.keyboard.press('Enter');
  await loseGame(page);
  expect(await check('fim com primeiro lugar')).toContain('Primeiro lugar!');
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
