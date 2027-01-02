import type { GameEvent } from '../rules/events';
import type { Play } from '../rules/game';

export type SoundName =
  | 'move'
  | 'rotate'
  | 'hold'
  | 'lock'
  | 'drop'
  | 'clear'
  | 'fourLines'
  | 'spin'
  | 'spinMini'
  | 'levelUp'
  | 'gameOver';

/** Escolhe os sons do que aconteceu na partida. */
export class CuePicker {
  private moved = false;

  /** Sons a tocar juntos. Vários movimentos até o próximo `endFrame` tocam um único som. */
  pick(events: readonly GameEvent[]): SoundName[] {
    const sounds: SoundName[] = [];
    for (const event of events) {
      switch (event.type) {
        case 'move':
          if (!this.moved) {
            sounds.push('move');
          }
          this.moved = true;
          break;
        case 'lock':
          sounds.push(event.dropped ? 'drop' : 'lock');
          break;
        case 'play':
          sounds.push(playSound(event.play));
          break;
        case 'rotate':
        case 'hold':
        case 'levelUp':
        case 'gameOver':
          sounds.push(event.type);
          break;
        case 'start':
          break;
      }
    }
    return sounds;
  }

  endFrame(): void {
    this.moved = false;
  }
}

/** As jogadas de destaque têm o próprio som, no lugar do comum de limpar linhas. */
function playSound({ spin, lines }: Pick<Play, 'spin' | 'lines'>): SoundName {
  if (spin !== 'none') {
    return spin === 'mini' ? 'spinMini' : 'spin';
  }
  return lines === 4 ? 'fourLines' : 'clear';
}
