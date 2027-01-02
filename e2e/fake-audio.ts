import type { Page } from '@playwright/test';
import type { SoundName } from '../src/audio/cues';
import { SOUNDS } from '../src/audio/sounds';

/** Uma nota que o jogo mandou tocar. Tempos em segundos, no relógio da página. */
export interface Note {
  wave: string;
  from: number;
  to: number;
  time: number;
  end: number;
  output: 'effects' | 'music';
}

interface Recorded {
  notes: Note[];
  contexts: number;
  /** Volume atual de cada saída. */
  volumes: { master: number; effects: number; music: number };
}

/** Troca o áudio do navegador por um que só registra, no relógio controlado da página. */
export async function recordAudio(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const now = () => performance.now() / 1000;
    const recorded = {
      notes: [] as object[],
      contexts: 0,
      get volumes() {
        // Ordem em que o jogo cria as saídas: folga do limitador, geral, efeitos e música.
        const [, master, effects, music] = gains.map(({ gain }) => gain.value);
        return { master, effects, music };
      },
    };
    const gains: { gain: { value: number } }[] = [];

    class Param {
      first: number | undefined;
      value = 1;
      private set(value: number) {
        this.first ??= value;
        this.value = value;
      }
      setValueAtTime(value: number) {
        this.set(value);
      }
      setTargetAtTime(value: number) {
        this.set(value);
      }
      linearRampToValueAtTime(value: number) {
        this.set(value);
      }
      exponentialRampToValueAtTime(value: number) {
        this.set(value);
      }
      cancelScheduledValues() {}
    }

    class Node {
      gain = new Param();
      frequency = new Param();
      threshold = new Param();
      ratio = new Param();
      attack = new Param();
      next: Node | undefined;
      type = '';
      onended = () => {};
      private note: { end: number } | undefined;
      connect(next: Node) {
        this.next = next;
        return next;
      }
      disconnect() {}
      start(time: number) {
        let output: Node | undefined = this;
        while (output && output !== gains[2] && output !== gains[3]) output = output.next;
        const noise = this.type === '';
        const { first, value } = noise ? this.next!.frequency : this.frequency;
        this.note = {
          wave: noise ? 'noise' : this.type,
          from: first,
          to: value,
          time,
          end: Infinity,
          output: output === gains[3] ? 'music' : 'effects',
        } as never;
        recorded.notes.push(this.note!);
      }
      stop(time: number) {
        this.note!.end = time;
        setTimeout(() => this.onended(), Math.max(0, time - now()) * 1000);
      }
    }

    class FakeAudioContext {
      state = 'suspended';
      sampleRate = 100;
      destination = new Node();
      constructor() {
        recorded.contexts++;
      }
      get currentTime() {
        return now();
      }
      async resume() {
        this.state = 'running';
      }
      createGain() {
        const node = new Node();
        gains.push(node);
        return node;
      }
      createDynamicsCompressor = () => new Node();
      createBufferSource = () => new Node();
      createBiquadFilter = () => new Node();
      createOscillator = () => new Node();
      createBuffer = (_: number, length: number) => {
        const data = new Float32Array(length);
        return { getChannelData: () => data };
      };
    }
    Object.assign(window, { AudioContext: FakeAudioContext, recordedAudio: recorded });
  });
}

export function recordedAudio(page: Page): Promise<Recorded> {
  return page.evaluate(() => {
    const { notes, contexts, volumes } = (window as unknown as { recordedAudio: Recorded }).recordedAudio;
    return { notes, contexts, volumes };
  });
}

/** Notas da música que chegaram a tocar: as canceladas na pausa não contam. */
export async function musicNotes(page: Page): Promise<Note[]> {
  const { notes } = await recordedAudio(page);
  return notes.filter(({ output, time, end }) => output === 'music' && end > time);
}

/** Efeitos sonoros desde a última chamada, pelo nome, e esquece tudo o que foi registrado. */
export async function takeSounds(page: Page): Promise<SoundName[]> {
  const { notes } = await recordedAudio(page);
  await page.evaluate(() => {
    (window as unknown as { recordedAudio: Recorded }).recordedAudio.notes.length = 0;
  });
  // A primeira nota de cada som é diferente das demais.
  return notes.flatMap(({ output, wave, from, to }) =>
    (Object.keys(SOUNDS) as SoundName[]).filter((name) => {
      const [first] = SOUNDS[name];
      return output === 'effects' && first.wave === wave && first.from === from && first.to === to;
    }),
  );
}
