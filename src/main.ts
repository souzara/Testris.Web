import { GameController } from './input/controller';
import type { GestureTarget } from './input/gestures';
import { pressedAction, releasedAction } from './input/keyboard';
import { TouchInput } from './input/touch';
import { RecordStore } from './records/store';
import { playName } from './render/play-name';
import { render, renderHeld, renderQueue } from './render/renderer';
import { blockPixels } from './render/scale';
import { BOARD_WIDTH, VISIBLE_ROWS } from './rules/board';
import { createGame, visiblePlay, type GameState, type GameStatus } from './rules/game';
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

const layout = findElement('.layout');
const boardArea = findElement('#board-area');
const playfield = findElement('#playfield');
const holdArea = findElement('#hold-area');
const pauseButton = findElement<HTMLButtonElement>('#pause');
const rotateNotice = findElement('#rotate');
const rotateText = findElement('#rotate-text');

const heldState = findElement('#held-state');
const playNameLine = findElement('#play-name');
const playBonusLine = findElement('#play-bonus');
const comboLine = findElement('#combo');

const recordsHead = findElement('#records-head');
const recordRows = findElement('#records');
const recordsEmpty = findElement('#records-empty');
const recordNotice = findElement('#record-notice');
const recordTitle = findElement('#record-title');
const recordDetail = findElement('#record-detail');

const startScreen = findElement('#panel-ready');
const panels: Partial<Record<GameStatus, HTMLElement>> = {
  ready: startScreen,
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

const records = new RecordStore(() => localStorage);
/** Lugar da última partida terminada na lista de recordes, ou `null` se ela não entrou. */
let recordPlace: number | null = null;

const controller = new GameController(
  () => Math.random(),
  createGame(),
  ({ score, level, lines }) => {
    recordPlace = records.add({ score, level, lines, date: new Date().toISOString() });
  },
);
const touch = new TouchInput(controller);

/** O jogo no celular é só em pé. Tablets e computadores não entram nesta condição. */
const sidewaysPhone = matchMedia(
  '(pointer: coarse) and (orientation: landscape) and (max-height: 500px)',
);

let lastTime = performance.now();
let density = 0;
/** Lado de um bloco do tabuleiro, em pixels de CSS. */
let blockSize = 0;
let shown: GameState | undefined;

/** Leva a partida até o instante atual. Fora da partida, só acompanha o relógio. */
function catchUp(): void {
  const now = performance.now();
  controller.advance(Math.max(0, now - lastTime));
  lastTime = now;
  touch.sync(now);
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

function refreshRecords(): void {
  const list = records.list();
  recordsHead.hidden = list.length === 0;
  recordsEmpty.hidden = list.length > 0;
  recordRows.replaceChildren(
    ...list.map(({ score, level, lines, date }, index) => {
      const place = index === 0 ? '1º ★' : `${index + 1}º`;
      const row = document.createElement('tr');
      for (const value of [place, score, level, lines, new Date(date).toLocaleDateString('pt-BR')]) {
        row.insertCell().textContent = String(value);
      }
      return row;
    }),
  );
}

function refreshRecordNotice(): void {
  const first = recordPlace === 1;
  recordNotice.hidden = recordPlace === null;
  recordNotice.toggleAttribute('data-first', first);
  if (recordPlace === null) {
    return;
  }
  setText(recordTitle, first ? '★ Primeiro lugar!' : 'Novo recorde!');
  setText(recordDetail, first ? 'Novo recorde' : `${recordPlace}º lugar`);
}

/** Mostra a tela de cada estado. Só a que está na frente recebe foco, toques e cliques. */
function refreshScreens({ status }: GameState): void {
  const sideways = sidewaysPhone.matches;
  for (const [name, panel] of Object.entries(panels)) {
    panel.hidden = name !== status;
  }
  document.documentElement.toggleAttribute('data-playing', status === 'playing');
  layout.toggleAttribute('data-hidden', status === 'ready');
  layout.inert = sideways || status === 'ready';
  startScreen.inert = sideways;
  pauseButton.disabled = status !== 'playing';

  rotateNotice.hidden = !sideways;
  setText(
    rotateText,
    status === 'paused'
      ? 'A partida está pausada. Com o celular em pé, toque em Continuar.'
      : 'O jogo funciona só com o celular em pé.',
  );
  if (status === 'ready') {
    refreshRecords();
  } else if (status === 'gameOver') {
    refreshRecordNotice();
  }
}

function refresh(): void {
  const { game } = controller;
  if (game === shown) {
    return;
  }
  if (game.status !== shown?.status) {
    refreshScreens(game);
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

/** Ajusta os Canvas ao espaço e à densidade da tela, o que apaga o desenho, e redesenha tudo. */
function resize(): void {
  density = window.devicePixelRatio;
  const area = boardArea.getBoundingClientRect();
  const block = blockPixels(area.width, area.height, density);
  blockSize = block / density;

  const { canvas } = context;
  canvas.width = BOARD_WIDTH * block;
  canvas.height = VISIBLE_ROWS * block;
  canvas.style.width = `${BOARD_WIDTH * blockSize}px`;
  canvas.style.height = `${VISIBLE_ROWS * blockSize}px`;
  // Posição em pixels físicos inteiros: fora deles, o navegador borra o desenho.
  const left = area.left + (area.width - BOARD_WIDTH * blockSize) / 2;
  playfield.style.left = `${Math.round(left * density) / density - area.left}px`;
  playfield.style.top = `${Math.round(area.top * density) / density - area.top}px`;

  for (const { canvas: miniatures } of [queueContext, heldContext]) {
    miniatures.width = Math.round(miniatures.clientWidth * density);
    miniatures.height = Math.round(miniatures.clientHeight * density);
  }
  shown = undefined;
  refresh();
}

const buttonActions: Record<string, () => void> = {
  start: () => controller.press('start'),
  resume: () => controller.press('togglePause'),
  restart: () => controller.press('restart'),
  pause: () => controller.pause(),
  showStart: () => controller.showStart(),
};

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-action]')) {
  button.addEventListener('click', () => {
    catchUp();
    buttonActions[button.dataset.action!]();
    button.blur();
    refresh();
  });
}

window.addEventListener('keydown', (event) => {
  const action = pressedAction(event);
  if (!action) {
    return;
  }
  if (sidewaysPhone.matches) {
    event.preventDefault();
    return;
  }
  const focused = document.activeElement;
  const onButton = focused instanceof HTMLButtonElement;
  // Com um botão em foco, Enter e Espaço são o clique nativo, uma única vez por toque na tecla.
  if (onButton && (action === 'start' || action === 'hardDrop')) {
    if (event.repeat) {
      event.preventDefault();
    }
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

/** O mouse não controla a peça. O ícone de pausa responde a ele pelo clique. */
function listenToTouch(
  element: HTMLElement,
  targetAt: (event: PointerEvent) => GestureTarget,
): void {
  const onTouch = (
    type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
    handle: (event: PointerEvent, time: number) => void,
  ) =>
    element.addEventListener(type, (event) => {
      if (event.pointerType !== 'mouse') {
        catchUp();
        handle(event, lastTime);
        refresh();
      }
    });

  onTouch('pointerdown', (event, time) => {
    element.setPointerCapture(event.pointerId);
    touch.down(event.pointerId, targetAt(event), event.clientX, event.clientY, time);
  });
  onTouch('pointermove', (event, time) =>
    touch.move(event.pointerId, event.clientX, event.clientY, time, blockSize),
  );
  onTouch('pointerup', (event, time) =>
    touch.up(event.pointerId, event.clientX, event.clientY, time, blockSize),
  );
  onTouch('pointercancel', (event) => touch.cancel(event.pointerId));

  // Sem isto, a inércia de um deslize rápido faz o navegador descartar o toque seguinte em um botão.
  element.addEventListener(
    'touchstart',
    (event) => {
      if (controller.game.status === 'playing') {
        event.preventDefault();
      }
    },
    { passive: false },
  );
  // O clique gerado pelo toque poderia acionar um botão que acabou de aparecer no mesmo lugar.
  element.addEventListener('touchend', (event) => event.preventDefault(), { passive: false });
}

listenToTouch(context.canvas, (event) => {
  const { left, width } = context.canvas.getBoundingClientRect();
  return event.clientX < left + width / 2 ? 'left' : 'right';
});
listenToTouch(holdArea, () => 'hold');
listenToTouch(pauseButton, () => 'pause');

function autoPause(): void {
  controller.pause();
  touch.sync(performance.now());
  refresh();
}

window.addEventListener('blur', autoPause);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    autoPause();
  }
});

sidewaysPhone.addEventListener('change', () => {
  if (sidewaysPhone.matches) {
    autoPause();
  }
  refreshScreens(controller.game);
});

new ResizeObserver(resize).observe(boardArea);

function frame(): void {
  // Mudar de monitor ou de zoom pode alterar só a densidade, sem alterar a área do tabuleiro.
  if (window.devicePixelRatio !== density) {
    resize();
  }
  catchUp();
  refresh();
  requestAnimationFrame(frame);
}

frame();
