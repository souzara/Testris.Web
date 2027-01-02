/** Exclusiva do jogo, porque o endereço do site pode ser compartilhado com outros projetos. */
export const SOUND_KEY = 'testris.web:sound:v1';

export type VolumeName = 'effects' | 'music';

export interface SoundPreferences {
  readonly muted: boolean;
  /** Volumes de 0 a 100. */
  readonly effects: number;
  readonly music: number;
}

export const DEFAULT_SOUND: SoundPreferences = { muted: false, effects: 80, music: 40 };

/** Lê as escolhas salvas. Cada campo inválido volta ao seu padrão, sem descartar os outros. */
export function parseSound(text: string | null): SoundPreferences {
  let data: unknown;
  try {
    data = JSON.parse(text ?? '{}');
  } catch {
    return DEFAULT_SOUND;
  }
  const { muted, effects, music } = (
    typeof data === 'object' && data !== null ? data : {}
  ) as Record<string, unknown>;
  return {
    muted: typeof muted === 'boolean' ? muted : DEFAULT_SOUND.muted,
    effects: isVolume(effects) ? effects : DEFAULT_SOUND.effects,
    music: isVolume(music) ? music : DEFAULT_SOUND.music,
  };
}

function isVolume(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100;
}

/** Escolhas de som salvas no navegador ou, se ele não permitir, até a página ser fechada. */
export class SoundStore {
  private current: SoundPreferences = DEFAULT_SOUND;

  /** `getStorage` é uma função porque o próprio acesso ao armazenamento pode lançar erro. */
  constructor(private readonly getStorage: () => Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      this.current = parseSound(this.getStorage().getItem(SOUND_KEY));
    } catch {
      // Sem armazenamento, valem os padrões.
    }
  }

  get preferences(): SoundPreferences {
    return this.current;
  }

  update(change: Partial<SoundPreferences>): void {
    this.current = { ...this.current, ...change };
    try {
      this.getStorage().setItem(SOUND_KEY, JSON.stringify(this.current));
    } catch {
      // A escolha continua valendo na memória.
    }
  }
}
