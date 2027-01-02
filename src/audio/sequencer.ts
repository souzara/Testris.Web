// Cálculo das notas da música, sem tocar nada. Tempos em segundos e posições em tempos musicais.
import type { MelodyNote } from './melody';

const FIRST_BPM = 112;
const BPM_PER_LEVEL = 6;
const MAX_TEMPO_LEVEL = 15;

/** Acelera a cada nível até o 15 e depois se mantém. */
export function beatSeconds(level: number): number {
  return 60 / (FIRST_BPM + BPM_PER_LEVEL * (Math.min(level, MAX_TEMPO_LEVEL) - 1));
}

export interface ScheduledNote extends MelodyNote {
  /** Instante de início e duração, no relógio do áudio. */
  readonly time: number;
  readonly seconds: number;
}

/** Trecho com ritmo constante, a partir de um instante. */
interface Section {
  readonly time: number;
  readonly beat: number;
  readonly beatSeconds: number;
}

/**
 * Posição da música e notas de cada janela de tempo. As posições crescem sem voltar a cada
 * repetição, por isso a emenda é igual a qualquer outro ponto.
 */
export class Sequencer {
  private sections: Section[] = [];
  /** Até onde as notas já foram entregues. */
  private nextBeat = 0;

  constructor(
    private readonly notes: readonly MelodyNote[],
    private readonly loopBeats: number,
  ) {}

  /** Toca a partir de uma posição, no instante dado. */
  start(time: number, beat: number, level: number): void {
    this.sections = [{ time, beat, beatSeconds: beatSeconds(level) }];
    this.nextBeat = beat;
  }

  /** Posição em um instante, dentro da repetição. */
  positionAt(time: number): number {
    return this.beatAt(time) % this.loopBeats;
  }

  /**
   * Notas que começam até `until` e ainda não foram entregues. Uma mudança de nível vale do fim
   * do trecho já entregue em diante. As notas que já deviam ter começado em `now` são puladas.
   */
  take(now: number, until: number, level: number): ScheduledNote[] {
    const last = this.sections.at(-1);
    if (!last) {
      return [];
    }
    this.nextBeat = Math.max(this.nextBeat, this.beatAt(now));
    const wanted = beatSeconds(level);
    if (wanted !== last.beatSeconds) {
      const time = this.timeOf(this.nextBeat);
      this.sections.push({ time, beat: this.nextBeat, beatSeconds: wanted });
    }
    while (this.sections.length > 1 && this.sections[1].time <= now) {
      this.sections.shift();
    }
    const from = this.nextBeat;
    const to = Math.max(from, this.beatAt(until));
    this.nextBeat = to;

    const found: ScheduledNote[] = [];
    for (let loop = Math.floor(from / this.loopBeats); loop * this.loopBeats < to; loop++) {
      for (const note of this.notes) {
        const beat = loop * this.loopBeats + note.beat;
        if (beat >= from && beat < to) {
          found.push({ ...note, time: this.timeOf(beat), seconds: note.beats * wanted });
        }
      }
    }
    return found;
  }

  private beatAt(time: number): number {
    const section = findLast(this.sections, (candidate) => candidate.time <= time) ?? this.sections[0];
    // Antes do início, a música está parada na primeira posição.
    return section.beat + Math.max(0, time - section.time) / section.beatSeconds;
  }

  private timeOf(beat: number): number {
    const section = findLast(this.sections, (candidate) => candidate.beat <= beat) ?? this.sections[0];
    return section.time + (beat - section.beat) * section.beatSeconds;
  }
}

function findLast<T>(items: readonly T[], matches: (item: T) => boolean): T | undefined {
  return items.filter(matches).at(-1);
}
