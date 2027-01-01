import { expect, test } from 'vitest';
import type { TSpin } from '../rules/t-spin';
import { playName } from './play-name';

test.each<[TSpin, number, string]>([
  ['none', 1, 'Simples'],
  ['none', 2, 'Dupla'],
  ['none', 3, 'Tripla'],
  ['none', 4, 'Quatro linhas'],
  ['full', 0, 'T-Spin'],
  ['full', 1, 'T-Spin simples'],
  ['full', 2, 'T-Spin dupla'],
  ['full', 3, 'T-Spin tripla'],
  ['mini', 0, 'T-Spin mini'],
  ['mini', 1, 'T-Spin mini simples'],
  ['mini', 2, 'T-Spin mini dupla'],
])('T-Spin %s com %i linha(s) se chama "%s"', (spin, lines, name) => {
  expect(playName({ spin, lines })).toBe(name);
});
