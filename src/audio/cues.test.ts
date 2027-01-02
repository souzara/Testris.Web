import { describe, expect, test } from 'vitest';
import type { GameEvent } from '../rules/events';
import type { Play } from '../rules/game';
import type { Piece } from '../rules/pieces';
import { CuePicker } from './cues';
import { SOUNDS } from './sounds';

const piece: Piece = { type: 'T', rotation: '0', x: 3, y: 38 };
const lock = (dropped: boolean): GameEvent => ({ type: 'lock', piece, from: piece, dropped });
const play = (spin: Play['spin'], lines: number, combo = 0): GameEvent => ({
  type: 'play',
  play: { spin, lines, difficultBonus: false, repeated: false },
  rows: [],
  combo,
});
const pick = (...events: GameEvent[]) => new CuePicker().pick(events);

describe('som de cada acontecimento', () => {
  test('mover, girar, guardar, fixar e derrubar', () => {
    expect(pick({ type: 'move' })).toEqual(['move']);
    expect(pick({ type: 'rotate' })).toEqual(['rotate']);
    expect(pick({ type: 'hold' })).toEqual(['hold']);
    expect(pick(lock(false))).toEqual(['lock']);
    expect(pick(lock(true))).toEqual(['drop']);
  });

  test('começar não tem som, e sem acontecimento nada toca', () => {
    expect(pick({ type: 'start' })).toEqual([]);
    expect(pick()).toEqual([]);
  });

  test.each([
    ['none', 1, 'clear'],
    ['none', 2, 'clear'],
    ['none', 3, 'clear'],
    ['none', 4, 'fourLines'],
    ['mini', 0, 'spinMini'],
    ['mini', 1, 'spinMini'],
    ['mini', 2, 'spinMini'],
    ['full', 0, 'spin'],
    ['full', 1, 'spin'],
    ['full', 2, 'spin'],
    ['full', 3, 'spin'],
  ] as const)('T-Spin %s com %i linhas toca %s junto com o de derrubar ou fixar', (spin, lines, sound) => {
    expect(pick(lock(true), play(spin, lines))).toEqual(['drop', sound]);
    expect(pick(lock(false), play(spin, lines))).toEqual(['lock', sound]);
  });

  test('nível e fim de jogo tocam junto com a jogada, e o combo não tem som', () => {
    expect(pick(lock(true), play('none', 4, 5), { type: 'levelUp', level: 2 })).toEqual(['drop', 'fourLines', 'levelUp']);
    expect(pick(lock(false), { type: 'gameOver' })).toEqual(['lock', 'gameOver']);
  });

  test('cada som é diferente dos demais', () => {
    const sounds = Object.values(SOUNDS).map((tones) => JSON.stringify(tones));
    expect(new Set(sounds).size).toBe(sounds.length);
  });
});

test('vários movimentos no mesmo quadro tocam um único som, mesmo em chamadas separadas', () => {
  const cues = new CuePicker();
  expect(cues.pick([{ type: 'move' }, { type: 'move' }, { type: 'rotate' }])).toEqual(['move', 'rotate']);
  expect(cues.pick([{ type: 'move' }])).toEqual([]);
  cues.endFrame();
  expect(cues.pick([{ type: 'move' }])).toEqual(['move']);
});
