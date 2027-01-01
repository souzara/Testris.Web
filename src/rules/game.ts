// Regras do jogo: este módulo não pode depender do desenho, do Canvas nem da página.

export interface GameState {
  readonly status: 'ready';
}

export function createGame(): GameState {
  return { status: 'ready' };
}
