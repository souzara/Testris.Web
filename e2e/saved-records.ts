import type { Page } from '@playwright/test';

/** Mudar a chave apagaria os recordes de quem já joga. */
const RECORDS_KEY = 'testris.web:records:v1';

/** Dez partidas, com pontuações largas o bastante para conferir o espaço das telas. */
export const TEN_RECORDS = Array.from({ length: 10 }, (_, index) => ({
  score: 1_234_567 - index * 100_000,
  level: 15 - index,
  lines: 150 - index * 10,
  date: `2025-12-${10 + index}T12:00:00.000Z`,
}));

/** Grava na página aberta e recarrega. Aceita também um texto qualquer, como o de dados inválidos. */
export async function saveRecords(page: Page, records: unknown): Promise<void> {
  const text = typeof records === 'string' ? records : JSON.stringify(records);
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [RECORDS_KEY, text]);
  await page.reload();
}

export function savedRecords(page: Page): Promise<unknown[]> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]'), RECORDS_KEY);
}

export const recordRows = (page: Page) => page.locator('#records tr');

/** Lugar e pontos de cada linha da lista mostrada. */
export async function shownScores(page: Page): Promise<string[]> {
  return recordRows(page).evaluateAll((rows) =>
    rows.map((row) => [...row.children].slice(0, 2).map((cell) => cell.textContent).join(' ')),
  );
}
