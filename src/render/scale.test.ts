import { expect, test } from 'vitest';
import { blockPixels, miniatureBlockPixels, outlinePixels } from './scale';

test.each([
  ['celular em 1×', 240, 516, 1, 24],
  ['celular em 2×', 240, 516, 2, 48],
  ['celular em 3×', 240, 516, 3, 72],
  ['com as barras do navegador em 3×', 240, 436, 3, 65],
  ['densidade fracionada', 282, 564, 1.25, 35],
  ['computador, no tamanho máximo', 600, 1044, 1, 40],
  ['computador em 2×, no tamanho máximo', 600, 1044, 2, 80],
  ['sem espaço', 0, 0, 2, 1],
])('%s: bloco com número inteiro de pixels físicos', (_, width, height, density, expected) => {
  expect(blockPixels(width, height, density)).toBe(expected);
});

test('o contorno acompanha o bloco e nunca some', () => {
  expect([1, 18, 27, 40, 54, 81].map(outlinePixels)).toEqual([1, 1, 2, 3, 4, 6]);
});

test('as miniaturas mantêm 18 px no espaço de 100 × 52', () => {
  expect(miniatureBlockPixels(100, 52)).toBe(18);
  expect(miniatureBlockPixels(90, 42)).toBe(15);
});
