export type KeyAction =
  | 'left'
  | 'right'
  | 'softDrop'
  | 'hardDrop'
  | 'rotateRight'
  | 'rotateLeft'
  | 'hold'
  | 'togglePause'
  | 'restart'
  | 'start';

export interface KeyInput {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
}

const ACTIONS = new Map<string, KeyAction>([
  ['arrowleft', 'left'],
  ['arrowright', 'right'],
  ['arrowdown', 'softDrop'],
  [' ', 'hardDrop'],
  ['arrowup', 'rotateRight'],
  ['x', 'rotateRight'],
  ['z', 'rotateLeft'],
  ['c', 'hold'],
  ['p', 'togglePause'],
  ['escape', 'togglePause'],
  ['r', 'restart'],
  ['enter', 'start'],
]);

/** Ação de uma tecla pressionada. Com Ctrl, Alt ou Cmd, a tecla é do navegador. */
export function pressedAction(input: KeyInput): KeyAction | undefined {
  return input.ctrlKey || input.altKey || input.metaKey ? undefined : releasedAction(input.key);
}

/** Ação de uma tecla solta, que vale mesmo com Ctrl, Alt ou Cmd pressionado. */
export function releasedAction(key: string): KeyAction | undefined {
  return ACTIONS.get(key.toLowerCase());
}
