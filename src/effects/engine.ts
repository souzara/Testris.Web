// Estado dos efeitos ao longo do tempo. Não acessa a página: o desenho só lê o que está aqui.
import { BOARD_WIDTH, HIDDEN_ROWS, VISIBLE_ROWS } from '../rules/board';
import type { GameEvent } from '../rules/events';
import type { GameState, GameStatus } from '../rules/game';
import { PIECE_TYPES, pieceBlocks, type PieceType, type Point } from '../rules/pieces';
import { BACKDROP_PIECES, FlashLimiter, makeRoom, MAX_EFFECT_PARTICLES } from './limits';
import { effectsFor, type ComboEffect, type Effect, type PlayEffect } from './plays';
import { seededRandom } from './random';

/** Nome de uma cor da paleta. */
export type ColorName =
  | PieceType
  | 'text'
  | 'accent'
  | 'gold'
  | 'spin'
  | 'combo'
  | 'flash'
  | 'spinFlash'
  | 'line';

/** Posição e tamanho em blocos, a partir do canto superior esquerdo do tabuleiro visível. */
export interface Particle {
  x: number;
  y: number;
  readonly size: number;
  readonly color: ColorName;
  age: number;
  readonly life: number;
  /** Giro, em radianos por segundo. */
  readonly turn: number;
  vx: number;
  vy: number;
  readonly gravity: number;
  /** Saída em espiral de um centro, no lugar da velocidade e da gravidade. */
  readonly swirl?: { x: number; y: number; angle: number; sweep: number; radius: number };
}

interface Timed {
  readonly start: number;
  readonly duration: number;
}

/** Feixe sobre uma linha que saiu. Sem `bright`, aparece fino e apagado, sem clarão. */
export interface Beam extends Timed {
  readonly kind: 'beam';
  readonly row: number;
  readonly reach: number;
  readonly bright: boolean;
  readonly spin: boolean;
}

export interface Ring extends Timed {
  readonly kind: 'ring';
  readonly reach: number;
  readonly color: ColorName;
}

/** Traços de luz que correm em volta do tabuleiro em um T-Spin. */
export interface Orbit extends Timed {
  readonly kind: 'orbit';
  readonly tails: number;
  readonly laps: number;
  readonly gold: boolean;
}

export interface Trail extends Timed {
  readonly kind: 'trail';
  readonly column: number;
  readonly from: number;
  readonly to: number;
  readonly color: PieceType;
}

/** Contorno ao fixar. */
export interface Landed extends Timed {
  readonly kind: 'landed';
  readonly cells: readonly Point[];
}

export type TimedEffect = Beam | Ring | Orbit | Trail | Landed;
type WithoutStart<T> = T extends Timed ? Omit<T, 'start'> : never;

export interface BackdropPiece {
  readonly type: PieceType;
  readonly cells: readonly Point[];
  /** Lado do bloco, em pixels. */
  readonly size: number;
  /** Fração da largura da página. */
  readonly x: number;
  /** Fração do percurso entre o topo e a base da página. */
  y: number;
  /** Pixels por segundo. */
  readonly speed: number;
  readonly alpha: number;
}

export interface Border {
  readonly color: ColorName;
  readonly width: number;
  readonly hard: boolean;
}

/** Textos e painéis que dão um salto. */
export type PopTarget = 'playName' | 'playBonus' | 'combo' | 'level' | 'held';

/** O que depende da página, em blocos a partir do canto do tabuleiro. */
export interface EffectsView {
  /** Centro do texto do combo. */
  combo(): Point;
  screen(): { left: number; top: number; width: number; height: number };
}

const TRAIL_MS = 300;
const DROP_SPARKS = 10;
const LANDED_MS = 200;
const LEVEL_MS = 600;
const LEVEL_REACH = 1.5;
const RING_DELAY_MS = 110;
const SHAKE_MS = 320;
const POP_MS = 280;
const SCORE_MS = 300;
const QUEUE_MS = 150;
const TITLE_LETTERS = 7;
const TITLE_LETTER_MS = 420;
const TITLE_STEP_MS = 80;
const GREY_ROW_MS = 35;
const PANEL_MS = 250;
const NOTICE_DELAY_MS = 200;
const NOTICE_MS = 450;
const NOTICE_DROP_PX = 28;
const RECORD_MS = 1000;
const RECORD_PARTICLES = 36;
const FIRST_PLACE_MS = 3200;
/** Constante de tempo do deslize: a peça chega à posição em cerca de 0,1 s. */
const SLIDE_MS = 28;
const LIGHT_MS = 350;

/** Lado do bloco de referência das velocidades e dos tamanhos em pixels. */
const PX = 1 / 28;

const ORBIT_TAILS = [0, 1, 2, 4, 4];
const ORBIT_LAPS = [0, 0.5, 1, 1, 1.5];

const clamp = (value: number) => Math.min(1, Math.max(0, value));
export const easeOut = (progress: number) => 1 - (1 - clamp(progress)) ** 3;
/** Passa um pouco do ponto e volta. */
const easeBack = (progress: number) => {
  const rest = clamp(progress) - 1;
  return 1 + 2.7 * rest ** 3 + 1.7 * rest ** 2;
};

export class EffectsEngine {
  timed: TimedEffect[] = [];
  particles: Particle[] = [];
  readonly backdrop: BackdropPiece[];
  /** Peso de cada cor na luz do fundo. */
  readonly light = new Map<ColorName, number>([['accent', 1]]);
  /** Posição mostrada da peça ativa, na escala do tabuleiro. */
  readonly pose = { x: 0, y: 0 };

  /** Tempo dos efeitos. Não anda na pausa e nunca volta. */
  private clock = 0;
  private status: GameStatus = 'ready';
  private level = 1;
  private piece: GameState['piece'] = null;
  private pieceCount = -1;
  private titleStart = 0;
  private overStart = 0;
  private recordPlace: number | null = null;
  private queueStart = -Infinity;
  private score = { from: 0, to: 0, start: -Infinity };
  private mark: (Border & Timed) | null = null;
  private shaking: (Timed & { size: number }) | null = null;
  private readonly pops = new Map<PopTarget, { from: number; start: number }>();
  /** Continua valendo depois de reiniciar, para um reinício rápido não liberar outro clarão. */
  private readonly flashes = new FlashLimiter();

  constructor(
    private reduced: boolean,
    private readonly random = seededRandom(7),
  ) {
    this.backdrop = Array.from({ length: BACKDROP_PIECES }, (_, i) => this.backdropPiece(i));
  }

  /** Avança o tempo dos efeitos. Com a partida pausada, tudo fica parado. */
  advance(elapsedMs: number): void {
    if (this.status === 'paused' || elapsedMs <= 0) {
      return;
    }
    this.clock += elapsedMs;
    this.timed = this.timed.filter((effect) => this.clock - effect.start < effect.duration);
    this.moveParticles(elapsedMs);
    if (this.reduced) {
      return;
    }
    for (const piece of this.backdrop) {
      // O percurso varia com a altura da página. 800 px mantém a velocidade próxima da definida.
      const speed = (piece.speed * (1 + this.level * 0.08)) / 800;
      piece.y = (piece.y + (speed * elapsedMs) / 1000) % 1;
    }
    this.blendLight(1 - Math.exp(-elapsedMs / LIGHT_MS));
    this.slide(1 - Math.exp(-elapsedMs / SLIDE_MS));
  }

  /** Inicia os efeitos dos acontecimentos. `recordPlace` é o lugar da partida que terminou. */
  handle(events: readonly GameEvent[], view: EffectsView, recordPlace: number | null): void {
    const start = events.map(({ type }) => type).lastIndexOf('start');
    if (start >= 0) {
      this.clear();
      this.recordPlace = null;
    }
    const current = events.slice(start + 1);
    for (const effect of effectsFor(current)) {
      this.begin(effect, view);
    }
    if (current.some(({ type }) => type === 'hold')) {
      this.pop('held', 1.12);
    }
    if (current.some(({ type }) => type === 'gameOver')) {
      this.recordPlace = recordPlace;
      this.overStart = this.clock;
      this.celebrateRecord(view);
    }
  }

  /** Acompanha a partida: peça ativa, pontos, nível e estado. */
  sync({ status, level, piece, pieceCount, score }: GameState): void {
    this.status = status;
    this.level = level;
    this.piece = piece;
    if (piece && (pieceCount !== this.pieceCount || this.reduced)) {
      this.pose.x = piece.x;
      this.pose.y = piece.y;
    }
    this.pieceCount = pieceCount;
    if (score !== this.score.to) {
      const from = this.shownScore;
      const counts = !this.reduced && score > from;
      this.score = { from, to: score, start: counts ? this.clock : -Infinity };
    }
    if (this.reduced) {
      this.blendLight(1);
    }
  }

  /** Volta do fim de jogo para a tela inicial. */
  showStart(): void {
    this.clear();
    this.recordPlace = null;
    this.titleStart = this.clock;
  }

  shiftQueue(): void {
    this.queueStart = this.reduced ? -Infinity : this.clock;
  }

  /** Ao ligar o movimento reduzido, remove o que se move e deixa só o destaque da borda. */
  setReduced(reduced: boolean): void {
    this.reduced = reduced;
    if (!reduced) {
      return;
    }
    const { mark } = this;
    this.clear();
    this.mark = mark;
    this.queueStart = -Infinity;
    this.score.start = -Infinity;
    if (this.piece) {
      this.slide(1);
    }
    this.blendLight(1);
  }

  get isReduced(): boolean {
    return this.reduced;
  }

  /** Se o desenho do tabuleiro ainda está mudando sem a partida mudar. */
  get boardMoving(): boolean {
    return (
      this.status !== 'paused' &&
      (this.timed.length > 0 ||
        this.particles.length > 0 ||
        (this.piece !== null && (this.pose.x !== this.piece.x || this.pose.y !== this.piece.y)) ||
        (this.status === 'gameOver' && this.greyRows < VISIBLE_ROWS))
    );
  }

  get titleMoving(): boolean {
    return this.letterProgress(TITLE_LETTERS - 1) < 1;
  }

  get queueMoving(): boolean {
    return this.queueOffset > 0;
  }

  get shownScore(): number {
    const { from, to, start } = this.score;
    const progress = (this.clock - start) / SCORE_MS;
    return progress >= 1 ? to : Math.round(from + (to - from) * easeOut(progress));
  }

  /** Linhas que já perderam a cor no fim de jogo, a partir da base. */
  get greyRows(): number {
    if (this.status !== 'gameOver') {
      return 0;
    }
    return this.reduced
      ? VISIBLE_ROWS
      : Math.min(VISIBLE_ROWS, (this.clock - this.overStart) / GREY_ROW_MS);
  }

  /** Quanto a fila ainda está abaixo do lugar, em espaços de uma peça. */
  get queueOffset(): number {
    return Math.max(0, 1 - easeOut((this.clock - this.queueStart) / QUEUE_MS));
  }

  get border(): Border | null {
    const { mark } = this;
    return mark && this.clock - mark.start < mark.duration ? mark : null;
  }

  /** Deslocamento do tremor, em pixels. */
  get shake(): Point {
    const { shaking, clock } = this;
    const left = shaking ? 1 - (clock - shaking.start) / shaking.duration : 0;
    if (!shaking || left <= 0) {
      return [0, 0];
    }
    const size = shaking.size * left;
    return [Math.sin(clock / 18) * size, Math.cos(clock / 23) * size];
  }

  get panelOpacity(): number {
    return this.reduced ? 1 : clamp((this.clock - this.overStart) / PANEL_MS);
  }

  /** Aviso de recorde: cai no lugar. */
  get notice(): { offset: number; opacity: number } {
    const elapsed = this.clock - this.overStart - NOTICE_DELAY_MS;
    return this.reduced
      ? { offset: 0, opacity: 1 }
      : {
          offset: -NOTICE_DROP_PX * (1 - easeBack(elapsed / NOTICE_MS)),
          opacity: clamp(elapsed / 150),
        };
  }

  /** Giro da estrela do primeiro lugar, em graus. */
  get starAngle(): number {
    const progress = (this.clock - this.overStart) / FIRST_PLACE_MS;
    return this.reduced || progress >= 1 ? 0 : 720 * easeOut(progress);
  }

  scaleOf(target: PopTarget): number {
    const pop = this.pops.get(target);
    return pop ? 1 + (pop.from - 1) * (1 - easeOut((this.clock - pop.start) / POP_MS)) : 1;
  }

  /** Altura de uma letra do título, em blocos. 0 é a posição final. */
  letterOffset(index: number): number {
    const progress = this.letterProgress(index);
    const bounce = progress > 0.8 && progress < 1 ? Math.sin((progress - 0.8) * 5 * Math.PI) : 0;
    return (1 - progress ** 2) * -6 - 0.25 * bounce;
  }

  progress({ start, duration }: Timed): number {
    return (this.clock - start) / duration;
  }

  private letterProgress(index: number): number {
    return this.reduced
      ? 1
      : clamp((this.clock - this.titleStart - index * TITLE_STEP_MS) / TITLE_LETTER_MS);
  }

  /** Remove os efeitos. O fundo e o histórico de clarões continuam. */
  private clear(): void {
    this.timed = [];
    this.particles = [];
    this.pops.clear();
    this.mark = null;
    this.shaking = null;
  }

  private begin(effect: Effect, view: EffectsView): void {
    switch (effect.kind) {
      case 'lock':
        this.land(effect);
        break;
      case 'play':
        this.play(effect);
        break;
      case 'combo':
        this.sparkle(effect, view.combo());
        this.pop('combo', 1.05 + Math.min(effect.combo, 5) * 0.04);
        break;
      case 'levelUp':
        this.add({ kind: 'ring', duration: LEVEL_MS, reach: LEVEL_REACH, color: 'gold' });
        this.pop('level', 1.5);
        break;
    }
  }

  private land({ piece, from, rows }: Effect & { kind: 'lock' }): void {
    const visible = (cells: readonly Point[]) =>
      cells.map(([x, y]): Point => [x, y - HIDDEN_ROWS]).filter(([, y]) => y >= 0);
    // O contorno acompanha os blocos que desceram com a limpeza e ignora os que saíram.
    const cells = pieceBlocks(piece)
      .filter(([, y]) => !rows.includes(y))
      .map(([x, y]): Point => [x, y + rows.filter((row) => row > y).length]);
    this.add({ kind: 'landed', duration: LANDED_MS, cells: visible(cells) });

    const distance = piece.y - from.y;
    if (distance <= 0) {
      return;
    }
    const blocks = pieceBlocks(piece);
    for (const column of new Set(blocks.map(([x]) => x))) {
      const top = Math.min(...blocks.filter(([x]) => x === column).map(([, y]) => y));
      const to = top - HIDDEN_ROWS;
      this.add({ kind: 'trail', duration: TRAIL_MS, column, from: to - distance, to, color: piece.type });
    }
    const columns = blocks.map(([x]) => x);
    const center = (Math.min(...columns) + Math.max(...columns) + 1) / 2;
    const bottom = Math.max(...blocks.map(([, y]) => y)) + 1 - HIDDEN_ROWS;
    this.burst(DROP_SPARKS, (i) => {
      const side = i % 2 ? 1 : -1;
      return {
        x: center + side,
        y: bottom - 3 * PX,
        vx: side * this.between(40, 190) * PX,
        vy: this.between(-130, -20) * PX,
        gravity: 300 * PX,
        life: TRAIL_MS,
        size: 3 * PX,
        color: piece.type,
      };
    });
  }

  /** O único efeito grande da jogada. */
  private play(effect: PlayEffect): void {
    const { intensity, duration, reach, rings, shake, spin, hard, rows } = effect;
    const color: ColorName = spin ? 'spin' : 'accent';
    this.mark = {
      start: this.clock,
      duration,
      // Com movimento reduzido, só a cor e a espessura da borda diferenciam as jogadas.
      color: !spin && intensity > 0 ? 'gold' : color,
      width: effect.border,
      hard,
    };
    if (this.reduced) {
      return;
    }
    if (rows.length > 0) {
      const bright = this.flashes.allow(this.clock);
      for (const { row } of rows) {
        this.add({ kind: 'beam', duration: duration * 0.75, row: row - HIDDEN_ROWS, reach, bright, spin });
      }
    }
    for (let i = 0; i < rings; i++) {
      const delay = i * RING_DELAY_MS;
      this.add(
        { kind: 'ring', duration: duration - delay, reach, color: hard && i === 0 ? 'gold' : color },
        delay,
      );
    }
    if (spin) {
      const [tails, laps] = [ORBIT_TAILS[intensity], ORBIT_LAPS[intensity]];
      this.add({ kind: 'orbit', duration, tails, laps, gold: intensity === 4 });
      this.burstFromPiece(effect);
    } else {
      this.burstFromRows(effect);
    }
    if (shake > 0) {
      this.shaking = { start: this.clock, duration: SHAKE_MS, size: shake };
    }
    this.pop('playName', 1.1 + intensity * 0.07);
    if (hard) {
      this.pop('playBonus', 1.25);
    }
  }

  /** T-Spin: os fragmentos saem girando da peça. */
  private burstFromPiece({ piece, particles, intensity, reach, duration }: PlayEffect): void {
    const x = piece.x + 1.5;
    const y = piece.y + 1.5 - HIDDEN_ROWS;
    this.burst(particles, (i) => ({
      x,
      y,
      swirl: {
        x,
        y,
        angle: (i / particles) * Math.PI * 2,
        sweep: this.between(2, 4),
        radius: this.between(1, 5 + reach),
      },
      color: intensity === 4 && i % 2 ? 'gold' : i % 4 ? 'spin' : 'spinFlash',
      life: duration,
      size: this.between(3, 4 + intensity) * PX,
    }));
  }

  /** Linhas: os fragmentos têm a cor dos blocos que saíram. */
  private burstFromRows({ particles, rows, intensity, duration }: PlayEffect): void {
    const big = intensity > 0;
    this.burst(particles, (i) => {
      const { row, cells } = rows[i % rows.length];
      const x = this.between(0, BOARD_WIDTH);
      return {
        x,
        y: row - HIDDEN_ROWS + 0.5,
        vx: (x - BOARD_WIDTH / 2) * this.between(20, big ? 75 : 45) * PX,
        vy: this.between(big ? -620 : -380, -80) * PX,
        color: cells[Math.floor(x)] ?? 'text',
        life: duration,
        size: this.between(3, big ? 9 : 6) * PX,
      };
    });
  }

  private sparkle({ particles, side, duration }: ComboEffect, [x, y]: Point): void {
    const speed = side / 2 / (duration / 1000);
    this.burst(particles, (i) => {
      const angle = (i / particles) * Math.PI * 2;
      return {
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        gravity: 0,
        life: duration,
        size: 4 * PX,
        color: 'combo',
      };
    });
  }

  private celebrateRecord(view: EffectsView): void {
    const color = (i: number) => PIECE_TYPES[i % PIECE_TYPES.length];
    if (this.recordPlace === 1) {
      const { left, top, width, height } = view.screen();
      // Usa só o espaço livre, para os efeitos da última jogada terminarem.
      this.burst(MAX_EFFECT_PARTICLES - this.particles.length, (i) => ({
        x: left + this.between(0, width),
        y: top + this.between(-height / 2, 0),
        vx: this.between(-30, 30) * PX,
        vy: this.between(120, 260) * PX,
        gravity: 90 * PX,
        life: FIRST_PLACE_MS,
        size: this.between(5, 10) * PX,
        color: color(i),
      }));
    } else if (this.recordPlace !== null) {
      this.burst(RECORD_PARTICLES, (i) => ({
        x: BOARD_WIDTH / 2,
        y: 5,
        vx: this.between(-320, 320) * PX,
        vy: this.between(-320, 40) * PX,
        gravity: 420 * PX,
        life: RECORD_MS,
        color: color(i),
      }));
    }
  }

  private add(effect: WithoutStart<TimedEffect>, delay = 0): void {
    if (!this.reduced) {
      this.timed.push({ ...effect, start: this.clock + delay } as TimedEffect);
    }
  }

  /** Lança partículas no limite global, tirando as mais antigas se faltar espaço. */
  private burst(
    count: number,
    make: (index: number) => Pick<Particle, 'x' | 'y' | 'color'> & Partial<Particle>,
  ): void {
    if (this.reduced) {
      return;
    }
    const { added, removed } = makeRoom(this.particles.length, count);
    this.particles.splice(0, removed);
    for (let i = 0; i < added; i++) {
      this.particles.push({
        age: 0,
        life: 700,
        gravity: 900 * PX,
        turn: this.between(-6, 6),
        size: this.between(3, 6) * PX,
        vx: 0,
        vy: 0,
        ...make(i),
      });
    }
  }

  private moveParticles(elapsedMs: number): void {
    const seconds = elapsedMs / 1000;
    for (const particle of this.particles) {
      particle.age += elapsedMs;
      const { swirl } = particle;
      if (swirl) {
        const progress = easeOut(particle.age / particle.life);
        const angle = swirl.angle + swirl.sweep * progress;
        particle.x = swirl.x + Math.cos(angle) * swirl.radius * progress;
        particle.y = swirl.y + Math.sin(angle) * swirl.radius * progress;
      } else {
        particle.vy += particle.gravity * seconds;
        particle.x += particle.vx * seconds;
        particle.y += particle.vy * seconds;
      }
    }
    this.particles = this.particles.filter(({ age, life }) => age < life);
  }

  private pop(target: PopTarget, from: number): void {
    if (!this.reduced) {
      this.pops.set(target, { from, start: this.clock });
    }
  }

  private slide(blend: number): void {
    if (!this.piece) {
      return;
    }
    for (const axis of ['x', 'y'] as const) {
      const rest = (this.piece[axis] - this.pose[axis]) * (1 - blend);
      this.pose[axis] = Math.abs(rest) < 0.02 ? this.piece[axis] : this.piece[axis] - rest;
    }
  }

  private blendLight(blend: number): void {
    const wanted = this.lightColor();
    this.light.set(wanted, this.light.get(wanted) ?? 0);
    for (const [color, weight] of this.light) {
      const next = weight + ((color === wanted ? 1 : 0) - weight) * blend;
      if (next < 0.005) {
        this.light.delete(color);
      } else {
        this.light.set(color, next);
      }
    }
  }

  private lightColor(): ColorName {
    if (this.reduced || this.status === 'ready') {
      return 'accent';
    }
    if (this.status === 'gameOver') {
      const celebrating = this.recordPlace === 1 && this.clock - this.overStart < FIRST_PLACE_MS;
      return celebrating ? 'gold' : 'line';
    }
    return this.piece?.type ?? 'accent';
  }

  private backdropPiece(index: number): BackdropPiece {
    const near = (index + 1) / BACKDROP_PIECES;
    const type = PIECE_TYPES[index % PIECE_TYPES.length];
    const rotation = (['0', 'R', '2', 'L'] as const)[Math.floor(this.random() * 4)];
    return {
      type,
      cells: pieceBlocks({ type, rotation, x: 0, y: 0 }),
      size: 12 + near * 28,
      x: (index * 0.618) % 1,
      y: this.random(),
      speed: 6 + near * 18,
      alpha: 0.05 + near * 0.09,
    };
  }

  private between(from: number, to: number): number {
    return from + this.random() * (to - from);
  }
}
