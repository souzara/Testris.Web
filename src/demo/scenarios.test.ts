import { expect, test } from 'vitest';
import { effectsFor } from '../effects/plays';
import { hardDrop, resumeGame, type GameState } from '../rules/game';
import { demoGame, SCENARIOS } from './scenarios';

const drop = (game: GameState) => hardDrop(resumeGame(game), () => 0);

/** Intensidade, T-Spin, linhas, sequência difícil, combo e subida de nível ao derrubar a peça. */
function playOf(name: string) {
  const { events, status } = drop(demoGame(name)!);
  expect(status, name).toBe('playing');
  const effects = effectsFor(events);
  const play = effects.find((effect) => effect.kind === 'play');
  const combo = effects.find((effect) => effect.kind === 'combo');
  const levelUp = effects.some((effect) => effect.kind === 'levelUp');
  return [play?.intensity, play?.spin, play?.rows.length, play?.hard, combo?.combo ?? 0, levelUp];
}

test.each([
  ['simples', 0, false, 1],
  ['dupla', 0, false, 2],
  ['tripla', 0, false, 3],
  ['mini', 1, true, 0],
  ['mini-simples', 1, true, 1],
  ['t-spin', 2, true, 0],
  ['quatro', 3, false, 4],
  ['t-spin-simples', 3, true, 1],
  ['t-spin-dupla', 3, true, 2],
  ['t-spin-tripla', 4, true, 3],
])('%s abre a jogada esperada', (name, intensity, spin, lines) => {
  expect(playOf(name)).toEqual([intensity, spin, lines, false, 0, false]);
});

test('sequência difícil, combos, nível e tudo junto', () => {
  expect(playOf('quatro-dificil')).toEqual([3, false, 4, true, 0, false]);
  expect(playOf('t-spin-tripla-dificil')).toEqual([4, true, 3, true, 0, false]);
  for (const combo of [1, 2, 3, 4, 5]) {
    expect(playOf(`combo-${combo}`)).toEqual([0, false, 1, false, combo, false]);
  }
  expect(playOf('nivel')).toEqual([0, false, 1, false, 0, true]);
  expect(playOf('tudo')).toEqual([3, false, 4, false, 5, true]);
});

test('toda situação abre pausada, e os níveis são os pedidos', () => {
  expect(new Set(SCENARIOS.map(({ name }) => name)).size).toBe(SCENARIOS.length);
  for (const { name } of SCENARIOS) {
    expect(demoGame(name)?.status, name).toBe('paused');
  }
  expect([1, 10, 15].map((level) => drop(demoGame(`nivel-${level}`)!).level)).toEqual([1, 10, 15]);
  expect(demoGame('inexistente')).toBeUndefined();
});
