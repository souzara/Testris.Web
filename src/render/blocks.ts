import type { PieceType } from '../rules/pieces';
import type { Palette } from './palette';
import { outlinePixels } from './scale';

const MARK_OPACITY = 0.72;

/** Blocos de um tamanho, cada um desenhado uma única vez e depois só copiado. */
export class BlockSet {
  private readonly images = new Map<string, HTMLCanvasElement>();

  /** `size` em pixels físicos. Sem `marked`, o bloco sai sem a marca da peça. */
  constructor(
    readonly size: number,
    private readonly palette: Palette,
    private readonly marked = true,
  ) {}

  block(type: PieceType): HTMLCanvasElement {
    return this.image(type, (context) => this.drawBlock(context, type, this.palette[type]));
  }

  /** Bloco sem cor, do fim de jogo. */
  grey(type: PieceType): HTMLCanvasElement {
    return this.image(`grey-${type}`, (context) => this.drawBlock(context, type, this.palette.line));
  }

  /** Só contorno, com um traço escuro de cada lado, para se separar de qualquer efeito atrás. */
  ghost(type: PieceType): HTMLCanvasElement {
    return this.image(`ghost-${type}`, (context) => {
      const line = outlinePixels(this.size);
      strokeInside(context, 0, this.size, line, this.palette.board);
      strokeInside(context, 2 * line, this.size, line, this.palette.board);
      strokeInside(context, line, this.size, line, this.palette[type]);
    });
  }

  private image(name: string, draw: (context: CanvasRenderingContext2D) => void): HTMLCanvasElement {
    let image = this.images.get(name);
    if (!image) {
      image = document.createElement('canvas');
      image.width = image.height = this.size;
      draw(image.getContext('2d')!);
      this.images.set(name, image);
    }
    return image;
  }

  /** O contorno fica dentro do bloco, na cor do tabuleiro, e o separa dos vizinhos. */
  private drawBlock(context: CanvasRenderingContext2D, type: PieceType, color: string): void {
    const { size, palette } = this;
    const line = outlinePixels(size);
    context.fillStyle = color;
    context.fillRect(0, 0, size, size);
    if (this.marked) {
      context.fillStyle = palette.board;
      context.globalAlpha = MARK_OPACITY;
      drawMark(context, type, size);
      context.globalAlpha = 1;
    }
    context.fillStyle = palette.highlight;
    context.fillRect(line, line, size - 2 * line, Math.max(1, Math.round(size / 27)));
    strokeInside(context, 0, size, line, palette.board);
  }
}

/** Marca própria de cada peça, em volta do centro, que fica sempre na cor da peça. */
function drawMark(context: CanvasRenderingContext2D, type: PieceType, size: number): void {
  const line = outlinePixels(size);
  const gap = Math.max(1, Math.round(size * 0.07));
  const bar = Math.max(2, Math.round(size * 0.16));
  const near = line + gap;
  const far = size - near;
  const length = far - near;
  const leg = Math.round(length * 0.46);
  const corner = Math.round(length * 0.3);

  const box = (x: number, y: number, width: number, height: number) =>
    context.fillRect(x, y, width, height);
  const triangle = (...points: [number, number][]) => {
    context.beginPath();
    for (const [x, y] of points) {
      context.lineTo(x, y);
    }
    context.fill();
  };

  switch (type) {
    case 'I':
      box(near, near, length, bar);
      box(near, far - bar, length, bar);
      break;
    case 'O':
      box(near, near, length, bar);
      box(near, far - bar, length, bar);
      box(near, near + bar, bar, length - 2 * bar);
      box(far - bar, near + bar, bar, length - 2 * bar);
      break;
    case 'T':
      for (const x of [near, far - corner]) {
        box(x, near, corner, corner);
        box(x, far - corner, corner, corner);
      }
      break;
    case 'S':
      triangle([far - leg, near], [far, near], [far, near + leg]);
      triangle([near, far - leg], [near + leg, far], [near, far]);
      break;
    case 'Z':
      triangle([near, near], [near + leg, near], [near, near + leg]);
      triangle([far, far - leg], [far, far], [far - leg, far]);
      break;
    case 'J':
      box(near, far - bar, length, bar);
      box(far - bar, near, bar, length - bar);
      break;
    case 'L':
      box(near, far - bar, length, bar);
      box(near, near, bar, length - bar);
      break;
  }
}

/** Contorno de um quadrado recuado em todos os lados de um bloco. */
function strokeInside(
  context: CanvasRenderingContext2D,
  inset: number,
  size: number,
  lineWidth: number,
  color: string,
): void {
  const start = inset + lineWidth / 2;
  context.strokeStyle = color;
  context.lineWidth = lineWidth;
  context.strokeRect(start, start, size - 2 * start, size - 2 * start);
}
