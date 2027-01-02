import { describe, expect, test } from 'vitest';
import { DEFAULT_SOUND, parseSound, SOUND_KEY, SoundStore } from './preferences';

function memoryStorage() {
  const saved = new Map<string, string>();
  return {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
  };
}
const fail = (): never => {
  throw new Error('bloqueado');
};

test('na primeira visita, o som está ligado e a música fica mais baixa que os efeitos', () => {
  const { muted, effects, music } = new SoundStore(memoryStorage).preferences;
  expect(muted).toBe(false);
  expect(music).toBeLessThan(effects);
  expect(music).toBeGreaterThan(0);
});

test('outra visita lê as escolhas, e mudar uma não altera as outras', () => {
  const storage = memoryStorage();
  const store = new SoundStore(() => storage);
  store.update({ muted: true });
  store.update({ music: 0 });
  expect(new SoundStore(() => storage).preferences).toEqual({ muted: true, effects: 80, music: 0 });
  expect(storage.getItem(SOUND_KEY)).not.toBeNull();
});

describe('dados inválidos', () => {
  test.each([null, '', '{', 'null', '[]', '3', '"x"'])('%j volta aos padrões', (text) => {
    expect(parseSound(text)).toEqual(DEFAULT_SOUND);
  });

  test('cada campo inválido volta ao seu padrão, sem descartar os outros', () => {
    expect(parseSound('{"muted":true,"effects":15}')).toEqual({ muted: true, effects: 15, music: 40 });
    expect(parseSound('{"muted":"sim","effects":101,"music":5}')).toEqual({ muted: false, effects: 80, music: 5 });
    expect(parseSound('{"muted":1,"effects":"50","music":-1}')).toEqual(DEFAULT_SOUND);
    expect(parseSound('{"effects":null,"music":12.5}')).toEqual(DEFAULT_SOUND);
  });
});

test.each([
  ['o acesso falha', fail],
  ['a leitura e a gravação falham', () => ({ getItem: fail, setItem: fail })],
])('se %s, as escolhas valem na memória', (_, getStorage) => {
  const store = new SoundStore(getStorage);
  expect(store.preferences).toEqual(DEFAULT_SOUND);
  store.update({ effects: 10 });
  expect(store.preferences).toEqual({ ...DEFAULT_SOUND, effects: 10 });
});
