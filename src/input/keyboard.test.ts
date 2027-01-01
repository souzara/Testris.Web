import { expect, test } from 'vitest';
import { pressedAction, releasedAction } from './keyboard';

const input = (key: string, modifiers = {}) => ({
  key,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  ...modifiers,
});

test.each([
  ['ArrowLeft', 'left'],
  ['ArrowRight', 'right'],
  ['ArrowDown', 'softDrop'],
  [' ', 'hardDrop'],
  ['ArrowUp', 'rotateRight'],
  ['x', 'rotateRight'],
  ['X', 'rotateRight'],
  ['z', 'rotateLeft'],
  ['Z', 'rotateLeft'],
  ['c', 'hold'],
  ['C', 'hold'],
  ['p', 'togglePause'],
  ['P', 'togglePause'],
  ['Escape', 'togglePause'],
  ['r', 'restart'],
  ['R', 'restart'],
  ['Enter', 'start'],
])('a tecla %j executa %s', (key, action) => {
  expect(pressedAction(input(key))).toBe(action);
  expect(releasedAction(key)).toBe(action);
});

test('outras teclas não executam nada', () => {
  expect(pressedAction(input('a'))).toBeUndefined();
  expect(pressedAction(input('Tab'))).toBeUndefined();
});

test.each(['ctrlKey', 'altKey', 'metaKey'])('com %s, a tecla é do navegador', (modifier) => {
  expect(pressedAction(input('r', { [modifier]: true }))).toBeUndefined();
  expect(pressedAction(input('ArrowLeft', { [modifier]: true }))).toBeUndefined();
  expect(pressedAction(input('c', { [modifier]: true }))).toBeUndefined();
});
