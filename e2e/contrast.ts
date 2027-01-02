import type { Page } from '@playwright/test';

export interface Measured {
  name: string;
  ratio: number;
}

/**
 * Contraste de cada texto visível com a imagem final da tela, no ponto menos favorável do fundo.
 * A imagem é capturada sem os textos, para conter só o que está atrás deles. O relógio da página
 * deve estar parado.
 */
export async function textContrasts(page: Page): Promise<Measured[]> {
  const style = await page.addStyleTag({
    content: '* { -webkit-text-fill-color: transparent !important; transition: none !important; }',
  });
  const image = await page.screenshot({ animations: 'allow' });
  await style.evaluate((element) => (element as Element).remove());
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    const scale = bitmap.width / innerWidth;

    const luminance = ([r, g, b]: number[]) => {
      const [red, green, blue] = [r, g, b].map((value) => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };

    // Uma tela que cobre tudo esconde os textos das outras.
    const cover = [...document.querySelectorAll('#rotate, #panel-ready, #panel-paused')].find(
      (element) => element.checkVisibility(),
    );
    const walker = document.createTreeWalker(cover ?? document.body, NodeFilter.SHOW_TEXT);
    const found: { name: string; ratio: number }[] = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const parent = node.parentElement!;
      const name = node.textContent!.trim();
      if (!name || parent.closest('.title-text') || !parent.checkVisibility({ visibilityProperty: true })) {
        continue;
      }
      // Um botão desativado fica esmaecido de propósito.
      if (parent.closest('button:disabled')) continue;
      let opacity = 1;
      for (let element: Element | null = parent; element; element = element.parentElement) {
        opacity *= Number(getComputedStyle(element).opacity);
      }
      const color = getComputedStyle(parent).color.match(/[\d.]+/g)!.map(Number);
      const range = document.createRange();
      // Sem os espaços das pontas, que encostam nas bordas dos elementos vizinhos.
      range.setStart(node, node.textContent!.search(/\S/));
      range.setEnd(node, node.textContent!.trimEnd().length);
      let ratio = Infinity;
      for (const { left, top, right, bottom, height: line } of range.getClientRects()) {
        // A caixa do texto passa um pouco das letras, em cima e embaixo, e pode sair do fundo delas.
        const margin = line * 0.12;
        const [x, y] = [left, top + margin].map((value) => Math.max(0, Math.floor(value * scale)));
        const width = Math.min(bitmap.width, Math.ceil(right * scale)) - x;
        const height = Math.min(bitmap.height, Math.ceil((bottom - margin) * scale)) - y;
        if (width <= 0 || height <= 0) continue;
        const { data: pixels } = context.getImageData(x, y, width, height);
        for (let i = 0; i < pixels.length; i += 4) {
          const behind = [pixels[i], pixels[i + 1], pixels[i + 2]];
          const text = behind.map((value, channel) => color[channel] * opacity + value * (1 - opacity));
          const [light, dark] = [luminance(text), luminance(behind)].sort((a, b) => b - a);
          ratio = Math.min(ratio, (light + 0.05) / (dark + 0.05));
        }
      }
      if (ratio < Infinity) found.push({ name, ratio });
    }
    return found;
  }, image.toString('base64'));
}

/**
 * Menor contraste, na imagem final, entre cada peça e o contorno que a separa do que está em
 * volta: nos blocos, do centro ao contorno; na fantasma, do traço ao contorno de cada lado.
 */
export async function pieceContrasts(page: Page): Promise<Measured[]> {
  const image = await page.screenshot({ animations: 'allow' });
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const shot = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
    shot.drawImage(bitmap, 0, 0);
    const game = document.querySelector<HTMLCanvasElement>('#game')!;
    const context = game.getContext('2d')!;
    const { left, top, width } = game.getBoundingClientRect();
    const scale = game.width / width;
    const size = game.width / 10;
    const line = Math.max(1, Math.round((size * 2) / 27));

    const luminanceAt = (x: number, y: number) => {
      const pixel = shot.getImageData(Math.round(left * scale + x), Math.round(top * scale + y), 1, 1).data;
      const [r, g, b] = [...pixel].slice(0, 3).map((value) => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratioOf = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

    const middle = Math.floor(size / 2);
    // Cor do tabuleiro, `--board`, em volta de cada bloco e da fantasma.
    const outline = '15,23,42,255';
    const found: { name: string; ratio: number }[] = [];
    for (let row = 0; row < 20; row++) {
      for (let column = 0; column < 10; column++) {
        const [x, y] = [column * size, row * size];
        const opaque = (dx: number, dy: number) => context.getImageData(x + dx, y + dy, 1, 1).data[3] === 255;
        const borders = [[0, middle], [size - 1, middle], [middle, 0], [middle, size - 1]];
        const outlined = (dx: number, dy: number) =>
          context.getImageData(x + dx, y + dy, 1, 1).data.join() === outline;
        // Durante o deslize, a peça está entre duas posições, e os lados não estão onde se espera.
        if (!borders.every(([dx, dy]) => outlined(dx, dy))) continue;
        // Meio de cada lado, a `inset` pixels da borda do bloco.
        const sides = (inset: number) =>
          [[inset, middle], [size - 1 - inset, middle], [middle, inset], [middle, size - 1 - inset]].map(
            ([dx, dy]) => luminanceAt(x + dx, y + dy),
          );
        if (opaque(middle, middle)) {
          const center = luminanceAt(x + middle, y + middle);
          const edges = Array.from({ length: line }, (_, i) => sides(i));
          const ratio = Math.min(
            ...[0, 1, 2, 3].map((side) => Math.max(...edges.map((edge) => ratioOf(center, edge[side])))),
          );
          found.push({ name: `bloco ${column},${row}`, ratio });
        } else if (opaque(line, middle)) {
          // Cada traço tem `line` pixels. Em um tremor, os das pontas se misturam com os vizinhos.
          const band = (inset: number) =>
            Array.from({ length: line }, (_, i) => sides(inset + i));
          const ratio = Math.min(
            ...[0, 2 * line].flatMap((inset) =>
              [0, 1, 2, 3].map((side) =>
                Math.max(
                  ...band(inset).flatMap((dark) =>
                    band(line).map((light) => ratioOf(light[side], dark[side])),
                  ),
                ),
              ),
            ),
          );
          found.push({ name: `fantasma ${column},${row}`, ratio });
        }
      }
    }
    return found;
  }, image.toString('base64'));
}

export function lowest(measured: Measured[]): Measured {
  return measured.reduce((min, item) => (item.ratio < min.ratio ? item : min));
}
