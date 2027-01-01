import { expect, test } from 'vitest';
import { createGame } from './game';

test('um jogo novo começa pronto', () => {
  expect(createGame()).toEqual({ status: 'ready' });
});
