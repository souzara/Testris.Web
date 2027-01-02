import { expect, test, type Page } from '@playwright/test';
import {
  DROPS_TO_LOSE,
  expectPlaying,
  expectStats,
  gameOver,
  loseGame,
  openGame,
  pressTimes,
  readScore,
  ready,
  startGame,
} from './game-page';
import { recordRows, savedRecords, saveRecords, shownScores, TEN_RECORDS } from './saved-records';

const notice = (page: Page) => page.locator('#record-notice');
const showRecords = (page: Page) =>
  gameOver(page).getByRole('button', { name: 'Ver recordes' }).click();

/** Pontos da partida que derruba tudo no centro, sempre os mesmos com os grupos padrão. */
async function loseAndRead(page: Page): Promise<number> {
  await loseGame(page);
  return readScore(page);
}

test('sem recordes há uma mensagem, e a partida salva continua na lista ao recarregar', async ({
  page,
}) => {
  await openGame(page);
  await expect(ready(page)).toContainText('Nenhum recorde ainda.');
  await page.keyboard.press('Enter');
  const score = await loseAndRead(page);
  await expect(notice(page)).toContainText('★ Primeiro lugar!');
  expect(await savedRecords(page)).toEqual([
    { score, level: 1, lines: 0, date: expect.stringMatching(/^2026-01-01T12:01:/) },
  ]);

  await showRecords(page);
  const row = [`1º ★`, String(score), '1', '0', '01/01/2026'];
  await expect(recordRows(page).locator('td')).toHaveText(row);
  await page.reload();
  await expect(recordRows(page).locator('td')).toHaveText(row);
  await expect(page.locator('#records-empty')).toBeHidden();
});

test('a partida é salva uma única vez, mesmo com outra iniciada no mesmo instante', async ({
  page,
}) => {
  await startGame(page);
  await pressTimes(page, 'Space', DROPS_TO_LOSE - 1);
  await page.evaluate(() => {
    for (const key of [' ', 'Enter']) {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    }
  });
  await expectPlaying(page);
  await expectStats(page, 0, 1, 0);
  await page.clock.runFor(1000);
  expect(await savedRecords(page)).toHaveLength(1);
});

test('avisa o lugar na lista e não avisa quando a partida não entra', async ({ page }) => {
  await startGame(page);
  const score = await loseAndRead(page);

  // Abaixo de todas, com espaço na lista.
  await saveRecords(page, TEN_RECORDS.slice(0, 4));
  await page.keyboard.press('Enter');
  await loseGame(page);
  await expect(notice(page)).toContainText('Novo recorde!');
  await expect(notice(page)).toContainText('5º lugar');

  // Lista cheia e empate com a décima.
  const full = [...TEN_RECORDS.slice(0, 9), { ...TEN_RECORDS[9], score }];
  await saveRecords(page, full);
  await page.keyboard.press('Enter');
  await loseGame(page);
  await expect(notice(page)).toBeHidden();
  expect(await savedRecords(page)).toEqual(full);

  // Um ponto a mais que a décima basta: ela sai da lista.
  await saveRecords(page, [...full.slice(0, 9), { ...full[9], score: score - 1 }]);
  await page.keyboard.press('Enter');
  await loseGame(page);
  await expect(notice(page)).toContainText('10º lugar');
  await showRecords(page);
  await expect(recordRows(page)).toHaveCount(10);
  expect((await shownScores(page)).at(-1)).toBe(`10º ${score}`);
});

test('em empate, a partida mais antiga fica na frente', async ({ page }) => {
  await startGame(page);
  const score = await loseAndRead(page);
  await expect(notice(page)).toBeVisible();
  await page.clock.runFor(60_000);
  await page.keyboard.press('Enter');
  await loseGame(page);
  await expect(notice(page)).toContainText('2º lugar');
  const dates = (await savedRecords(page)).map((record) => (record as { date: string }).date);
  expect(dates).toEqual([...dates].sort());
  expect(new Set(dates).size).toBe(2);
  await showRecords(page);
  expect(await shownScores(page)).toEqual([`1º ★ ${score}`, `2º ${score}`]);
});

test('partidas com zero ponto ou reiniciadas na pausa não entram', async ({ page }) => {
  await startGame(page);
  await pressTimes(page, 'Space', 3);
  await page.keyboard.press('p');
  await page.keyboard.press('r');
  await expectPlaying(page);
  expect(await savedRecords(page)).toEqual([]);

  // Sem nenhuma tecla, as peças só caem e não pontuam.
  for (let i = 0; i < 30 && !(await gameOver(page).isVisible()); i++) {
    await page.clock.runFor(10_000);
  }
  await expect(gameOver(page)).toBeVisible();
  await expectStats(page, 0, 1, 0, '#panel-game-over');
  await expect(notice(page)).toBeHidden();
  expect(await savedRecords(page)).toEqual([]);
});

for (const [name, block] of [
  [
    'bloqueado',
    () =>
      Object.defineProperty(window, 'localStorage', {
        get: () => {
          throw new DOMException('bloqueado', 'SecurityError');
        },
      }),
  ],
  [
    'cheio',
    () => {
      Storage.prototype.setItem = () => {
        throw new DOMException('cheio', 'QuotaExceededError');
      };
    },
  ],
] as const) {
  test(`com o armazenamento ${name}, o jogo funciona e os recordes valem até fechar`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.addInitScript(block);
    await startGame(page);
    await loseGame(page);
    await expect(notice(page)).toContainText('Primeiro lugar!');
    await gameOver(page).getByRole('button', { name: 'Jogar de novo' }).click();
    await page.keyboard.press('Space');
    await page.keyboard.press('p');
    await page.keyboard.press('r');
    await expectPlaying(page);
    await loseGame(page);
    await expect(notice(page)).toContainText('2º lugar');
    await showRecords(page);
    await expect(recordRows(page)).toHaveCount(2);

    await page.reload();
    await expect(ready(page)).toContainText('Nenhum recorde ainda.');
    expect(errors).toEqual([]);
  });
}

test('dados inválidos são ignorados, e os registros válidos continuam', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openGame(page);
  for (const text of ['{quebrado', '"texto"', 'null', '{"score":10}']) {
    await saveRecords(page, text);
    await expect(ready(page)).toContainText('Nenhum recorde ainda.');
  }

  const valid = { score: 500, level: 2, lines: 10, date: '2025-12-01T12:00:00.000Z' };
  const invalid = [
    { score: 0 },
    { score: -1 },
    { score: 1.5 },
    { score: '900' },
    { level: 0 },
    { level: 1.5 },
    { lines: -1 },
    { lines: null },
    { date: 'ontem' },
    { date: undefined },
  ].map((change) => ({ ...valid, ...change }));
  const second = { ...valid, score: 900, lines: 0 };
  await saveRecords(page, [null, 7, ...invalid, valid, second]);
  expect(await shownScores(page)).toEqual(['1º ★ 900', '2º 500']);

  await page.keyboard.press('Enter');
  const score = await loseAndRead(page);
  await expect(notice(page)).toContainText('3º lugar');
  expect(await savedRecords(page)).toEqual([second, valid, expect.objectContaining({ score })]);
  expect(errors).toEqual([]);
});

test('salvar não perde o recorde gravado por outra aba', async ({ page, context }) => {
  await startGame(page);
  await page.keyboard.press('Space');
  const other = await context.newPage();
  await startGame(other);
  await loseGame(other);
  expect(await savedRecords(page)).toHaveLength(1);

  await loseGame(page);
  expect(await savedRecords(page)).toHaveLength(2);
  await showRecords(page);
  await expect(recordRows(page)).toHaveCount(2);
});
