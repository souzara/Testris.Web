import { expect, test } from 'vitest';
import { LateralRepeat } from './repeat';

test('repete após 170 ms e depois a cada 30 ms', () => {
  const repeat = new LateralRepeat();
  repeat.press('left');
  expect(repeat.elapse(169)).toBeUndefined();
  expect(repeat.elapse(1)).toBe('left');
  expect(repeat.elapse(29)).toBeUndefined();
  expect(repeat.elapse(1)).toBe('left');
  expect(repeat.timeToNextMs).toBe(30);
});

test('sem tecla presa, não há próximo movimento', () => {
  const repeat = new LateralRepeat();
  expect(repeat.timeToNextMs).toBe(Infinity);
  repeat.press('left');
  repeat.release('left');
  expect(repeat.timeToNextMs).toBe(Infinity);
  repeat.press('right');
  repeat.clear();
  expect(repeat.elapse(1000)).toBeUndefined();
});

test('com as duas presas, vale a última, e soltá-la volta à outra com nova espera', () => {
  const repeat = new LateralRepeat();
  repeat.press('left');
  repeat.elapse(100);
  repeat.press('right');
  expect(repeat.elapse(169)).toBeUndefined();
  expect(repeat.elapse(1)).toBe('right');
  repeat.release('right');
  expect(repeat.elapse(169)).toBeUndefined();
  expect(repeat.elapse(1)).toBe('left');
});

test('soltar a direção que não está valendo não muda a repetição', () => {
  const repeat = new LateralRepeat();
  repeat.press('left');
  repeat.press('right');
  repeat.elapse(100);
  repeat.release('left');
  expect(repeat.timeToNextMs).toBe(70);
  expect(repeat.elapse(70)).toBe('right');
});
