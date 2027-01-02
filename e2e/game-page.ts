import { expect, type Locator, type Page } from '@playwright/test';

/** Mesma ordem do sorteio em `src/rules/pieces.ts`. */
export const PIECES = 'IOTSZJL';

/** Um quadro do relógio controlado, a tolerância dos tempos no navegador. */
export const FRAME_MS = 16;

export const ready = (page: Page) => page.locator('#panel-ready');
export const paused = (page: Page) => page.locator('#panel-paused');
export const gameOver = (page: Page) => page.locator('#panel-game-over');

/** Colunas ocupadas na primeira linha visível por uma peça que acabou de nascer. */
const SPAWN_COLUMNS: Record<string, number[]> = {
  I: [3, 4, 5, 6],
  O: [4, 5],
  T: [3, 4, 5],
  S: [3, 4],
  Z: [4, 5],
  J: [3, 4, 5],
  L: [3, 4, 5],
};

/** Um grupo do sorteio por texto. As peças que faltam entram no fim, na ordem de `PIECES`. */
function completeBag(pieces: string): string[] {
  const bag = [...new Set([...pieces, ...PIECES])];
  if (new Set(pieces).size !== pieces.length || bag.length !== PIECES.length) {
    throw new Error(`Grupo inválido: ${pieces}`);
  }
  return bag;
}

/** Valores de `Math.random` que fazem o sorteio entregar o grupo na ordem dada. */
function drawsFor(bag: string[]): number[] {
  const remaining = [...PIECES];
  return bag.map((piece) => {
    const index = remaining.indexOf(piece);
    const draw = (index + 0.5) / remaining.length;
    remaining.splice(index, 1);
    return draw;
  });
}

/** Abre a página com o relógio parado e os grupos de sete peças na ordem dada, em ciclo. */
export async function openGame(page: Page, ...bags: string[]): Promise<void> {
  await openPage(page, '/', ready(page), bags);
}

/**
 * Abre uma situação da página de demonstração, com o relógio parado, e continua a partida. Falta só
 * derrubar a peça para a jogada acontecer.
 */
export async function openDemo(page: Page, name: string): Promise<void> {
  await openPage(page, `/?demo=${name}`, paused(page));
  await page.keyboard.press('p');
  await expectPlaying(page);
}

async function openPage(
  page: Page,
  path: string,
  screen: Locator,
  bags: string[] = [],
): Promise<void> {
  const start = new Date('2026-01-01T12:00:00Z').getTime();
  await page.clock.install({ time: start });
  await page.addInitScript(
    (draws) => {
      let next = 0;
      Math.random = () => draws[next++ % draws.length];
    },
    (bags.length ? bags : ['O']).flatMap((bag) => drawsFor(completeBag(bag))),
  );
  await page.goto(path);
  await expect(screen).toBeVisible();
  await page.clock.pauseAt(start + 60_000);
}

export async function startGame(page: Page, ...bags: string[]): Promise<void> {
  await openGame(page, ...bags);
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

const KEYS: Record<string, string> = {
  '<': 'ArrowLeft',
  '>': 'ArrowRight',
  '^': 'ArrowUp',
  z: 'z',
  c: 'c',
  _: 'Space',
};

/**
 * Executa jogadas escritas de forma curta: `<` e `>` movem, `^` e `z` giram, `c` guarda, `v`
 * desce uma linha com ↓ (50 ms no nível 1) e `_` derruba. Um número depois repete a ação.
 */
export async function play(page: Page, moves: string): Promise<void> {
  for (const [, move, count] of moves.matchAll(/([<>^zcv_])(\d*)/g)) {
    const times = Number(count || 1);
    if (move === 'v') {
      await page.keyboard.down('ArrowDown');
      await page.clock.runFor(50 * times);
      await page.keyboard.up('ArrowDown');
    } else {
      await pressTimes(page, KEYS[move], times);
    }
  }
}

/** Peças derrubadas no centro, sem mover, até perder uma partida com os grupos padrão. */
export const DROPS_TO_LOSE = 12;

/** Derruba peças no centro, quaisquer que sejam, até a partida terminar. */
export async function loseGame(page: Page): Promise<void> {
  for (let i = 0; i < 20 && !(await gameOver(page).isVisible()); i++) {
    await page.keyboard.press('Space');
  }
  await expect(gameOver(page)).toBeVisible();
}

/**
 * Oito linhas completas, menos a última coluna, com uma I em jogo e outra guardada: bastam
 * `FIRST_FOUR_LINES` e `SECOND_FOUR_LINES` para duas peças seguidas limparem quatro linhas.
 */
export const FOUR_LINES_BAGS = ['IOLTZSJ', 'OTIJZSL', 'SLZJOIT'];
export const FOUR_LINES_SETUP =
  'c <4_ ^<2_ >1_ >3_ ^2_ ^2>3_ <4_ ^2<1_ >2_ <3_ ^2<1_ ^_ >3_ ^<4_ ^>2_ ^2<2_ ^2_ >3_'.split(' ');
export const FIRST_FOUR_LINES = '^>5_';
export const SECOND_FOUR_LINES = 'c^>5_';

/**
 * Três rodadas de dez peças que se encaixam e esvaziam o tabuleiro, com os pontos, o nível e as
 * linhas esperados no fim de cada uma.
 */
export const MATCH_BAGS = ['OLIZTSJ', 'OTIJSLZ', 'OSLJZIT', 'LIJTOZS', 'LI'];
export const MATCH_ROUNDS = [
  { moves: '<4_ ^<2_ >1_ ^2>4_ _ z>2_ ^2>4_ <4_ ^2<1_ >3_', score: 820, level: 1, next: 'J' },
  { moves: '<3_ ^<2_ ^_ ^2>2_ >4_ ^<4_ ^2>4_ ^2<2_ ^2>1_ ^2>3_', score: 1634, level: 1, next: 'T' },
  { moves: '<3_ _ z>2_ >4_ ^<4_ <2_ z>1_ ^>3_ z>5_ <2_', score: 2702, level: 2, next: 'O' },
];

/**
 * Blocos vistos no Canvas, como "coluna,linha" a partir de 0, de cima para baixo. A peça
 * fantasma não entra, porque o centro dela é vazio.
 */
export function blocks(page: Page): Promise<string[]> {
  return readCells(page, 'block');
}

/** Blocos da peça fantasma: só o contorno, sem a parte coberta pela peça ativa. */
export function ghost(page: Page): Promise<string[]> {
  return readCells(page, 'ghost');
}

/** Lado de um bloco do tabuleiro, em pixels do Canvas. */
export function blockSize(page: Page): Promise<number> {
  return page.locator('#game').evaluate((canvas) => (canvas as HTMLCanvasElement).width / 10);
}

/**
 * O canto do Canvas tem sempre a cor do fundo, porque o contorno dos blocos também a usa e o da
 * peça fantasma é recuado.
 */
function readCells(page: Page, wanted: 'block' | 'ghost'): Promise<string[]> {
  return page.locator('#game').evaluate((element, kind) => {
    const canvas = element as HTMLCanvasElement;
    const context = canvas.getContext('2d')!;
    const colorAt = (x: number, y: number) => context.getImageData(x, y, 1, 1).data.join();
    const background = colorAt(0, 0);
    const size = canvas.width / 10;
    // Cai no contorno da peça fantasma, que é proporcional ao bloco.
    const inset = Math.floor(size / 9);
    const found: string[] = [];
    for (let row = 0; row < canvas.height / size; row++) {
      for (let column = 0; column < 10; column++) {
        const filled = colorAt((column + 0.5) * size, (row + 0.5) * size) !== background;
        const outlined = colorAt(column * size + inset, row * size + inset) !== background;
        if (kind === 'block' ? filled : outlined && !filled) {
          found.push(`${column},${row}`);
        }
      }
    }
    return found;
  }, wanted);
}

/** Blocos visíveis de uma peça que acabou de nascer. */
export function spawned(piece: string): string[] {
  return SPAWN_COLUMNS[piece].map((column) => `${column},0`);
}

const MINIATURES: Record<string, string> = {
  'XXXX': 'I',
  'XX/XX': 'O',
  '.X./XXX': 'T',
  '.XX/XX.': 'S',
  'XX./.XX': 'Z',
  'X../XXX': 'J',
  '..X/XXX': 'L',
};

/** Peças de um painel, de cima para baixo, reconhecidas pela forma, com a cor e o lado do bloco. */
export async function miniatures(
  page: Page,
  panel: '#queue' | '#held',
): Promise<{ piece: string; color: string; size: number }[]> {
  const found = await page.locator(panel).evaluate((element, slotCount) => {
    const canvas = element as HTMLCanvasElement;
    const context = canvas.getContext('2d')!;
    const colorAt = (x: number, y: number) => context.getImageData(x, y, 1, 1).data.join();
    const background = colorAt(0, 0);
    const slotHeight = canvas.height / slotCount;
    const outlineOf = (size: number) => Math.max(1, Math.round((size * 2) / 27));
    const slots: { shape: string; color: string; size: number }[] = [];
    for (let top = 0; top < canvas.height; top += slotHeight) {
      const xs: number[] = [];
      const ys: number[] = [];
      for (let y = top; y < top + slotHeight; y++) {
        for (let x = 0; x < canvas.width; x++) {
          if (colorAt(x, y) !== background) {
            xs.push(x);
            ys.push(y);
          }
        }
      }
      if (!xs.length) continue;
      // A I é quatro vezes mais larga que alta, a O é quadrada, e as demais têm três por dois.
      const width = Math.max(...xs) - Math.min(...xs) + 1;
      const height = Math.max(...ys) - Math.min(...ys) + 1;
      const across = width > 3 * height ? 4 : width > 1.2 * height ? 3 : 2;
      // O lado do bloco é o que, sem o contorno na cor do fundo, dá a largura encontrada.
      let size = Math.floor(width / across);
      while (across * size - 2 * outlineOf(size) < width) size++;
      const outline = outlineOf(size);
      const [left, upper] = [Math.min(...xs) - outline, Math.min(...ys) - outline];
      const columns = Math.round((Math.max(...xs) + 1 + outline - left) / size);
      const rows = Math.round((Math.max(...ys) + 1 + outline - upper) / size);
      let color = '';
      const shape = Array.from({ length: rows }, (_, row) =>
        Array.from({ length: columns }, (_, column) => {
          const center = colorAt(left + (column + 0.5) * size, upper + (row + 0.5) * size);
          if (center === background) return '.';
          color = center;
          return 'X';
        }).join(''),
      ).join('/');
      slots.push({ shape, color, size });
    }
    return slots;
  }, panel === '#queue' ? 5 : 1);
  return found.map(({ shape, color, size }) => ({ piece: MINIATURES[shape] ?? shape, color, size }));
}

/** Letras das peças mostradas em um painel, de cima para baixo. */
export async function shownPieces(page: Page, panel: '#queue' | '#held'): Promise<string> {
  return (await miniatures(page, panel)).map(({ piece }) => piece).join('');
}

/** Confere o nome da jogada, o bônus de sequência e o combo mostrados. */
export async function expectPlay(page: Page, name: string, bonus = '', combo = ''): Promise<void> {
  await expect(page.locator('#play-name')).toHaveText(name);
  await expect(page.locator('#play-bonus')).toHaveText(bonus);
  await expect(page.locator('#combo')).toHaveText(combo);
}

export async function readScore(page: Page): Promise<number> {
  return Number(await page.locator('#scoreboard [data-stat="score"]').textContent());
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

/** Confere que a página não rola e que nada da partida nem da tela aberta fica cortado. */
export async function expectFits(page: Page): Promise<void> {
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
