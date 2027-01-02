import type { CDPSession, Page } from '@playwright/test';
import { expectPlaying, openGame, ready } from './game-page';

/** Duração máxima de um toque e de um deslize rápido. */
export const QUICK_MS = 250;

interface Point {
  x: number;
  y: number;
}

/**
 * Dedos na tela, enviados pelo protocolo do Chromium, porque o Playwright só reproduz um toque
 * simples. Posições em blocos do tabuleiro a partir do canto dele, com um ajuste em pixels.
 */
export class Fingers {
  private readonly points = new Map<number, Point>();

  private constructor(
    private readonly session: CDPSession,
    private readonly board: Point,
    /** Lado de um bloco, em pixels de CSS. */
    readonly block: number,
  ) {}

  static async on(page: Page): Promise<Fingers> {
    const session = await page.context().newCDPSession(page);
    const { x, y, width } = (await page.locator('#game').boundingBox())!;
    return new Fingers(session, { x, y }, width / 10);
  }

  async down(column: number, row: number, id = 0): Promise<void> {
    await this.downAt(this.board.x + column * this.block, this.board.y + row * this.block, id);
  }

  async downOn(page: Page, selector: string, id = 0): Promise<void> {
    const { x, y, width, height } = (await page.locator(selector).boundingBox())!;
    await this.downAt(x + width / 2, y + height / 2, id);
  }

  async downAt(x: number, y: number, id = 0): Promise<void> {
    this.points.set(id, { x, y });
    await this.send('touchStart');
  }

  /** Move o dedo a partir de onde está, em pixels de CSS. */
  async moveBy(dx: number, dy: number, id = 0): Promise<void> {
    const { x, y } = this.points.get(id)!;
    this.points.set(id, { x: x + dx, y: y + dy });
    await this.send('touchMove');
  }

  async up(id = 0): Promise<void> {
    const point = this.points.get(id)!;
    this.points.delete(id);
    // Só o dedo enviado sai da tela. Os demais continuam.
    await this.send('touchEnd', [[id, point]]);
  }

  /** O sistema interrompe todos os toques. */
  async cancel(): Promise<void> {
    this.points.clear();
    await this.send('touchCancel');
  }

  async tap(column: number, row: number, id = 0): Promise<void> {
    await this.down(column, row, id);
    await this.up(id);
  }

  async tapOn(page: Page, selector: string, id = 0): Promise<void> {
    await this.downOn(page, selector, id);
    await this.up(id);
  }

  /** Deslize rápido para baixo. */
  async flick(): Promise<void> {
    await this.down(5, 4);
    await this.moveBy(0, 3 * this.block);
    await this.up();
  }

  private async send(
    type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
    points: Iterable<[number, Point]> = this.points,
  ): Promise<void> {
    await this.session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: [...points].map(([id, point]) => ({ ...point, id })),
    });
  }
}

/** Inicia a partida pelo botão, só com toque. */
export async function startTouchGame(page: Page, ...bags: string[]): Promise<Fingers> {
  await openGame(page, ...bags);
  await ready(page).getByRole('button', { name: 'Jogar' }).tap();
  await expectPlaying(page);
  return Fingers.on(page);
}
