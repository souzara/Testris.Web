import { expect, test, type Page } from '@playwright/test';
import { lowest, pieceContrasts, textContrasts } from './contrast';
import {
  blocks,
  blockSize,
  expectFits,
  expectPlaying,
  expectStats,
  FRAME_MS,
  gameOver,
  ghost,
  loseGame,
  miniatures,
  openDemo,
  openGame,
  PIECES,
  play,
  readScore,
  startGame,
} from './game-page';

test.use({ contextOptions: { reducedMotion: 'no-preference' } });

const picture = (page: Page, canvas: string) =>
  page.locator(canvas).evaluate((element) => (element as HTMLCanvasElement).toDataURL());
const border = (page: Page) =>
  page.locator('#playfield').evaluate(({ style }) => [style.outline, style.boxShadow]);
const shake = (page: Page) => page.locator('#playfield').evaluate(({ style }) => style.transform);
const reduce = (page: Page, on: boolean) =>
  page.emulateMedia({ reducedMotion: on ? 'reduce' : 'no-preference' });

test.describe('comandos durante as animações', () => {
  test('a peça desliza, mas a posição vale na hora', async ({ page }) => {
    await startGame(page, 'O');
    const before = await blocks(page);
    await play(page, '>2');
    expect(await blocks(page), 'ainda no lugar antigo').toEqual(before);
    await page.clock.runFor(150);
    expect(await blocks(page)).toEqual(['6,0', '7,0']);
    // Derrubada logo após mover, sem esperar o deslize.
    await play(page, '<4_');
    expect((await blocks(page)).slice(-2)).toEqual(['2,19', '3,19']);
  });

  test('nenhum se perde, e a queda e a fixação têm os mesmos tempos sem animação', async ({ page }) => {
    const run = async (reduced: boolean) => {
      await reduce(page, reduced);
      await openDemo(page, 'quatro');
      const seen: unknown[] = [];
      const wait = async (time: number) => {
        await page.clock.runFor(time);
        seen.push(await blocks(page), await ghost(page));
      };
      // A próxima peça já está em jogo e responde durante a limpeza.
      await play(page, '_');
      await wait(0);
      await play(page, '<^');
      await wait(200);
      await play(page, '>3');
      await wait(200);
      await play(page, 'c<2_');
      await wait(150);
      await play(page, '<3v17');
      await wait(300);
      await wait(400);
      seen.push(await readScore(page));
      return seen;
    };
    const animated = await run(false);
    expect(animated).toEqual(await run(true));
  });

  test('os pontos sobem em 0,3 s até o valor exato', async ({ page }) => {
    await openDemo(page, 'quatro');
    await page.keyboard.press('Space');
    await page.clock.runFor(100);
    const middle = await readScore(page);
    await page.clock.runFor(200 + FRAME_MS);
    const final = await readScore(page);
    expect(middle).toBeGreaterThan(0);
    expect(middle).toBeLessThan(final);
    expect(final).toBeGreaterThanOrEqual(800);
    await page.clock.runFor(500);
    expect(await readScore(page)).toBe(final);
  });
});

test('pausar congela tudo, que segue de onde parou ao continuar', async ({ page }) => {
  await openDemo(page, 'quatro');
  const idle = await picture(page, '#effects');
  await page.keyboard.press('Space');
  await page.clock.runFor(200);
  await page.keyboard.press('p');
  const read = async () => [
    await picture(page, '#backdrop'),
    await picture(page, '#effects'),
    await picture(page, '#game'),
    await shake(page),
    await readScore(page),
  ];
  const frozen = await read();
  expect(frozen[1]).not.toBe(idle);
  await page.clock.runFor(5000);
  expect(await read()).toEqual(frozen);

  await page.keyboard.press('p');
  await page.clock.runFor(200);
  expect(await picture(page, '#effects'), 'o efeito continua').not.toBe(idle);
  expect(await picture(page, '#backdrop')).not.toBe(frozen[0]);
  await page.clock.runFor(600 + 2 * FRAME_MS);
  expect(await picture(page, '#effects'), 'o efeito termina').toBe(idle);
});

test('reiniciar remove os efeitos, menos o fundo', async ({ page }) => {
  await openDemo(page, 'tudo');
  const idle = await picture(page, '#effects');
  await page.keyboard.press('Space');
  await page.clock.runFor(100);
  expect(await shake(page)).not.toBe('');
  await page.keyboard.press('p');
  await page.keyboard.press('r');
  await expectPlaying(page);
  expect(await picture(page, '#effects')).toBe(idle);
  expect(await border(page)).toEqual(['', '']);
  expect(await shake(page)).toBe('');
  await expectStats(page, 0, 1, 0);
  const backdrop = await picture(page, '#backdrop');
  await page.clock.runFor(500);
  expect(await picture(page, '#backdrop')).not.toBe(backdrop);
});

test('no fim de jogo, os efeitos terminam, e os blocos perdem a cor de baixo para cima', async ({ page }) => {
  await startGame(page, 'O');
  const idle = await picture(page, '#effects');
  await loseGame(page);
  const grey = () =>
    page.locator('#game').evaluate((element) => {
      const canvas = element as HTMLCanvasElement;
      const context = canvas.getContext('2d')!;
      const size = canvas.width / 10;
      return Array.from({ length: 20 }, (_, row) => {
        for (let column = 0; column < 10; column++) {
          const pixel = context.getImageData((column + 0.5) * size, (row + 0.5) * size, 1, 1).data;
          if (pixel[3]) return pixel.join() === '100,116,139,255';
        }
        return null;
      }).filter((value) => value !== null);
    });
  await page.clock.runFor(350);
  const half = await grey();
  expect(half[0]).toBe(false);
  expect(half.at(-1)).toBe(true);
  expect(half.indexOf(true)).toBe(half.lastIndexOf(false) + 1);
  await page.clock.runFor(350 + 2 * FRAME_MS);
  expect((await grey()).every(Boolean)).toBe(true);

  // Primeiro lugar: a chuva de fragmentos e a estrela duram 3,2 s.
  const star = () => page.locator('#record-star').evaluate(({ style }) => style.transform);
  expect(await star()).not.toBe('');
  await page.clock.runFor(2500 + 2 * FRAME_MS);
  expect(await star()).toBe('');
  expect(await picture(page, '#effects')).toBe(idle);
  await expect(gameOver(page)).toHaveCSS('opacity', '1');
});

test('o título cai letra por letra em 0,9 s', async ({ page }) => {
  await openGame(page);
  const final = await picture(page, '#title');
  await page.reload();
  await expect(page.locator('#panel-ready')).toBeVisible();
  await page.clock.runFor(FRAME_MS);
  const seen = new Set([await picture(page, '#title')]);
  for (const time of [300, 300, 250]) {
    await page.clock.runFor(time);
    seen.add(await picture(page, '#title'));
  }
  expect(seen.size).toBe(4);
  expect(seen.has(final)).toBe(false);
  await page.clock.runFor(100);
  expect(await picture(page, '#title')).toBe(final);
});

test('a luz do fundo acompanha a cor da peça em jogo', async ({ page }) => {
  await startGame(page, 'ZS');
  const light = () =>
    page.locator('#backdrop').evaluate((element) => {
      const canvas = element as HTMLCanvasElement;
      const { data } = canvas.getContext('2d')!.getImageData(canvas.width / 2, canvas.height * 0.55, 1, 1);
      return data[0] - data[1];
    });
  await page.clock.runFor(2000);
  const red = await light();
  await page.keyboard.press('Space');
  await page.clock.runFor(2000);
  expect(red).toBeGreaterThan(0);
  expect(await light()).toBeLessThan(0);
});

test('só as maiores jogadas tremem, uma vez, e no limite de partículas', async ({ page }) => {
  await page.addInitScript(() => {
    // Cada partícula gira e volta ao ângulo original. O fundo do tabuleiro começa cada desenho.
    const { rotate, fillRect } = CanvasRenderingContext2D.prototype;
    const counter = { now: 0, max: 0 };
    Object.assign(window, { particles: counter });
    CanvasRenderingContext2D.prototype.fillRect = function (x, y, width, height) {
      if (this.canvas.id === 'effects' && width === this.canvas.width && height === this.canvas.height) {
        counter.now = 0;
      }
      fillRect.call(this, x, y, width, height);
    };
    CanvasRenderingContext2D.prototype.rotate = function (angle) {
      if (this.canvas.id === 'effects') {
        counter.now += 0.5;
        counter.max = Math.max(counter.max, counter.now);
      }
      rotate.call(this, angle);
    };
  });
  const shaking = async () => {
    const seen: boolean[] = [];
    for (let time = 0; time < 800; time += 50) {
      await page.clock.runFor(50);
      seen.push((await shake(page)) !== '');
    }
    return seen;
  };
  await openDemo(page, 'tripla');
  await page.keyboard.press('Space');
  expect(await shaking()).not.toContain(true);

  // Quatro linhas com combo 5 e nível: um único tremor, de 0,32 s.
  await openDemo(page, 'tudo');
  await page.keyboard.press('Space');
  const seen = await shaking();
  expect(seen[0]).toBe(true);
  expect(seen.lastIndexOf(true)).toBeLessThanOrEqual(6);
  expect(seen.indexOf(false)).toBe(seen.lastIndexOf(true) + 1);

  // Três jogadas seguidas de quatro linhas, sem esperar. Mais 10 peças no fundo somam 150.
  await openDemo(page, 'quatro');
  for (const moves of ['_', '^>5_', '^>5_']) {
    await play(page, moves);
    await page.clock.runFor(60);
  }
  const { max } = await page.evaluate(() => (window as unknown as { particles: { max: number } }).particles);
  expect(max).toBe(140);
});

test.describe('contraste durante os efeitos', () => {
  for (const [width, height] of [
    [1280, 600],
    [360, 640],
  ]) {
    for (const name of ['tripla', 't-spin', 'quatro', 't-spin-tripla-dificil', 'tudo']) {
      test(`${name} em ${width} × ${height}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await openDemo(page, name);
        await page.keyboard.press('Space');
        const worst = { text: 99, piece: 99 };
        for (let i = 0; i < 12; i++) {
          const text = lowest(await textContrasts(page));
          const pieces = await pieceContrasts(page);
          const piece = lowest(pieces);
          const moment = `quadro ${i}`;
          expect(text.ratio, `${moment}: ${text.name}`).toBeGreaterThanOrEqual(4.5);
          expect(piece.ratio, `${moment}: ${piece.name}`).toBeGreaterThanOrEqual(3);
          // A peça ativa, no alto, e a fantasma estão na imagem.
          expect(pieces.some((item) => /^bloco \d,0$/.test(item.name)) || i > 9, moment).toBe(true);
          expect(pieces.some((item) => item.name.startsWith('fantasma'))).toBe(true);
          worst.text = Math.min(worst.text, text.ratio);
          worst.piece = Math.min(worst.piece, piece.ratio);
          await page.clock.runFor(i < 8 ? 33 : 150);
        }
        test.info().annotations.push({
          type: `contraste em ${name}, ${width} × ${height}`,
          description: `textos ${worst.text.toFixed(1)}:1, peças ${worst.piece.toFixed(1)}:1`,
        });
      });
    }
  }
});

test('no celular, o tremor não leva a última coluna para baixo do painel ao lado', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await openDemo(page, 't-spin-tripla-dificil');
  await page.keyboard.press('Space');
  let [shaken, covered] = [0, -Infinity];
  for (let i = 0; i < 20; i++) {
    await page.clock.runFor(FRAME_MS);
    if (await shake(page)) shaken++;
    const over = await page.evaluate(() => {
      const edge = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      // O fundo do painel passa 4 px da caixa dele.
      return edge('#game').right - (edge('.side-info').left - 4);
    });
    covered = Math.max(covered, over);
  }
  expect(shaken).toBeGreaterThan(10);
  // Só o contorno escuro do bloco, de 2/27 do lado, pode ficar coberto.
  expect(covered).toBeLessThan((24 * 2) / 27);
});

test.describe('movimento reduzido', () => {
  const [accent, gold, spin] = ['rgb(34, 211, 238)', 'rgb(250, 204, 21)', 'rgb(192, 132, 252)'];
  for (const [name, color, width, hard] of [
    ['simples', accent, 2, false],
    ['mini', spin, 3, false],
    ['t-spin', spin, 4, false],
    ['quatro', gold, 5, false],
    ['t-spin-dupla', spin, 5, false],
    ['t-spin-tripla', spin, 6, false],
    ['quatro-dificil', gold, 5, true],
    ['tudo', gold, 5, false],
  ] as const) {
    test(`${name} muda só a borda do tabuleiro`, async ({ page }) => {
      await reduce(page, true);
      await openDemo(page, name);
      const idle = [await picture(page, '#effects'), await picture(page, '#backdrop')];
      await page.keyboard.press('Space');
      for (const time of [0, 100, 200]) {
        await page.clock.runFor(time);
        const [outline, shadow] = await border(page);
        expect(outline).toBe(`${width}px solid ${color}`);
        expect(shadow).toBe(hard ? `${gold} 0px 0px 0px ${width + 3}px` : '');
        expect(await shake(page)).toBe('');
        expect([await picture(page, '#effects'), await picture(page, '#backdrop')]).toEqual(idle);
      }
      await page.clock.runFor(1200);
      expect(await border(page)).toEqual(['', '']);
    });
  }

  test('ligar com o jogo aberto remove os efeitos na hora, e desligar os traz de volta', async ({ page }) => {
    await openDemo(page, 'quatro');
    const idle = await picture(page, '#effects');
    await page.keyboard.press('Space');
    await page.clock.runFor(100);
    expect(await picture(page, '#effects')).not.toBe(idle);
    await reduce(page, true);
    await expect.poll(() => picture(page, '#effects')).toBe(idle);
    await page.clock.runFor(FRAME_MS);
    expect(await shake(page)).toBe('');
    expect((await border(page))[0]).not.toBe('');
    const backdrop = await picture(page, '#backdrop');
    await page.clock.runFor(1000);
    expect(await picture(page, '#backdrop')).toBe(backdrop);

    await reduce(page, false);
    // O navegador avisa a página um pouco depois. O fundo volta a se mover.
    await expect
      .poll(async () => {
        await page.clock.runFor(FRAME_MS);
        return picture(page, '#backdrop');
      })
      .not.toBe(backdrop);
    await play(page, '^>5_');
    await page.clock.runFor(100);
    expect(await picture(page, '#effects')).not.toBe(idle);
  });

  test('título, pontos e aviso de recorde já aparecem no estado final', async ({ page }) => {
    await reduce(page, true);
    await openGame(page);
    const title = await picture(page, '#title');
    await page.reload();
    await expect(page.locator('#panel-ready')).toBeVisible();
    expect(await picture(page, '#title')).toBe(title);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Space');
    expect(await readScore(page)).toBe(38);
    await loseGame(page);
    const notice = page.locator('#record-notice');
    await expect(notice).toBeVisible();
    expect(await notice.evaluate(({ style }) => [style.transform, style.opacity])).toEqual(['', '1']);
    expect(await page.locator('#record-star').evaluate(({ style }) => style.transform)).toBe('');
  });
});

test('em tons de cinza, a marca de um bloco distingue as sete peças', async ({ page }) => {
  await reduce(page, true);
  await page.setViewportSize({ width: 360, height: 640 });
  await startGame(page, PIECES);
  expect(await blockSize(page)).toBe(24);
  await expectFits(page);

  /** Um bloco em cinza: 1 onde é mais escuro que o centro, a cor da peça, e 0 no restante. */
  const mark = (canvas: string, left: number, top: number, size: number) =>
    page.locator(canvas).evaluate(
      (element, [x, y, side]) => {
        const { data } = (element as HTMLCanvasElement).getContext('2d')!.getImageData(x, y, side, side);
        const grey = Array.from({ length: side * side }, (_, i) =>
          0.299 * data[4 * i] + 0.587 * data[4 * i + 1] + 0.114 * data[4 * i + 2]);
        const center = grey[Math.floor(side / 2) * side + Math.floor(side / 2)];
        return grey.map((value) => Number(value < center * 0.7));
      },
      [left, top, size],
    );
  const expectDistinct = (marks: Map<string, number[]>) => {
    expect(marks.size).toBe(7);
    for (const [a, one] of marks) {
      for (const [b, two] of marks) {
        if (a < b) {
          const different = one.filter((value, i) => value !== two[i]).length / one.length;
          expect(different, `${a} e ${b}`).toBeGreaterThan(0.08);
        }
      }
    }
  };

  const board = new Map<string, number[]>();
  const small = new Map<string, number[]>();
  for (const piece of PIECES) {
    const [column] = (await blocks(page))[0].split(',').map(Number);
    board.set(piece, await mark('#game', column * 24, 0, 24));
    const [next] = await miniatures(page, '#queue');
    const corner = await page.locator('#queue').evaluate((element) => {
      // Último bloco da peça do topo: o canto inferior direito dela.
      const canvas = element as HTMLCanvasElement;
      const context = canvas.getContext('2d')!;
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height / 5);
      let [x, y] = [0, 0];
      const background = [data[0], data[1], data[2]].join();
      for (let i = 0; i < data.length; i += 4) {
        if ([data[i], data[i + 1], data[i + 2]].join() !== background) {
          y = Math.floor(i / 4 / canvas.width);
        }
      }
      for (let column = 0; column < canvas.width; column++) {
        const i = 4 * ((y - 5) * canvas.width + column);
        if ([data[i], data[i + 1], data[i + 2]].join() !== background) x = column;
      }
      return [x, y];
    });
    // O contorno de 1 px do bloco tem a cor do fundo.
    const { size } = next;
    small.set(next.piece, await mark('#queue', corner[0] + 2 - size, corner[1] + 2 - size, size));
    await page.keyboard.press('Space');
  }
  expectDistinct(board);
  expectDistinct(small);
});
