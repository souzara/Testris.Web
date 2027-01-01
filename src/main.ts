import { render } from './render/renderer';
import { createGame } from './rules/game';

const context = document.querySelector<HTMLCanvasElement>('#game')?.getContext('2d');
if (!context) {
  throw new Error('Não foi possível iniciar o Canvas do jogo.');
}

render(context, createGame());
