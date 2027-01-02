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

test.each([
  [1, 18],
  [1.25, 23],
  [1.5, 27],
  [2, 36],
  [2.625, 47],
  [3, 54],
])('em %s×, as miniaturas têm blocos de 18 px de CSS, que cabem na fila do celular', (density, expected) => {
  const block = miniatureBlockPixels(density);
  expect(block).toBe(expected);
  // A I tem quatro colunas e as demais, duas linhas, em espaços de 90 × 42 px.
  expect(4 * block).toBeLessThanOrEqual(90 * density);
  expect(2 * block).toBeLessThanOrEqual(42 * density);
});
