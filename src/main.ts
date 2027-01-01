import { GameController } from './input/controller';
import { pressedAction, releasedAction } from './input/keyboard';
import { playName } from './render/play-name';
import { render, renderHeld, renderQueue } from './render/renderer';
import { visiblePlay, type GameState, type GameStatus } from './rules/game';
import { comboNumber } from './rules/scoring';

function findElement<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Elemento não encontrado na página: ${selector}`);
  }
  return element;
}

function createContext(selector: string): CanvasRenderingContext2D {
  const context = findElement<HTMLCanvasElement>(selector).getContext('2d');
  if (!context) {
    throw new Error('Não foi possível iniciar o Canvas do jogo.');
  }
  return context;
}

const context = createContext('#game');
const queueContext = createContext('#queue');
const heldContext = createContext('#held');

const heldState = findElement('#held-state');
const playNameLine = findElement('#play-name');
const playBonusLine = findElement('#play-bonus');
const comboLine = findElement('#combo');

const panels: Partial<Record<GameStatus, HTMLElement>> = {
  ready: findElement('#panel-ready'),
  paused: findElement('#panel-paused'),
  gameOver: findElement('#panel-game-over'),
};
const stats = (['score', 'level', 'lines'] as const).map((name) => ({
  name,
  elements: document.querySelectorAll(`[data-stat="${name}"]`),
}));

const controls = findElement<HTMLTemplateElement>('#controls');
for (const container of document.querySelectorAll('[data-controls]')) {
  container.append(controls.content.cloneNode(true));
}

const controller = new GameController(() => Math.random());
let lastTime = performance.now();
let shown: GameState | undefined;

/** Leva a partida até o instante atual. Fora da partida, só acompanha o relógio. */
function catchUp(): void {
  const now = performance.now();
  controller.advance(Math.max(0, now - lastTime));
  lastTime = now;
}

function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) {
    element.textContent = text;
  }
}

function heldStateText({ held, holdUsed }: GameState): string {
  if (!held) {
    return 'Vazia';
  }
  return holdUsed ? 'Bloqueada' : '';
}

function refreshSidePanels(game: GameState): void {
  if (game.queue !== shown?.queue) {
    renderQueue(queueContext, game.queue);
  }
  if (game.held !== shown?.held || game.holdUsed !== shown.holdUsed) {
    renderHeld(heldContext, game.held, game.holdUsed);
  }
  setText(heldState, heldStateText(game));

  const play = visiblePlay(game);
  const combo = comboNumber(game.clearStreak);
  setText(playNameLine, play ? playName(play) : '');
  setText(playBonusLine, play?.difficultBonus ? 'Sequência difícil' : '');
  setText(comboLine, combo > 0 ? `Combo ${combo}` : '');
}

function refresh(): void {
  const { game } = controller;
  if (game === shown) {
    return;
  }
  if (game.status !== shown?.status) {
    for (const [status, panel] of Object.entries(panels)) {
      panel.hidden = status !== game.status;
    }
  }
  for (const { name, elements } of stats) {
    if (game[name] !== shown?.[name]) {
      elements.forEach((element) => (element.textContent = String(game[name])));
    }
  }
  refreshSidePanels(game);
  render(context, game);
  shown = game;
}

function startFromButton(button: HTMLButtonElement): void {
  catchUp();
  controller.press('start');
  button.blur();
  refresh();
}

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-start]')) {
  button.addEventListener('click', () => startFromButton(button));
}

window.addEventListener('keydown', (event) => {
  const action = pressedAction(event);
  if (!action) {
    return;
  }
  const focused = document.activeElement;
  const onButton = focused instanceof HTMLButtonElement;
  // Com um botão em foco, Espaço é o clique nativo. Enter é sempre do jogo.
  if (action === 'hardDrop' && onButton) {
    return;
  }
  event.preventDefault();
  catchUp();
  controller.press(action, event.repeat);
  if (onButton && controller.game.status === 'playing') {
    focused.blur();
  }
  refresh();
});

window.addEventListener('keyup', (event) => {
  const action = releasedAction(event.key);
  if (action) {
    catchUp();
    controller.release(action);
  }
});

function autoPause(): void {
  controller.pause();
  refresh();
}

window.addEventListener('blur', autoPause);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    autoPause();
  }
});

function frame(): void {
  catchUp();
  refresh();
  requestAnimationFrame(frame);
}

frame();
