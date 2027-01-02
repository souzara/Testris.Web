import { expect, test } from 'vitest';
import type { GameRecord } from './records';
import { RECORDS_KEY, RecordStore } from './store';

const record = (score: number): GameRecord => ({
  score,
  level: 2,
  lines: 12,
  date: '2026-01-01T12:00:00.000Z',
});

function memoryStorage(saved = new Map<string, string>()) {
  return {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
  };
}
const fail = (): never => {
  throw new Error('bloqueado');
};

test('salva na chave do jogo, e outra visita lê a mesma lista', () => {
  const storage = memoryStorage();
  const store = new RecordStore(() => storage);
  expect(store.add(record(10))).toBe(1);
  expect(store.add(record(5))).toBe(2);
  expect(store.add(record(0))).toBeNull();
  expect(JSON.parse(storage.getItem(RECORDS_KEY)!)).toEqual([record(10), record(5)]);
  expect(new RecordStore(() => storage).list()).toEqual([record(10), record(5)]);
});

test('mantém o que outra aba salvou', () => {
  const storage = memoryStorage();
  const [one, other] = [new RecordStore(() => storage), new RecordStore(() => storage)];
  one.list();
  other.add(record(50));
  expect(one.add(record(20))).toBe(2);
  expect(other.list()).toEqual([record(50), record(20)]);
});

test.each([
  ['o acesso', fail],
  ['a leitura', () => ({ ...memoryStorage(), getItem: fail })],
  ['a gravação', () => ({ ...memoryStorage(), setItem: fail })],
])('quando %s falha, os recordes valem enquanto a página está aberta', (_, getStorage) => {
  const store = new RecordStore(getStorage);
  expect(store.list()).toEqual([]);
  expect(store.add(record(10))).toBe(1);
  expect(store.add(record(20))).toBe(1);
  expect(store.add(record(0))).toBeNull();
  expect(store.list()).toEqual([record(20), record(10)]);
});

test('uma falha ao gravar não esconde os salvos, e a próxima gravação leva todos', () => {
  const storage = memoryStorage();
  new RecordStore(() => storage).add(record(30));
  let blocked = true;
  const store = new RecordStore(() => (blocked ? { ...storage, setItem: fail } : storage));
  expect(store.add(record(20))).toBe(2);
  expect(store.list()).toEqual([record(30), record(20)]);

  blocked = false;
  expect(store.add(record(10))).toBe(3);
  expect(store.list()).toEqual([record(30), record(20), record(10)]);
  expect(new RecordStore(() => storage).list()).toEqual(store.list());
});
