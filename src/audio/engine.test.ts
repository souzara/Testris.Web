import { beforeEach, describe, expect, test } from 'vitest';
import { AudioEngine } from './engine';
import { DEFAULT_SOUND } from './preferences';

/** Parâmetro que guarda o último valor pedido. */
class FakeParam {
  value = 0;
  setValueAtTime(value: number) {
    this.value = value;
  }
  setTargetAtTime(value: number) {
    this.value = value;
  }
  linearRampToValueAtTime() {}
  exponentialRampToValueAtTime() {}
  cancelScheduledValues() {}
}

class FakeNode {
  readonly gain = new FakeParam();
  readonly frequency = new FakeParam();
  readonly threshold = new FakeParam();
  readonly ratio = new FakeParam();
  readonly attack = new FakeParam();
  output: FakeNode | undefined;
  startTime = Infinity;
  stopTime = Infinity;
  onended: (() => void) | null = null;
  connect(output: FakeNode) {
    this.output = output;
    return output;
  }
  disconnect() {}
  start(time: number) {
    this.startTime = time;
  }
  stop(time: number) {
    this.stopTime = time;
  }
}

class FakeContext {
  currentTime = 0;
  state = 'running';
  readonly sampleRate = 100;
  readonly destination = new FakeNode();
  readonly gains: FakeNode[] = [];
  readonly sources: FakeNode[] = [];
  createGain() {
    const node = new FakeNode();
    this.gains.push(node);
    return node;
  }
  createDynamicsCompressor = () => new FakeNode();
  createBiquadFilter = () => new FakeNode();
  createBuffer = () => ({ getChannelData: () => new Float32Array(100) });
  createOscillator = () => this.source();
  createBufferSource = () => this.source();
  resume = async () => void (this.state = 'running');

  /** Avança o relógio e termina o que já acabou. */
  advance(seconds: number) {
    this.currentTime += seconds;
    for (const source of this.sources) {
      if (source.stopTime <= this.currentTime) {
        source.onended?.();
        source.onended = null;
      }
    }
  }

  private source() {
    const node = new FakeNode();
    this.sources.push(node);
    return node;
  }
}

let context: FakeContext;
let audio: AudioEngine;
beforeEach(() => {
  context = new FakeContext();
  audio = new AudioEngine(() => context as unknown as AudioContext, DEFAULT_SOUND);
});

/** Depois da folga final, as saídas geral, de efeitos e de música, na ordem de criação. */
const outputs = () => context.gains.slice(1, 4);
const volumes = () => outputs().map(({ gain }) => gain.value);
/** Sons que passam por uma saída e ainda vão tocar ou estão tocando. */
function soundsIn(output: FakeNode): FakeNode[] {
  const reaches = (node?: FakeNode): boolean => node === output || (!!node && reaches(node.output));
  return context.sources.filter(
    (node) => reaches(node) && node.stopTime > node.startTime && node.stopTime > context.currentTime,
  );
}
const play = (seconds: number, level = 1) => {
  for (let time = 0; time < seconds; time += 0.016) {
    audio.update(level);
    context.advance(0.016);
  }
};

describe('liberação', () => {
  test('nada é criado nem toca antes da primeira interação', () => {
    let created = 0;
    audio = new AudioEngine(() => {
      created++;
      return context as unknown as AudioContext;
    }, DEFAULT_SOUND);
    audio.play(['drop']);
    audio.sample('effects');
    audio.update(1);
    expect(created).toBe(0);
    audio.unlock();
    audio.unlock();
    expect(created).toBe(1);
  });

  test('sem áudio no navegador, nenhuma chamada lança erro', () => {
    audio = new AudioEngine(() => {
      throw new Error('sem áudio');
    }, DEFAULT_SOUND);
    expect(() => {
      audio.unlock();
      audio.setPreferences({ ...DEFAULT_SOUND, muted: true });
      audio.playMusic();
      audio.play(['move']);
      audio.sample('music');
      audio.update(1);
      audio.pauseMusic();
    }).not.toThrow();
  });

  test('a amostra pedida antes da liberação toca quando o áudio começa', async () => {
    context.state = 'suspended';
    audio.sample('effects');
    audio.unlock();
    await Promise.resolve();
    await Promise.resolve();
    expect(soundsIn(outputs()[1]).length).toBeGreaterThan(0);
  });
});

describe('volumes', () => {
  test('cada volume muda só a sua saída, e zero não emite som', () => {
    audio.unlock();
    const [master, effects, music] = volumes();
    expect(master).toBe(1);
    expect(music).toBeLessThan(effects);
    audio.setPreferences({ ...DEFAULT_SOUND, music: 0 });
    expect(volumes()).toEqual([1, effects, 0]);
  });

  test('silenciar fecha a saída geral e mantém os volumes', () => {
    audio.unlock();
    const before = volumes();
    audio.setPreferences({ ...DEFAULT_SOUND, muted: true });
    expect(volumes()).toEqual([0, before[1], before[2]]);
    audio.sample('effects');
    audio.sample('music');
    expect(context.sources).toEqual([]);
  });

  test('a amostra usa a saída do volume ajustado, uma por vez', () => {
    audio.unlock();
    audio.sample('effects');
    const count = soundsIn(outputs()[1]).length;
    audio.sample('effects');
    expect(soundsIn(outputs()[1])).toHaveLength(count);
    context.advance(0.1);
    audio.sample('music');
    context.advance(0.1);
    expect(soundsIn(outputs()[1])).toEqual([]);
    expect(soundsIn(outputs()[2]).length).toBeGreaterThan(0);
    audio.playMusic();
    context.advance(0.1);
    expect(soundsIn(outputs()[2])).toEqual([]);
  });
});

test('há um limite de sons ao mesmo tempo, e os mais antigos saem', () => {
  audio.unlock();
  for (let i = 0; i < 30; i++) {
    audio.play(['lock']);
  }
  expect(context.sources).toHaveLength(30);
  context.advance(0.05);
  expect(soundsIn(outputs()[1])).toEqual(context.sources.slice(-8));
});

describe('música', () => {
  const firstPitches = (from: number, count: number) =>
    context.sources.slice(from, from + count).map(({ frequency }) => frequency.value);

  test('pausar cancela só a música e não corta os efeitos', () => {
    audio.unlock();
    audio.playMusic();
    play(3);
    audio.play(['gameOver']);
    const effects = soundsIn(outputs()[1]).length;
    audio.pauseMusic();
    context.advance(0.05);
    expect(soundsIn(outputs()[2])).toEqual([]);
    expect(soundsIn(outputs()[1])).toHaveLength(effects);
    const count = context.sources.length;
    play(2);
    expect(context.sources).toHaveLength(count);
  });

  test('silenciada, continua avançando, e uma nova partida a toca do início', () => {
    audio.unlock();
    audio.playMusic();
    play(1);
    const beginning = firstPitches(0, 4);
    const before = context.sources.length;
    audio.setPreferences({ ...DEFAULT_SOUND, muted: true });
    play(1);
    expect(context.sources.length).toBeGreaterThan(before);
    audio.setPreferences(DEFAULT_SOUND);
    audio.pauseMusic();
    audio.rewindMusic();
    const restart = context.sources.length;
    audio.playMusic();
    audio.update(1);
    expect(firstPitches(restart, 4)).toEqual(beginning);
  });
});
