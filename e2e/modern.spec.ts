import { expect, test, type Page } from '@playwright/test';
import {
  blocks,
  expectPlay,
  expectPlaying,
  expectStats,
  FIRST_FOUR_LINES,
  FOUR_LINES_BAGS,
  FOUR_LINES_SETUP,
  FRAME_MS,
  ghost,
  loseGame,
  MATCH_BAGS,
  MATCH_ROUNDS,
  miniatures,
  openGame,
  play,
  readScore,
  SECOND_FOUR_LINES,
  shownPieces,
  spawned,
  startGame,
} from './game-page';

const heldState = (page: Page) => page.locator('#held-state');

/** Prepara o T-Spin sem a fixação da T, que fica já girada e apoiada no encaixe. */
const FULL_T_SPIN = { bag: 'LJIOT', setup: '>2_ >2_ ^2<3_ ^2>4_ zv18z' };
const MINI_T_SPIN = { bag: 'IJZT', setup: '<1_ z<4_ ^>2_ z>5v18^' };

test.describe('próximas peças', () => {
  test('a fila mostra cinco peças, que entram em jogo a partir do topo', async ({ page }) => {
    const bags = ['TLSOZIJ', 'JIZTOSL'];
    const order = [...bags, ...bags].join('');
    await startGame(page, ...bags);

    for (let i = 0; i < 14; i++) {
      expect((await blocks(page)).filter((cell) => cell.endsWith(',0'))).toEqual(spawned(order[i]));
      const queue = await miniatures(page, '#queue');
      expect(queue.map(({ piece }) => piece).join('')).toBe(order.slice(i + 1, i + 6));

      await play(page, i % 2 ? '<3_' : '>3_');

      // A cor diferencia as peças que nascem com a mesma base.
      const [column] = spawned(order[i + 1])[0].split(',').map(Number);
      expect(await boardColor(page, column)).toBe(queue[0].color);
    }
  });
});

test.describe('peça fantasma', () => {
  test('acompanha movimento, rotação e troca e mostra onde a peça se fixa', async ({ page }) => {
    await startGame(page, 'TLSOZIJ');
    expect(await ghost(page)).toEqual(['4,18', '3,19', '4,19', '5,19']);
    await play(page, '<');
    expect(await ghost(page)).toEqual(['3,18', '2,19', '3,19', '4,19']);
    await play(page, '^');
    expect(await ghost(page)).toEqual(['3,17', '3,18', '4,18', '3,19']);
    await play(page, 'c');
    expect(await ghost(page)).toEqual(['5,18', '3,19', '4,19', '5,19']);

    // No chão, sobre outras peças e depois de girar, a peça se fixa onde a fantasma estava.
    let fixed: string[] = [];
    for (const moves of ['', '>', '^<', 'z>2', '^2<3']) {
      await play(page, moves);
      const target = await ghost(page);
      expect(target, moves).toHaveLength(4);
      await play(page, '_');
      const now = (await blocks(page)).filter((cell) => !cell.endsWith(',0'));
      expect(now.filter((cell) => !fixed.includes(cell)), moves).toEqual(target);
      fixed = now;
    }
  });

  test('fica por baixo da peça ativa quando as duas coincidem', async ({ page }) => {
    await startGame(page, 'T');
    await play(page, 'v18');
    await page.clock.runFor(FRAME_MS);
    // Uma linha acima do fundo: só a parte que a peça não cobre aparece.
    expect(await ghost(page)).toEqual(['3,19', '4,19', '5,19']);
    await play(page, 'v');
    await page.clock.runFor(FRAME_MS);
    expect(await ghost(page)).toEqual([]);
    expect(await blocks(page)).toEqual(['4,18', '3,19', '4,19', '5,19']);
  });
});

test.describe('peça guardada', () => {
  test('C guarda, troca sem mudar a fila e fica bloqueada até a fixação', async ({ page }) => {
    await startGame(page, 'TLSOZIJ');
    await expect(heldState(page)).toHaveText('Vazia');
    expect(await shownPieces(page, '#held')).toBe('');

    await page.clock.runFor(2000 + FRAME_MS);
    await play(page, '^<2c');
    expect(await blocks(page)).toEqual(spawned('L'));
    expect(await shownPieces(page, '#queue')).toBe('SOZIJ');
    expect(await shownPieces(page, '#held')).toBe('T');
    await expect(heldState(page)).toHaveText('Bloqueada');
    const [dimmed] = await miniatures(page, '#held');

    await play(page, 'c');
    expect(await blocks(page)).toEqual(spawned('L'));
    expect(await shownPieces(page, '#held')).toBe('T');

    await play(page, '_');
    await expect(heldState(page)).toHaveText('');
    const [free] = await miniatures(page, '#held');
    expect(free.piece).toBe('T');
    expect(free.color).not.toBe(dimmed.color);
    const queue = await shownPieces(page, '#queue');

    await play(page, 'c');
    expect((await blocks(page)).slice(0, 3)).toEqual(spawned('T'));
    expect(await boardColor(page, 3)).toBe(free.color);
    expect(await shownPieces(page, '#held')).toBe('S');
    expect(await shownPieces(page, '#queue')).toBe(queue);
    await expect(heldState(page)).toHaveText('Bloqueada');
    await expect(heldState(page)).toHaveCSS('opacity', '1');
  });

  test('a peça que entra pela troca tem o tempo de ajuste inteiro', async ({ page }) => {
    await startGame(page, 'O');
    await play(page, 'v19');
    await page.clock.runFor(400);
    await play(page, 'cv19');
    await page.clock.runFor(500 - 2 * FRAME_MS);
    expect(await blocks(page)).toEqual(['3,19', '4,19', '5,19', '6,19']);
    await page.clock.runFor(3 * FRAME_MS);
    expect(await blocks(page)).toEqual([...spawned('T'), '3,19', '4,19', '5,19', '6,19']);
  });

  test('C não age no início, na pausa nem no fim de jogo', async ({ page }) => {
    await openGame(page);
    await play(page, 'c');
    await expect(heldState(page)).toHaveText('Vazia');
    await page.keyboard.press('Enter');
    await page.keyboard.press('p');
    await play(page, 'c');
    await expect(heldState(page)).toHaveText('Vazia');
    await page.keyboard.press('p');
    await loseGame(page);
    await play(page, 'c');
    await expect(heldState(page)).toHaveText('Vazia');
    expect(await shownPieces(page, '#held')).toBe('');
  });
});

test.describe('jogadas', () => {
  test('duas de quatro linhas seguidas valem 800 e 1250 e mostram sequência e combo', async ({
    page,
  }) => {
    await startGame(page, ...FOUR_LINES_BAGS);
    await play(page, FOUR_LINES_SETUP.join(''));
    const before = await readScore(page);

    // Cada I cai 17 linhas, a 2 pontos por linha.
    await play(page, FIRST_FOUR_LINES);
    await expectStats(page, before + 800 + 34, 1, 4);
    await expectPlay(page, 'Quatro linhas');

    await play(page, SECOND_FOUR_LINES);
    await expectStats(page, before + 800 + 34 + 1250 + 34, 1, 8);

    // O mesmo nome some por 0,1 s, reaparece e dura 2 s desde a nova jogada.
    await expectPlay(page, '', '', 'Combo 1');
    await page.clock.runFor(100 - FRAME_MS);
    await expectPlay(page, '', '', 'Combo 1');
    await page.clock.runFor(2 * FRAME_MS);
    await expectPlay(page, 'Quatro linhas', 'Sequência difícil', 'Combo 1');
    await page.clock.runFor(1900 - 2 * FRAME_MS);
    await expectPlay(page, 'Quatro linhas', 'Sequência difícil', 'Combo 1');
    await page.clock.runFor(2 * FRAME_MS);
    await expectPlay(page, '', '', 'Combo 1');

    await play(page, '_');
    await expectPlay(page, '');
  });

  for (const [name, { bag, setup }, points] of [
    ['T-Spin simples', FULL_T_SPIN, 800],
    ['T-Spin mini simples', MINI_T_SPIN, 200],
  ] as const) {
    test(`${name} vale ${points} pontos e mostra o nome`, async ({ page }) => {
      await startGame(page, bag);
      await play(page, setup);
      const before = await readScore(page);
      await expectPlay(page, '');
      await play(page, '_');
      await expectStats(page, before + points, 1, 1);
      await expectPlay(page, name);
    });
  }

  test('descer a T depois de girar anula o T-Spin no mesmo encaixe', async ({ page }) => {
    const spots: string[][] = [];
    for (const [moves, name, points] of [
      ['<3v17^', 'T-Spin mini', 100],
      ['^<4v18', '', 0],
    ] as const) {
      await startGame(page, 'OSZT');
      await play(page, `z>5_ <3_ >3_ ${moves}`);
      const before = await readScore(page);
      await play(page, '_');
      await expectStats(page, before + points, 1, 0);
      await expectPlay(page, name);
      spots.push(await blocks(page));
    }
    expect(spots[0]).toEqual(spots[1]);
  });

  test('uma jogada com outro nome substitui a anterior na hora', async ({ page }) => {
    await startGame(page, ...MATCH_BAGS);
    await play(page, MATCH_ROUNDS[0].moves + MATCH_ROUNDS[1].moves);
    // Uma limpeza dupla e outra simples logo depois, sem o relógio andar.
    const seen: string[] = [];
    for (const moves of MATCH_ROUNDS[2].moves.split(' ')) {
      await play(page, moves);
      seen.push((await page.locator('#play-name').textContent()) ?? '');
    }
    const double = seen.indexOf('Dupla');
    expect(double).toBeGreaterThan(0);
    expect(seen.slice(double)).toContain('Simples');
    expect(seen.slice(double).every((name) => name === 'Dupla' || name === 'Simples')).toBe(true);
  });

  test('a pausa congela o tempo do nome, que continua visível', async ({ page }) => {
    await startGame(page, FULL_T_SPIN.bag);
    await play(page, `${FULL_T_SPIN.setup}_`);
    await page.clock.runFor(1500);
    await page.keyboard.press('p');
    await page.clock.runFor(5000);
    await expectPlay(page, 'T-Spin simples');
    await page.keyboard.press('p');
    await page.clock.runFor(500 - FRAME_MS);
    await expectPlay(page, 'T-Spin simples');
    await page.clock.runFor(2 * FRAME_MS);
    await expectPlay(page, '');
  });

  test('as jogadas e o combo não são anunciados por leitores de tela', async ({ page }) => {
    await openGame(page);
    const announced = await page.evaluate(() =>
      ['#play-name', '#play-bonus', '#combo', '#held-state'].filter((selector) =>
        document
          .querySelector(selector)!
          .closest(
            '[aria-live]:not([aria-live="off"]), output, [role="status"], [role="alert"], [role="log"], [role="timer"], [role="marquee"]',
          ),
      ),
    );
    expect(announced).toEqual([]);
  });
});

test.describe('painéis ao longo da partida', () => {
  test('ficam nos lados e na ordem definidos e nada muda de lugar', async ({ page }) => {
    const boxes = async () => {
      const found: Record<string, { x: number; y: number; width: number; height: number }> = {};
      for (const id of ['game', 'held', 'held-state', 'play-name', 'play-bonus', 'combo', 'queue', 'scoreboard']) {
        found[id] = (await page.locator(`#${id}`).boundingBox())!;
        // O fundo dos textos da jogada tem a largura do texto. Ele não pode chegar ao tabuleiro.
        if (['play-name', 'play-bonus', 'combo'].includes(id)) {
          expect(found[id].x + found[id].width, id).toBeLessThanOrEqual(found.game.x);
          found[id].width = 0;
        }
      }
      return found;
    };
    await openGame(page, ...FOUR_LINES_BAGS);
    const initial = await boxes();
    const bottom = (id: string) => initial[id].y + initial[id].height;
    for (const id of ['held', 'held-state', 'play-name', 'play-bonus', 'combo']) {
      expect(initial[id].x + initial[id].width, id).toBeLessThanOrEqual(initial.game.x);
    }
    for (const id of ['queue', 'scoreboard']) {
      expect(initial[id].x, id).toBeGreaterThanOrEqual(initial.game.x + initial.game.width);
    }
    expect(initial['play-name'].y).toBeGreaterThanOrEqual(bottom('held'));
    expect(initial.combo.y).toBeGreaterThanOrEqual(bottom('play-name'));
    expect(initial.scoreboard.y).toBeGreaterThanOrEqual(bottom('queue'));

    await page.keyboard.press('Enter');
    expect(await boxes()).toEqual(initial);
    await play(page, FOUR_LINES_SETUP[0]);
    await expect(heldState(page)).toHaveText('Bloqueada');
    expect(await boxes()).toEqual(initial);
    await play(page, FOUR_LINES_SETUP.slice(1).join('') + FIRST_FOUR_LINES + SECOND_FOUR_LINES);
    await page.clock.runFor(100 + FRAME_MS);
    await expectPlay(page, 'Quatro linhas', 'Sequência difícil', 'Combo 1');
    expect(await boxes()).toEqual(initial);
    await page.keyboard.press('p');
    expect(await boxes()).toEqual(initial);
    await page.keyboard.press('p');
    await loseGame(page);
    expect(await boxes()).toEqual(initial);
  });

  test('antes da primeira partida estão vazios', async ({ page }) => {
    await openGame(page);
    expect(await shownPieces(page, '#queue')).toBe('');
    expect(await shownPieces(page, '#held')).toBe('');
    await expect(heldState(page)).toHaveText('Vazia');
    await expectPlay(page, '');
  });

  test('no fim de jogo ficam como estavam, e jogar de novo os zera', async ({ page }) => {
    await startGame(page, FULL_T_SPIN.bag);
    await play(page, `${FULL_T_SPIN.setup}_c`);
    await loseGame(page);
    const queue = await shownPieces(page, '#queue');
    const held = await shownPieces(page, '#held');
    expect(queue).toHaveLength(5);
    expect(held).toHaveLength(1);
    await expectPlay(page, 'T-Spin simples');

    await page.clock.runFor(5000);
    await expectPlay(page, 'T-Spin simples');
    expect(await shownPieces(page, '#queue')).toBe(queue);
    expect(await shownPieces(page, '#held')).toBe(held);

    await page.keyboard.press('Enter');
    await expectNewMatch(page);
  });

  test('reiniciar zera a fila, a peça guardada, a troca, o nome e o combo', async ({ page }) => {
    await startGame(page, ...FOUR_LINES_BAGS);
    await play(page, FOUR_LINES_SETUP.join('') + FIRST_FOUR_LINES + SECOND_FOUR_LINES);
    await page.clock.runFor(100 + FRAME_MS);
    await play(page, 'c');
    await expect(heldState(page)).toHaveText('Bloqueada');
    await expectPlay(page, 'Quatro linhas', 'Sequência difícil', 'Combo 1');

    await page.keyboard.press('p');
    await page.keyboard.press('r');
    await expectNewMatch(page);
  });
});

/** Estado de uma partida nova: fila de um grupo inteiro e troca liberada. */
async function expectNewMatch(page: Page): Promise<void> {
  await expectPlaying(page);
  await expectStats(page, 0, 1, 0);
  await expectPlay(page, '');
  await expect(heldState(page)).toHaveText('Vazia');
  expect(await shownPieces(page, '#held')).toBe('');
  const queue = await shownPieces(page, '#queue');
  expect(new Set(queue).size).toBe(5);
  await play(page, 'c');
  await expect(heldState(page)).toHaveText('Bloqueada');
  expect(await shownPieces(page, '#held')).toHaveLength(1);
  expect((await shownPieces(page, '#queue')).slice(0, 4)).toBe(queue.slice(1));
}

/** Cor do bloco na primeira linha visível do tabuleiro. */
function boardColor(page: Page, column: number): Promise<string> {
  return page.locator('#game').evaluate((element, x) => {
    const canvas = element as HTMLCanvasElement;
    const size = canvas.width / 10;
    const context = canvas.getContext('2d')!;
    return context.getImageData((x + 0.5) * size, size / 2, 1, 1).data.join();
  }, column);
}
