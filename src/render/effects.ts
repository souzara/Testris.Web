import {
  easeOut,
  type Beam,
  type ColorName,
  type EffectsEngine,
  type Orbit,
  type Ring,
  type Trail,
} from '../effects/engine';
import { BOARD_WIDTH, VISIBLE_ROWS } from '../rules/board';
import type { Palette } from './palette';
import { renderGrid } from './renderer';

const BOARD_CENTER = BOARD_WIDTH / 2;
const LIGHT_OPACITY = 0.24;
const LIGHT_PIXELS = 256;
const ORBIT_DOTS = 16;
const ORBIT_DOT_PX = 6;

/** Cor da paleta, escrita como `#rrggbb`, com transparência. */
function withAlpha(color: string, alpha: number): string {
  return color + Math.round(alpha * 255).toString(16).padStart(2, '0');
}

/** Peças esmaecidas, luz, ondas e a parte dos feixes e dos fragmentos fora do tabuleiro. */
export class Backdrop {
  private readonly lights = new Map<ColorName, HTMLCanvasElement>();

  constructor(
    private readonly context: CanvasRenderingContext2D,
    private readonly palette: Palette,
  ) {}

  /** `left` e `top` são o canto do tabuleiro parado e `block`, o lado do bloco, em pixels de CSS. */
  render(effects: EffectsEngine, left: number, top: number, block: number, onStart: boolean): void {
    const { context, palette } = this;
    const { width, height } = context.canvas;
    context.fillStyle = palette.page;
    context.fillRect(0, 0, width, height);

    const radius = Math.max(width, height) * 0.6;
    const lightY = onStart ? 0 : height * 0.55;
    for (const [color, weight] of effects.light) {
      context.globalAlpha = weight;
      context.drawImage(this.light(color), width / 2 - radius, lightY - radius, 2 * radius, 2 * radius);
    }
    for (const { type, cells, size, x, y, alpha } of effects.backdrop) {
      context.globalAlpha = alpha;
      context.fillStyle = palette[type];
      const [pieceLeft, pieceTop] = [x * width - 30, y * (height + 4 * size) - 4 * size];
      for (const [column, row] of cells) {
        context.fillRect(pieceLeft + column * size, pieceTop + row * size, size - 1, size - 1);
      }
    }

    context.setTransform(block, 0, 0, block, left, top);
    for (const effect of effects.timed) {
      const progress = effects.progress(effect);
      if (progress < 0) {
        continue;
      }
      if (effect.kind === 'beam') {
        this.beam(effect, progress);
      } else if (effect.kind === 'ring') {
        this.ring(effect, progress, block);
      } else if (effect.kind === 'orbit') {
        this.orbit(effect, progress, block);
      }
    }
    drawParticles(context, palette, effects);
    context.resetTransform();
    context.globalAlpha = 1;
  }

  private beam({ row, reach, bright, spin }: Beam, progress: number): void {
    const { context, palette } = this;
    const half = easeOut(progress * 2.5) * (BOARD_CENTER + reach);
    const thick = (bright ? 0.9 : 0.3) * (1 - progress);
    context.globalAlpha = (bright ? 0.5 : 0.25) * (1 - progress);
    context.fillStyle = spin ? palette.spin : palette.accentLight;
    context.fillRect(BOARD_CENTER - half, row + 0.5 - thick / 2, 2 * half, thick);
  }

  private ring({ reach, color }: Ring, progress: number, block: number): void {
    const { context } = this;
    const grow = easeOut(progress) * reach;
    context.globalAlpha = 0.7 * (1 - progress);
    context.strokeStyle = this.palette[color];
    context.lineWidth = 3 / block;
    context.strokeRect(-grow, -grow, BOARD_WIDTH + 2 * grow, VISIBLE_ROWS + 2 * grow);
  }

  private orbit({ tails, laps, gold }: Orbit, progress: number, block: number): void {
    const { context, palette } = this;
    const dot = ORBIT_DOT_PX / block;
    for (let tail = 0; tail < tails; tail++) {
      context.fillStyle = gold && tail % 2 ? palette.gold : palette.spin;
      for (let i = 0; i < ORBIT_DOTS; i++) {
        const [x, y] = onEdge(tail / tails + easeOut(progress) * laps - i * 0.007, dot);
        context.globalAlpha = (1 - progress) * (1 - i / ORBIT_DOTS);
        context.fillRect(x - dot / 2, y - dot / 2, dot, dot);
      }
    }
  }

  /** Luz de uma cor, com o degradê preparado uma única vez. */
  private light(color: ColorName): HTMLCanvasElement {
    let image = this.lights.get(color);
    if (!image) {
      image = document.createElement('canvas');
      image.width = image.height = LIGHT_PIXELS;
      const context = image.getContext('2d')!;
      const center = LIGHT_PIXELS / 2;
      const gradient = context.createRadialGradient(center, center, 0, center, center, center);
      gradient.addColorStop(0, withAlpha(this.palette[color], LIGHT_OPACITY));
      gradient.addColorStop(1, withAlpha(this.palette[color], 0));
      context.fillStyle = gradient;
      context.fillRect(0, 0, LIGHT_PIXELS, LIGHT_PIXELS);
      this.lights.set(color, image);
    }
    return image;
  }
}

/** Fundo do tabuleiro e efeitos dentro dele, atrás dos blocos. */
export function renderBoardEffects(
  context: CanvasRenderingContext2D,
  palette: Palette,
  effects: EffectsEngine,
  size: number,
): void {
  renderGrid(context, palette, size);
  context.setTransform(size, 0, 0, size, 0, 0);
  for (const effect of effects.timed) {
    const progress = effects.progress(effect);
    if (effect.kind === 'beam') {
      const { row, bright, spin } = effect;
      const half = easeOut(progress * 4) * BOARD_CENTER;
      const thick = (bright ? 1 : 0.3) * (1 - progress);
      context.globalAlpha = (bright ? 0.85 : 0.3) * (1 - progress);
      context.fillStyle = bright
        ? palette[spin ? 'spinFlash' : 'flash']
        : palette[spin ? 'spin' : 'accentLight'];
      context.fillRect(BOARD_CENTER - half, row + 0.5 - thick / 2, 2 * half, thick);
    } else if (effect.kind === 'trail') {
      drawTrail(context, palette, effect, progress);
    }
  }
  drawParticles(context, palette, effects);
  context.resetTransform();
  context.globalAlpha = 1;
}

function drawTrail(
  context: CanvasRenderingContext2D,
  palette: Palette,
  { column, from, to, color }: Trail,
  progress: number,
): void {
  const light = context.createLinearGradient(0, from, 0, to);
  light.addColorStop(0, withAlpha(palette[color], 0));
  light.addColorStop(1, palette[color]);
  context.globalAlpha = 0.5 * (1 - progress);
  context.fillStyle = light;
  context.fillRect(column + 0.07, from, 0.86, to - from);
}

function drawParticles(
  context: CanvasRenderingContext2D,
  palette: Palette,
  { particles }: EffectsEngine,
): void {
  for (const { x, y, size, color, age, life, turn } of particles) {
    const angle = (turn * age) / 1000;
    context.globalAlpha = Math.min(1, 2 * (1 - age / life));
    context.fillStyle = palette[color];
    context.translate(x, y);
    context.rotate(angle);
    context.fillRect(-size / 2, -size / 2, size, size);
    context.rotate(-angle);
    context.translate(-x, -y);
  }
}

/** Ponto em volta do tabuleiro, a uma margem dele, com `turn` em voltas no sentido horário. */
function onEdge(turn: number, margin: number): [number, number] {
  const width = BOARD_WIDTH + 2 * margin;
  const height = VISIBLE_ROWS + 2 * margin;
  let distance = (((turn % 1) + 1) % 1) * 2 * (width + height);
  if (distance < width) {
    return [distance - margin, -margin];
  }
  distance -= width;
  if (distance < height) {
    return [width - margin, distance - margin];
  }
  distance -= height;
  return distance < width
    ? [width - margin - distance, height - margin]
    : [-margin, height - margin - (distance - width)];
}
