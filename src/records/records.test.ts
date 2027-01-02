import { expect, test } from 'vitest';
import { insertRecord, parseRecords, rankRecords, type GameRecord } from './records';

const record = (score: number, day = 1, overrides: Partial<GameRecord> = {}): GameRecord => ({
  score,
  level: 1,
  lines: 0,
  date: new Date(Date.UTC(2026, 0, day)).toISOString(),
  ...overrides,
});
const scores = (records: GameRecord[]) => records.map(({ score }) => score);
/** Dez recordes, de 1000 a 100 pontos. */
const full = Array.from({ length: 10 }, (_, i) => record(1000 - i * 100));

test('a lista vai da maior para a menor pontuação, com até dez partidas', () => {
  expect(scores(rankRecords([record(5), record(50), record(20)]))).toEqual([50, 20, 5]);
  const { records, place } = insertRecord(full, record(950, 2));
  expect(place).toBe(2);
  expect(scores(records)).toEqual([1000, 950, 900, 800, 700, 600, 500, 400, 300, 200]);
});

test('informa o primeiro lugar e a posição em uma lista incompleta', () => {
  expect(insertRecord([], record(1)).place).toBe(1);
  expect(insertRecord(full, record(2000, 2)).place).toBe(1);
  expect(insertRecord([record(10), record(5)], record(7, 2)).place).toBe(2);
});

test('em empate, a partida mais antiga fica na frente', () => {
  const [older, newer] = [record(10, 1), record(10, 2)];
  expect(rankRecords([newer, older])).toEqual([older, newer]);
  expect(insertRecord([record(10, 1)], record(10, 2)).place).toBe(2);
  // Mesmos pontos e mesma data: o novo fica atrás.
  expect(insertRecord([record(10, 1)], record(10, 1)).place).toBe(2);
});

test('com a lista cheia, só entra quem passa da décima', () => {
  expect(insertRecord(full, record(100, 2))).toEqual({ records: full, place: null });
  expect(insertRecord(full, record(99, 2)).place).toBeNull();
  expect(insertRecord(full, record(101, 2)).place).toBe(10);
});

test('zero ponto não entra, nem com a lista vazia', () => {
  expect(insertRecord([], record(0))).toEqual({ records: [], place: null });
});

test.each([null, '', '{', 'null', '{}', '"texto"', '12'])('o texto salvo %j dá uma lista vazia', (text) => {
  expect(parseRecords(text)).toEqual([]);
});

test('os registros inválidos são ignorados, e os válidos continuam, em ordem', () => {
  const invalid = [
    null,
    7,
    [],
    {},
    record(0),
    record(-5),
    record(1.5),
    { ...record(10), score: '10' },
    record(10, 1, { level: 0 }),
    record(10, 1, { level: 1.5 }),
    record(10, 1, { lines: -1 }),
    record(10, 1, { date: 'ontem' }),
    { ...record(10), date: 5 },
    { score: 10, level: 1, lines: 0 },
  ];
  const text = JSON.stringify([record(20), ...invalid, { ...record(30), extra: '<b>' }]);
  expect(parseRecords(text)).toEqual([record(30), record(20)]);
});

test('uma lista salva com mais de dez partidas é cortada', () => {
  expect(parseRecords(JSON.stringify([...full, record(5000)]))).toEqual([
    record(5000),
    ...full.slice(0, 9),
  ]);
});
