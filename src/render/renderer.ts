import type { GameState } from '../rules/game';

// Cor provisória, em contraste com o fundo da página.
const BACKGROUND_COLOR = '#cbd5e1';

export function render(context: CanvasRenderingContext2D, _state: GameState): void {
  const { width, height } = context.canvas;
  context.fillStyle = BACKGROUND_COLOR;
  context.fillRect(0, 0, width, height);
}
