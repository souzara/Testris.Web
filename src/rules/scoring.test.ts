import { expect, test } from 'vitest';
import { comboNumber, scorePlay, type Streaks } from './scoring';
import type { TSpin } from './t-spin';

const NONE: Streaks = { clearStreak: 0, difficultStreak: false };

/** Pontua as jogadas em ordem, cada uma com as sequências deixadas pela anterior. */
function playAll(level: number, ...plays: [TSpin, number][]) {
  let streaks = NONE;
  return plays.map(([spin, lines]) => {
    const result = scorePlay(spin, lines, level, streaks);
    streaks = result;
    return result;
  });
}

const points = (level: number, ...plays: [TSpin, number][]) =>
  playAll(level, ...plays).map((play) => play.points);

test.each<[TSpin, number, number]>([
  ['none', 0, 0],
  ['none', 1, 100],
  ['none', 2, 300],
  ['none', 3, 500],
  ['none', 4, 800],
  ['mini', 0, 100],
  ['mini', 1, 200],
  ['mini', 2, 400],
  ['full', 0, 400],
  ['full', 1, 800],
  ['full', 2, 1200],
  ['full', 3, 1600],
])('T-Spin %s com %i linha(s) vale %i × nível', (spin, lines, expected) => {
  expect(points(1, [spin, lines])).toEqual([expected]);
  expect(points(3, [spin, lines])).toEqual([expected * 3]);
});

test('o combo começa na segunda limpeza seguida e cresce a cada uma', () => {
  const plays = playAll(2, ['none', 1], ['none', 1], ['none', 1], ['none', 1]);
  expect(plays.map((play) => play.points)).toEqual([200, 300, 400, 500]);
  expect(plays.map((play) => comboNumber(play.clearStreak))).toEqual([0, 1, 2, 3]);
});

test.each<TSpin>(['none', 'mini', 'full'])('fixar sem limpar zera o combo (T-Spin %s)', (spin) => {
  const plays = playAll(1, ['none', 1], ['none', 1], [spin, 0], ['none', 1], ['none', 1]);
  expect(plays.map((play) => comboNumber(play.clearStreak))).toEqual([0, 1, 0, 0, 1]);
  expect(plays[3].points).toBe(100);
});

test('no nível 1, duas de quatro linhas seguidas valem 800 e 1250', () => {
  expect(points(1, ['none', 4], ['none', 4])).toEqual([800, 1250]);
});

test('o multiplicador não se aplica ao combo', () => {
  expect(points(2, ['none', 4], ['none', 4], ['none', 4])).toEqual([1600, 2500, 2600]);
});

test.each<[TSpin, number, TSpin, number, number]>([
  ['full', 2, 'none', 4, 1250],
  ['mini', 1, 'none', 4, 1250],
  ['none', 4, 'full', 1, 1250],
  ['none', 4, 'mini', 1, 350],
  ['mini', 2, 'full', 3, 2450],
])('%s com %i e depois %s com %i linha(s) recebe o bônus', (a, aLines, b, bLines, expected) => {
  const [first, second] = playAll(1, [a, aLines], [b, bLines]);
  expect(first.difficultBonus).toBe(false);
  expect(second).toMatchObject({ difficultBonus: true, points: expected });
});

test.each([1, 2, 3])('limpar %i linha(s) sem T-Spin quebra a sequência', (lines) => {
  const plays = playAll(1, ['none', 4], ['none', lines], ['none', 4], ['none', 4]);
  expect(plays.map((play) => play.difficultBonus)).toEqual([false, false, false, true]);
});

test.each<[TSpin, number]>([
  ['none', 0],
  ['mini', 100],
  ['full', 400],
])('fixar sem limpar (T-Spin %s) mantém a sequência, sem bônus', (spin, expected) => {
  const [, between, last] = playAll(1, ['none', 4], [spin, 0], ['none', 4]);
  expect(between).toMatchObject({ points: expected, difficultBonus: false });
  expect(last).toMatchObject({ points: 1200, difficultBonus: true });
});

test('um T-Spin sem linha não inicia a sequência', () => {
  const [, last] = playAll(1, ['full', 0], ['none', 4]);
  expect(last).toMatchObject({ points: 800, difficultBonus: false });
});
