// Limites globais, somando todos os efeitos.

/** Partículas ao mesmo tempo na tela, contando as peças do fundo. */
export const MAX_PARTICLES = 150;
export const BACKDROP_PIECES = 10;
/** O que sobra para os efeitos, descontado o fundo. */
export const MAX_EFFECT_PARTICLES = MAX_PARTICLES - BACKDROP_PIECES;

export const MAX_FLASHES = 3;
export const FLASH_WINDOW_MS = 1000;

/** Quantas partículas entram e quantas das mais antigas precisam sair para dar lugar a elas. */
export function makeRoom(active: number, wanted: number): { added: number; removed: number } {
  const added = Math.min(wanted, MAX_EFFECT_PARTICLES);
  return { added, removed: Math.max(0, active + added - MAX_EFFECT_PARTICLES) };
}

/** Libera no máximo três clarões em qualquer intervalo de um segundo. */
export class FlashLimiter {
  private times: number[] = [];

  /** Registra e libera o clarão, ou devolve `false` se ele passaria do limite. */
  allow(time: number): boolean {
    this.times = this.times.filter((start) => time - start <= FLASH_WINDOW_MS);
    if (this.times.length >= MAX_FLASHES) {
      return false;
    }
    this.times.push(time);
    return true;
  }
}
