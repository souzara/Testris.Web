import { CuePicker } from './audio/cues';
import { AudioEngine } from './audio/engine';
import { SoundStore, type SoundPreferences, type VolumeName } from './audio/preferences';
import { EffectsEngine, type EffectsView, type PopTarget } from './effects/engine';
import { GameController } from './input/controller';
import type { GestureTarget } from './input/gestures';
import { pressedAction, releasedAction } from './input/keyboard';
import { TouchInput } from './input/touch';
import { RecordStore } from './records/store';
import { BlockSet } from './render/blocks';
import { Backdrop, renderBoardEffects } from './render/effects';
import { readPalette } from './render/palette';
import { playName } from './render/play-name';
import { render, renderHeld, renderQueue } from './render/renderer';
import { blockPixels, miniatureBlockPixels } from './render/scale';
import {
  MIN_MARKED_SIZE,
  renderTitle,
  TITLE_COLUMNS,
  TITLE_ROWS,
  titleBlockSize,
} from './render/title';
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

const palette = readPalette(document.documentElement);
const context = createContext('#game');
const effectsContext = createContext('#effects');
const backdropContext = createContext('#backdrop');
const titleContext = createContext('#title');
const queueContext = createContext('#queue');
const heldContext = createContext('#held');

const layout = findElement('.layout');
const boardArea = findElement('#board-area');
const playfield = findElement('#playfield');
const holdArea = findElement('#hold-area');
const pauseButton = findElement<HTMLButtonElement>('#pause');
const quickMute = findElement<HTMLButtonElement>('#quick-mute');
const quickMuteText = findElement('#quick-mute-text');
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
const recordStar = findElement('#record-star');
const recordName = findElement('#record-name');
const recordDetail = findElement('#record-detail');

const startScreen = findElement('#panel-ready');
const gameOverPanel = findElement('#panel-game-over');
const panels: Partial<Record<GameStatus, HTMLElement>> = {
  ready: startScreen,
  paused: findElement('#panel-paused'),
  gameOver: gameOverPanel,
};
/** Os pontos da partida sobem aos poucos, por isso ficam fora dos demais números. */
const liveScore = findElement('#scoreboard [data-stat="score"]');
const liveLevel = findElement('#scoreboard [data-stat="level"]');
const stats = (['score', 'level', 'lines'] as const).map((name) => ({
  name,
  elements: [...document.querySelectorAll(`[data-stat="${name}"]`)].filter(
    (element) => element !== liveScore,
  ),
}));

for (const [template, containers] of [
  ['#controls', '[data-controls]'],
  ['#sound-controls', '[data-sound]'],
]) {
  const { content } = findElement<HTMLTemplateElement>(template);
  for (const container of document.querySelectorAll(containers)) {
    container.append(content.cloneNode(true));
  }
}
const muteButtons = document.querySelectorAll<HTMLButtonElement>('[data-mute]');
const volumeInputs = document.querySelectorAll<HTMLInputElement>('[data-volume]');

const records = new RecordStore(() => localStorage);
/** Lugar da última partida terminada na lista de recordes, ou `null` se ela não entrou. */
let recordPlace: number | null = null;

let initialGame = createGame();
// Situação escolhida na página de demonstração, que só existe no servidor de desenvolvimento.
if (import.meta.env.DEV) {
  const name = new URLSearchParams(location.search).get('demo');
  if (name) {
    const { demoGame } = await import('./demo/scenarios');
    initialGame = demoGame(name) ?? initialGame;
  }
}

const controller = new GameController(
  () => Math.random(),
  initialGame,
  ({ score, level, lines }) => {
    recordPlace = records.add({ score, level, lines, date: new Date().toISOString() });
  },
);
const touch = new TouchInput(controller);

/** O jogo no celular é só em pé. Tablets e computadores não entram nesta condição. */
const sidewaysPhone = matchMedia(
  '(pointer: coarse) and (orientation: landscape) and (max-height: 500px)',
);

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const effects = new EffectsEngine(reducedMotion.matches);
const backdrop = new Backdrop(backdropContext, palette);

const soundStore = new SoundStore(() => localStorage);
const audio = new AudioEngine(() => new AudioContext(), soundStore.preferences);
const cues = new CuePicker();

let lastTime = performance.now();
let density = 0;
/** Lado de um bloco do tabuleiro, em pixels de CSS. */
let blockSize = 0;
/** Canto do tabuleiro na página, em pixels de CSS, sem o tremor. */
const boardCorner = { left: 0, top: 0 };
let boardBlocks = new BlockSet(1, palette);
let miniatureBlocks = new BlockSet(1, palette);
let titleBlocks = new BlockSet(1, palette);
let shown: GameState | undefined;
/** O que ainda precisa de um último desenho depois de parar de se mover. */
const unsettled = { board: false, queue: false, title: false };

/** Medidas da página que os efeitos usam, em blocos do tabuleiro. */
const effectsView: EffectsView = {
  combo: () => {
    const { left, top, width, height } = comboLine.getBoundingClientRect();
    return [
      (left + width / 2 - boardCorner.left) / blockSize,
      (top + height / 2 - boardCorner.top) / blockSize,
    ];
  },
  screen: () => ({
    left: -boardCorner.left / blockSize,
    top: -boardCorner.top / blockSize,
    width: window.innerWidth / blockSize,
    height: window.innerHeight / blockSize,
  }),
};

/** Leva a partida e os efeitos até o instante atual. */
function catchUp(): void {
  const now = performance.now();
  const elapsed = Math.max(0, now - lastTime);
  controller.advance(elapsed);
  if (!sidewaysPhone.matches) {
    effects.advance(elapsed);
  }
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
    if (shown) {
      effects.shiftQueue();
    }
    renderQueue(queueContext, miniatureBlocks, palette, game.queue, effects.queueOffset);
  }
  if (game.held !== shown?.held || game.holdUsed !== shown.holdUsed) {
    renderHeld(heldContext, miniatureBlocks, palette, game.held, game.holdUsed);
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
  setText(recordStar, first ? '★' : '');
  setText(recordName, first ? ' Primeiro lugar!' : 'Novo recorde!');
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
  // A pausa e o início cobrem a partida. O fim de jogo fica dentro dela.
  layout.inert = sideways || status === 'ready' || status === 'paused';
  startScreen.inert = sideways;
  panels.paused!.inert = sideways;
  pauseButton.disabled = status !== 'playing';
  quickMute.disabled = status !== 'playing';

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

  const events = controller.takeEvents();
  effects.handle(events, effectsView, recordPlace);
  effects.sync(game);
  audio.play(cues.pick(events));
  if (events.some(({ type }) => type === 'start')) {
    audio.rewindMusic();
  }
  if (game.status === 'playing') {
    audio.playMusic();
  } else {
    audio.pauseMusic();
  }

  drawBoard(game);
  showMotion();
  if (game.status !== shown?.status) {
    drawBackdrop();
  }
  shown = game;
}

function drawBoard(game: GameState): void {
  renderBoardEffects(effectsContext, palette, effects, boardBlocks.size);
  render(context, boardBlocks, palette, game, effects);
}

const poppingElements: Record<PopTarget, HTMLElement> = {
  playName: playNameLine,
  playBonus: playBonusLine,
  combo: comboLine,
  level: liveLevel,
  held: heldContext.canvas,
};

/** Leva à página os efeitos que não são desenhados no Canvas. */
function showMotion(): void {
  setText(liveScore, String(effects.shownScore));
  for (const [target, element] of Object.entries(poppingElements)) {
    const scale = effects.scaleOf(target as PopTarget);
    setStyle(element, 'transform', scale === 1 ? '' : `scale(${scale})`);
  }
  const [shakeX, shakeY] = effects.shake;
  setStyle(playfield, 'transform', shakeX || shakeY ? `translate(${shakeX}px, ${shakeY}px)` : '');

  const { border } = effects;
  const width = border && effects.isReduced ? border.width : 2;
  setStyle(playfield, 'outline', border ? `${width}px solid ${palette[border.color]}` : '');
  setStyle(playfield, 'boxShadow', border?.hard ? `0 0 0 ${width + 3}px ${palette.gold}` : '');

  if (controller.game.status === 'gameOver') {
    const { offset, opacity } = effects.notice;
    setStyle(gameOverPanel, 'opacity', String(effects.panelOpacity));
    setStyle(recordNotice, 'transform', offset ? `translateY(${offset}px)` : '');
    setStyle(recordNotice, 'opacity', String(opacity));
    setStyle(recordStar, 'transform', effects.starAngle ? `rotate(${effects.starAngle}deg)` : '');
  }
}

const shownStyles = new Map<HTMLElement, Record<string, string>>();

/** Só escreve o que mudou, para não refazer os estilos a cada quadro. */
function setStyle(
  element: HTMLElement,
  property: 'transform' | 'outline' | 'boxShadow' | 'opacity',
  value: string,
): void {
  const styles = shownStyles.get(element) ?? {};
  if ((styles[property] ?? '') !== value) {
    element.style[property] = value;
    shownStyles.set(element, { ...styles, [property]: value });
  }
}

/** Redesenha o que se move sem a partida mudar. Parado, nada é redesenhado. */
function animate(): void {
  const { game } = controller;
  showMotion();
  if (effects.boardMoving || unsettled.board) {
    drawBoard(game);
  }
  if (effects.queueMoving || unsettled.queue) {
    renderQueue(queueContext, miniatureBlocks, palette, game.queue, effects.queueOffset);
  }
  if (game.status === 'ready' && (effects.titleMoving || unsettled.title)) {
    renderTitle(titleContext, titleBlocks, effects);
  }
  unsettled.board = effects.boardMoving;
  unsettled.queue = effects.queueMoving;
  unsettled.title = effects.titleMoving;
  // O fundo fica parado na pausa e com movimento reduzido.
  if (!effects.isReduced && game.status !== 'paused') {
    drawBackdrop();
  }
}

function drawBackdrop(): void {
  const onStart = controller.game.status === 'ready';
  backdrop.render(effects, boardCorner.left, boardCorner.top, blockSize, onStart);
}

function resizeCanvas(
  { canvas }: CanvasRenderingContext2D,
  width: number,
  height: number,
  scale: number,
): void {
  canvas.width = width;
  canvas.height = height;
  canvas.style.width = `${width / scale}px`;
  canvas.style.height = `${height / scale}px`;
}

/** Ajusta os Canvas ao espaço e à densidade da tela, o que apaga o desenho, e redesenha tudo. */
function resize(): void {
  density = window.devicePixelRatio;
  const area = boardArea.getBoundingClientRect();
  const block = blockPixels(area.width, area.height, density);
  blockSize = block / density;

  for (const board of [context, effectsContext]) {
    resizeCanvas(board, BOARD_WIDTH * block, VISIBLE_ROWS * block, density);
  }
  boardBlocks = new BlockSet(block, palette);
  // Posição em pixels físicos inteiros: fora deles, o navegador borra o desenho.
  const left = area.left + (area.width - BOARD_WIDTH * blockSize) / 2;
  boardCorner.left = Math.round(left * density) / density;
  boardCorner.top = Math.round(area.top * density) / density;
  playfield.style.left = `${boardCorner.left - area.left}px`;
  playfield.style.top = `${boardCorner.top - area.top}px`;

  for (const { canvas: miniatures } of [queueContext, heldContext]) {
    miniatures.width = Math.round(miniatures.clientWidth * density);
    miniatures.height = Math.round(miniatures.clientHeight * density);
  }
  miniatureBlocks = new BlockSet(miniatureBlockPixels(density), palette);
  // O fundo é só uma textura esmaecida: a densidade 1 basta e poupa o celular.
  resizeCanvas(backdropContext, window.innerWidth, window.innerHeight, 1);
  const titleSize = titleBlockSize(window.innerWidth, window.innerHeight);
  const titleBlock = Math.round(titleSize * density);
  resizeCanvas(titleContext, TITLE_COLUMNS * titleBlock, TITLE_ROWS * titleBlock, density);
  titleBlocks = new BlockSet(titleBlock, palette, titleSize >= MIN_MARKED_SIZE);

  shown = undefined;
  refresh();
  renderTitle(titleContext, titleBlocks, effects);
  drawBackdrop();
}

const buttonActions: Record<string, () => void> = {
  start: () => controller.press('start'),
  resume: () => controller.press('togglePause'),
  restart: () => controller.press('restart'),
  pause: () => controller.pause(),
  showStart: () => {
    controller.showStart();
    effects.showStart();
  },
};

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-action]')) {
  button.addEventListener('click', () => {
    catchUp();
    buttonActions[button.dataset.action!]();
    releaseFocus();
    refresh();
  });
}

/** Ao trocar de tela, nenhum controle fica com o foco: as teclas voltam a ser do jogo. */
function releaseFocus(): void {
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
}

/** Mostra o estado do som em todos os controles, que existem no início e na pausa. */
function refreshSound({ muted, ...volumes }: SoundPreferences): void {
  document.documentElement.toggleAttribute('data-muted', muted);
  for (const button of muteButtons) {
    button.setAttribute('aria-pressed', String(!muted));
    setText(button.querySelector<HTMLElement>('[data-mute-state]')!, muted ? 'silenciado' : 'ligado');
  }
  setText(quickMuteText, muted ? 'Mudo' : 'Som');
  quickMute.setAttribute('aria-label', muted ? 'Mudo: religar o som' : 'Som: silenciar');
  for (const input of volumeInputs) {
    const value = volumes[input.dataset.volume as VolumeName];
    input.value = String(value);
    input.style.setProperty('--value', `${value}%`);
    input.setAttribute('aria-valuetext', `${value}%`);
    input.parentElement!.querySelector('output')!.textContent = `${value}%`;
  }
}

function changeSound(change: Partial<SoundPreferences>): void {
  soundStore.update(change);
  audio.setPreferences(soundStore.preferences);
  refreshSound(soundStore.preferences);
}

const toggleMute = () => changeSound({ muted: !soundStore.preferences.muted });

for (const button of muteButtons) {
  button.addEventListener('click', toggleMute);
}
for (const input of volumeInputs) {
  const name = input.dataset.volume as VolumeName;
  input.addEventListener('input', () => {
    changeSound({ [name]: Number(input.value) });
    audio.sample(name);
  });
}
refreshSound(soundStore.preferences);

// O botão da partida nunca recebe o foco, para Espaço e Enter continuarem do jogo.
quickMute.addEventListener('mousedown', (event) => event.preventDefault());
quickMute.addEventListener('click', () => {
  toggleMute();
  quickMute.blur();
});
// Com outro dedo no tabuleiro, o navegador não gera o clique: o fim do toque faz o papel dele.
quickMute.addEventListener(
  'touchend',
  (event) => {
    event.preventDefault();
    const { clientX, clientY } = event.changedTouches[0];
    const { left, top, right, bottom } = quickMute.getBoundingClientRect();
    const inside = clientX >= left && clientX <= right && clientY >= top && clientY <= bottom;
    if (inside && !quickMute.disabled) {
      toggleMute();
    }
  },
  { passive: false },
);

// O navegador só libera o áudio em uma interação. Na captura, vem antes dos comandos do jogo.
for (const type of ['click', 'touchend', 'keydown']) {
  window.addEventListener(type, () => audio.unlock(), { capture: true });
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
  // Com um volume em foco, as setas ajustam só ele.
  if (focused instanceof HTMLInputElement && event.key.startsWith('Arrow')) {
    return;
  }
  event.preventDefault();
  catchUp();
  controller.press(action, event.repeat);
  if (controller.game.status === 'playing') {
    releaseFocus();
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
  // Não usa a posição do Canvas, que muda durante um tremor.
  const middle = boardCorner.left + (BOARD_WIDTH * blockSize) / 2;
  return event.clientX < middle ? 'left' : 'right';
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

reducedMotion.addEventListener('change', () => {
  effects.setReduced(reducedMotion.matches);
  resize();
});

new ResizeObserver(resize).observe(boardArea);
// A página pode mudar de tamanho sem o tabuleiro mudar, e o fundo cobre a página toda.
window.addEventListener('resize', resize);

function frame(): void {
  // Mudar de monitor ou de zoom pode alterar só a densidade, sem alterar a área do tabuleiro.
  if (window.devicePixelRatio !== density) {
    resize();
  }
  catchUp();
  refresh();
  animate();
  audio.update(controller.game.level);
  cues.endFrame();
  requestAnimationFrame(frame);
}

frame();
