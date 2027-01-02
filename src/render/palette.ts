import type { ColorName } from '../effects/engine';

/** Variáveis de `:root` em `src/style.css`, o único lugar onde as cores são definidas. */
const VARIABLES = {
  I: '--piece-i',
  O: '--piece-o',
  T: '--piece-t',
  S: '--piece-s',
  Z: '--piece-z',
  J: '--piece-j',
  L: '--piece-l',
  page: '--page',
  board: '--board',
  grid: '--grid',
  highlight: '--highlight',
  landed: '--landed',
  text: '--text',
  line: '--line',
  accent: '--accent',
  accentLight: '--accent-light',
  gold: '--gold',
  spin: '--spin',
  combo: '--combo',
  flash: '--flash',
  spinFlash: '--spin-flash',
} as const satisfies Record<ColorName, string> & Record<string, string>;

export type Palette = Record<keyof typeof VARIABLES, string>;

export function readPalette(element: Element): Palette {
  const style = getComputedStyle(element);
  return Object.fromEntries(
    Object.entries(VARIABLES).map(([name, variable]) => [
      name,
      style.getPropertyValue(variable).trim(),
    ]),
  ) as Palette;
}
