import { expect, test } from 'vitest';
import { FlashLimiter, makeRoom, MAX_EFFECT_PARTICLES } from './limits';

test('com espaço, as partículas novas entram sem tirar nenhuma', () => {
  expect(makeRoom(0, 110)).toEqual({ added: 110, removed: 0 });
  expect(makeRoom(30, 110)).toEqual({ added: 110, removed: 0 });
});

test('sem espaço, saem só as necessárias, e nunca entram mais que o limite', () => {
  expect(makeRoom(110, 110)).toEqual({ added: 110, removed: 80 });
  expect(makeRoom(140, 500)).toEqual({ added: MAX_EFFECT_PARTICLES, removed: 140 });
});

test('no máximo três clarões em qualquer intervalo de um segundo', () => {
  const limiter = new FlashLimiter();
  const allowed: number[] = [];
  for (let time = 0; time <= 5000; time += 70) {
    if (limiter.allow(time)) {
      allowed.push(time);
    }
  }
  expect(allowed.length).toBeGreaterThan(12);
  for (const start of allowed) {
    expect(allowed.filter((time) => time >= start && time <= start + 1000).length).toBeLessThanOrEqual(3);
  }
});

test('um clarão recusado não ocupa o lugar do seguinte', () => {
  const limiter = new FlashLimiter();
  expect([0, 300, 600, 900, 1001].map((time) => limiter.allow(time))).toEqual([true, true, true, false, true]);
});
