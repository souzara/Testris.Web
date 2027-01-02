import { seededRandom } from '../effects/random';
import type { SoundName } from './cues';
import { LOOP_BEATS, MELODY, SAMPLE_BEATS } from './melody';
import type { SoundPreferences, VolumeName } from './preferences';
import { beatSeconds, Sequencer } from './sequencer';
import { EFFECTS_SAMPLE, SOUNDS, type Tone } from './sounds';

/** Antecedência das notas da música, para um quadro atrasado não abrir um silêncio. */
const LOOKAHEAD_S = 0.2;
const START_DELAY_S = 0.05;
/** Constante de tempo das mudanças de volume, curta e sem estalos. */
const RAMP_S = 0.015;
const ATTACK_S = 0.004;
const MAX_SOUNDS = 8;
/** Folga depois do limitador, para os ataques somados não distorcerem. */
const HEADROOM = 0.5;

/** Saídas do contexto. Todas passam pela geral, que silencia tudo. */
interface Outputs {
  readonly context: AudioContext;
  readonly master: GainNode;
  readonly effects: GainNode;
  readonly music: GainNode;
  readonly noise: AudioBuffer;
}

/** Sons agendados juntos, que podem ser interrompidos juntos. */
interface Group {
  readonly output: GainNode;
  readonly sources: Set<AudioScheduledSourceNode>;
}

/**
 * Toca os efeitos e a música com Web Audio. O contexto só é criado em uma interação do jogador e,
 * se o navegador não permitir áudio, o jogo segue sem som.
 */
export class AudioEngine {
  private outputs: Outputs | undefined;
  private failed = false;
  private readonly sequencer = new Sequencer(MELODY, LOOP_BEATS);
  private musicGroup: Group | undefined;
  private musicWanted = false;
  /** Posição da música parada, em tempos musicais. */
  private musicBeat = 0;
  private sounds: Group[] = [];
  private sampleGroup: Group | undefined;
  private sampleName: VolumeName | undefined;
  private pendingSample: VolumeName | undefined;

  constructor(
    private readonly createContext: () => AudioContext,
    private preferences: SoundPreferences,
  ) {}

  /** Libera o áudio. Deve ser chamado dentro de um clique, fim de toque ou tecla. */
  unlock(): void {
    this.attempt(() => {
      this.outputs ??= this.connect(this.createContext());
      const { context } = this.outputs;
      if (context.state !== 'running') {
        context.resume().then(
          () => this.playPendingSample(),
          () => {},
        );
      }
    });
  }

  /** Aplica o estado silenciado e os volumes, sem parar a música. */
  setPreferences(preferences: SoundPreferences): void {
    this.preferences = preferences;
    this.attempt(() => {
      if (this.outputs) {
        const { master, effects, music, context } = this.outputs;
        ramp(master.gain, preferences.muted ? 0 : 1, context.currentTime);
        ramp(effects.gain, volumeGain(preferences.effects), context.currentTime);
        ramp(music.gain, volumeGain(preferences.music), context.currentTime);
      }
    });
  }

  play(names: readonly SoundName[]): void {
    this.attempt(() => {
      const { outputs } = this;
      // Um som pedido com o áudio parado sairia atrasado, junto com os seguintes.
      if (!outputs || outputs.context.state !== 'running') {
        return;
      }
      for (const name of names) {
        this.sounds = this.sounds.filter(({ sources }) => sources.size > 0);
        if (this.sounds.length >= MAX_SOUNDS) {
          stop(this.sounds.shift()!, outputs.context.currentTime);
        }
        this.sounds.push(playTones(outputs, outputs.effects, SOUNDS[name]));
      }
    });
  }

  /** Amostra curta do volume ajustado, uma por vez. A que já toca acompanha o novo volume. */
  sample(name: VolumeName): void {
    this.attempt(() => {
      if (this.preferences.muted || this.preferences[name] === 0) {
        return;
      }
      const { outputs } = this;
      if (outputs?.context.state !== 'running') {
        this.pendingSample = name;
        return;
      }
      if (this.sampleName === name && this.sampleGroup?.sources.size) {
        return;
      }
      this.stopSample();
      const tones = name === 'effects' ? SOUNDS[EFFECTS_SAMPLE] : musicSample();
      this.sampleGroup = playTones(outputs, outputs[name], tones);
      this.sampleName = name;
    });
  }

  /** Volta a música ao início. Ela só toca depois de `playMusic`. */
  rewindMusic(): void {
    this.pauseMusic();
    this.musicBeat = 0;
  }

  /** Toca a música de onde parou. */
  playMusic(): void {
    this.musicWanted = true;
    this.attempt(() => this.stopSample());
  }

  /** Para a música e guarda a posição, sem cortar os efeitos sonoros. */
  pauseMusic(): void {
    this.musicWanted = false;
    this.attempt(() => {
      if (this.musicGroup && this.outputs) {
        const { currentTime } = this.outputs.context;
        this.musicBeat = this.sequencer.positionAt(currentTime);
        stop(this.musicGroup, currentTime);
        this.musicGroup = undefined;
      }
    });
  }

  /** Agenda as próximas notas da música, no ritmo do nível. Deve ser chamado a cada quadro. */
  update(level: number): void {
    this.attempt(() => {
      const { outputs } = this;
      if (!this.musicWanted || !outputs) {
        return;
      }
      const { currentTime } = outputs.context;
      if (!this.musicGroup) {
        this.sequencer.start(currentTime + START_DELAY_S, this.musicBeat, level);
        this.musicGroup = createGroup(outputs, outputs.music);
      }
      for (const note of this.sequencer.take(currentTime, currentTime + LOOKAHEAD_S, level)) {
        playTone(outputs, this.musicGroup, { ...note, duration: note.seconds }, note.time);
      }
    });
  }

  private connect(context: AudioContext): Outputs {
    const { muted, effects, music } = this.preferences;
    const gain = (value: number, output: AudioNode) => {
      const node = context.createGain();
      node.gain.value = value;
      node.connect(output);
      return node;
    };
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.001;
    limiter.connect(gain(HEADROOM, context.destination));
    const master = gain(muted ? 0 : 1, limiter);
    return {
      context,
      master,
      effects: gain(volumeGain(effects), master),
      music: gain(volumeGain(music), master),
      noise: createNoise(context),
    };
  }

  private playPendingSample(): void {
    const name = this.pendingSample;
    this.pendingSample = undefined;
    // Se a partida já começou, a amostra perdeu o sentido.
    if (name && !this.musicWanted) {
      this.sample(name);
    }
  }

  private stopSample(): void {
    this.pendingSample = undefined;
    if (this.sampleGroup && this.outputs) {
      stop(this.sampleGroup, this.outputs.context.currentTime);
    }
    this.sampleGroup = undefined;
  }

  /** Qualquer falha do áudio o desliga, sem afetar o jogo. */
  private attempt(action: () => void): void {
    if (this.failed) {
      return;
    }
    try {
      action();
    } catch {
      this.failed = true;
    }
  }
}

/** Curva que deixa o controle mais gradual ao ouvido que a proporção direta. */
function volumeGain(volume: number): number {
  return (volume / 100) ** 1.4;
}

function ramp(param: AudioParam, value: number, now: number): void {
  param.cancelScheduledValues(now);
  param.setTargetAtTime(value, now, RAMP_S);
  // Termina exatamente no valor: em zero, não sobra som.
  param.setValueAtTime(value, now + 8 * RAMP_S);
}

function createNoise(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const random = seededRandom(11);
  buffer.getChannelData(0).forEach((_, i, samples) => (samples[i] = random() * 2 - 1));
  return buffer;
}

function createGroup({ context }: Outputs, destination: AudioNode): Group {
  const output = context.createGain();
  output.connect(destination);
  return { output, sources: new Set() };
}

function playTones(outputs: Outputs, destination: AudioNode, tones: readonly Tone[]): Group {
  const group = createGroup(outputs, destination);
  for (const tone of tones) {
    playTone(outputs, group, tone, outputs.context.currentTime + tone.at);
  }
  return group;
}

function playTone(
  { context, noise }: Outputs,
  { output, sources }: Group,
  { wave, from, to, gain, duration }: Omit<Tone, 'at'>,
  time: number,
): void {
  const end = time + duration;
  const envelope = context.createGain();
  envelope.gain.setValueAtTime(0, time);
  envelope.gain.linearRampToValueAtTime(gain, time + ATTACK_S);
  envelope.gain.linearRampToValueAtTime(gain * 0.5, time + duration * 0.6);
  envelope.gain.linearRampToValueAtTime(0, end);
  envelope.connect(output);

  const slide = (param: AudioParam) => {
    param.setValueAtTime(from, time);
    if (to !== from) {
      param.exponentialRampToValueAtTime(to, end);
    }
  };
  let source: AudioScheduledSourceNode;
  if (wave === 'noise') {
    const buffer = context.createBufferSource();
    buffer.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    slide(filter.frequency);
    buffer.connect(filter).connect(envelope);
    source = buffer;
  } else {
    const oscillator = context.createOscillator();
    oscillator.type = wave;
    slide(oscillator.frequency);
    oscillator.connect(envelope);
    source = oscillator;
  }
  sources.add(source);
  source.onended = () => {
    sources.delete(source);
    envelope.disconnect();
  };
  source.start(time);
  source.stop(end);
}

/** Interrompe um grupo sem estalo. O que ainda não começou nem chega a tocar. */
function stop({ output, sources }: Group, now: number): void {
  output.gain.setTargetAtTime(0, now, RAMP_S / 3);
  for (const source of sources) {
    source.stop(now + 2 * RAMP_S);
  }
}

/** Começo da música, no ritmo do nível 1. */
function musicSample(): Tone[] {
  const seconds = beatSeconds(1);
  return MELODY.filter(({ beat }) => beat < SAMPLE_BEATS).map(({ beat, beats, ...tone }) => ({
    ...tone,
    at: beat * seconds,
    duration: beats * seconds,
  }));
}
