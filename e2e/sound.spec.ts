import { expect, test, type Page } from '@playwright/test';
import { LOOP_BEATS, MELODY } from '../src/audio/melody';
import { beatSeconds } from '../src/audio/sequencer';
import { musicNotes, recordAudio, recordedAudio, takeSounds, type Note } from './fake-audio';
import {
  blocks,
  expectPlaying,
  gameOver,
  leaveWindow,
  loseGame,
  openDemo,
  openGame,
  paused,
  play,
  pressTimes,
  ready,
  returnToWindow,
  setTabHidden,
  startGame,
} from './game-page';

const SOUND_KEY = 'testris.web:sound:v1';
const effects = (screen: ReturnType<typeof ready>) => screen.getByRole('slider', { name: /Efeitos/ });
const music = (screen: ReturnType<typeof ready>) => screen.getByRole('slider', { name: /Música/ });
const mute = (screen: ReturnType<typeof ready>) => screen.getByRole('button', { name: /Som/ });
const quickMute = (page: Page) => page.locator('#quick-mute');
const output = (page: Page) => recordedAudio(page).then(({ volumes }) => volumes);

const SCORE = [...MELODY].sort((a, b) => a.beat - b.beat || a.from - b.from);
/** O último dígito das frequências varia entre o Node e o navegador. */
const pitches = (notes: readonly { from: number }[]) => notes.map(({ from }) => from.toFixed(3));
const sorted = (notes: Note[]) =>
  [...notes].sort((a, b) => Math.round((a.time - b.time) * 1e4) || a.from - b.from);

/** Confere que as notas seguem a melodia, sem falta nem sobra, a partir de um tempo musical. */
function expectMelody(notes: Note[], start: number, beat: number, level: number): void {
  const seconds = beatSeconds(level);
  const first = SCORE.findIndex((note) => note.beat >= beat - 1e-6);
  const wanted = notes.map((_, i) => {
    const index = first + i;
    const note = SCORE[index % SCORE.length];
    const position = note.beat + Math.floor(index / SCORE.length) * LOOP_BEATS;
    return { from: note.from, time: start + (position - beat) * seconds };
  });
  expect(pitches(notes)).toEqual(pitches(wanted));
  const errors = notes.map(({ time }, i) => Math.abs(time - wanted[i].time));
  expect(Math.max(...errors)).toBeLessThan(0.001);
}

test.beforeEach(({ page }) => recordAudio(page));

test.describe('efeitos sonoros', () => {
  test('cada ação tem seu som, e a que não acontece não tem', async ({ page }) => {
    await startGame(page, 'OTIJZSL');
    await takeSounds(page);
    for (const [moves, expected] of [
      ['<', ['move']],
      ['^', ['rotate']],
      ['c', ['hold']],
      ['c', []],
      ['_', ['drop']],
    ] as const) {
      await play(page, moves);
      expect(await takeSounds(page), moves).toEqual(expected);
      await page.clock.runFor(32);
    }
    await pressTimes(page, 'ArrowLeft', 9);
    await page.clock.runFor(32);
    await takeSounds(page);
    await play(page, '<');
    expect(await takeSounds(page), 'contra a parede').toEqual([]);

    // A queda, normal ou acelerada, não tem som. Fixar sem derrubar tem o seu.
    await page.clock.runFor(1500);
    await play(page, 'v10');
    expect(await takeSounds(page), 'queda').toEqual([]);
    await play(page, 'v12');
    await page.clock.runFor(600);
    expect(await takeSounds(page), 'fixar').toEqual(['lock']);
  });

  test('vários movimentos no mesmo quadro tocam um único som', async ({ page }) => {
    await startGame(page);
    await takeSounds(page);
    await play(page, '<3');
    expect(await takeSounds(page)).toEqual(['move']);
    await page.clock.runFor(16);
    await play(page, '>');
    expect(await takeSounds(page)).toEqual(['move']);
  });

  for (const [situation, expected] of [
    ['simples', ['drop', 'clear']],
    ['tripla', ['drop', 'clear']],
    ['quatro', ['drop', 'fourLines']],
    ['mini', ['drop', 'spinMini']],
    ['mini-simples', ['drop', 'spinMini']],
    ['t-spin', ['drop', 'spin']],
    ['t-spin-tripla', ['drop', 'spin']],
    ['combo-5', ['drop', 'clear']],
    ['nivel', ['drop', 'clear', 'levelUp']],
    ['tudo', ['drop', 'fourLines', 'levelUp']],
  ] as const) {
    test(`${situation} toca ${expected.join(' + ')}`, async ({ page }) => {
      await openDemo(page, situation);
      await takeSounds(page);
      await page.keyboard.press('Space');
      expect(await takeSounds(page)).toEqual(expected);
    });
  }

  test('perder toca junto com derrubar', async ({ page }) => {
    await startGame(page);
    let last: string[] = [];
    while (!(await gameOver(page).isVisible())) {
      await takeSounds(page);
      await page.keyboard.press('Space');
      last = await takeSounds(page);
    }
    expect(last).toEqual(['drop', 'gameOver']);
  });

  test('nenhum som toca antes da primeira interação', async ({ page }) => {
    await openGame(page);
    await page.clock.runFor(3000);
    expect(await recordedAudio(page)).toMatchObject({ contexts: 0, notes: [] });
  });
});

for (const [name, block] of [
  ['ausente', () => Reflect.deleteProperty(window, 'AudioContext')],
  [
    'recusado',
    () => {
      window.AudioContext = class {
        constructor() {
          throw new DOMException('recusado', 'NotSupportedError');
        }
      } as never;
    },
  ],
  [
    'bloqueado',
    () => {
      AudioContext.prototype.resume = () => Promise.reject(new DOMException('bloqueado', 'NotAllowedError'));
    },
  ],
] as const) {
  test(`com o áudio ${name}, o jogo funciona sem erro`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.addInitScript(block);
    await startGame(page);
    await play(page, '<^c_');
    await page.keyboard.press('p');
    await effects(paused(page)).press('ArrowLeft');
    await page.keyboard.press('p');
    await expectPlaying(page);
    await loseGame(page);
    await page.clock.runFor(1000);
    expect(errors).toEqual([]);
  });
}

test.describe('música', () => {
  test('repete sem silêncio nem salto na emenda', async ({ page }) => {
    await startGame(page);
    await page.clock.runFor(1000 * (LOOP_BEATS + 8) * beatSeconds(1));
    const notes = sorted(await musicNotes(page));
    expect(notes.length).toBeGreaterThan(SCORE.length + 5);
    expectMelody(notes, notes[0].time, 0, 1);
  });

  test('acelera ao subir de nível, sem recomeçar', async ({ page }) => {
    await openDemo(page, 'nivel');
    await page.clock.runFor(2000);
    await page.keyboard.press('Space');
    await page.clock.runFor(4000);
    const notes = sorted(await musicNotes(page));
    expect(pitches(notes)).toEqual(pitches(SCORE.slice(0, notes.length)));
    const pace = (first: number, last: number) =>
      (notes[last].time - notes[first].time) / (SCORE[last].beat - SCORE[first].beat);
    const last = notes.length - 1;
    expect(pace(0, 8)).toBeCloseTo(beatSeconds(1), 4);
    expect(pace(last - 8, last)).toBeCloseTo(beatSeconds(2), 4);
  });

  for (const [name, leave, comeBack] of [
    ['manual', (page: Page) => page.keyboard.press('p'), async () => {}],
    ['ao trocar de janela', leaveWindow, returnToWindow],
    ['ao trocar de aba', (page: Page) => setTabHidden(page, true), (page: Page) => setTabHidden(page, false)],
  ] as const) {
    test(`para na pausa ${name} e volta do mesmo ponto só ao continuar`, async ({ page }) => {
      await startGame(page);
      await page.clock.runFor(3000);
      const before = sorted(await musicNotes(page));
      const now = () => page.evaluate(() => performance.now() / 1000);
      const stopped = await now();
      await leave(page);
      await comeBack(page);
      await page.clock.runFor(5000);
      // A música some em 30 ms, para não estalar.
      const heard = (await musicNotes(page)).filter(({ time }) => time > stopped + 0.03);
      expect(heard).toEqual([]);

      await page.keyboard.press('p');
      const resumed = await now();
      await page.clock.runFor(3000);
      const after = sorted((await musicNotes(page)).filter(({ time }) => time >= resumed));
      // A música volta a partir de um quadro, com uma folga curta.
      const beat = (stopped - before[0].time) / beatSeconds(1);
      const next = SCORE.find((note) => note.beat >= beat)!;
      const start = after[0].time - (next.beat - beat) * beatSeconds(1);
      expect(start - resumed).toBeGreaterThanOrEqual(0);
      expect(start - resumed).toBeLessThan(0.1);
      expectMelody(after, start, beat, 1);
    });
  }

  test('para no fim de jogo, e cada nova partida a toca do início', async ({ page }) => {
    await startGame(page);
    const expectFromStart = async () => {
      await takeSounds(page);
      await page.clock.runFor(2500);
      const notes = sorted(await musicNotes(page));
      expect(notes.length).toBeGreaterThan(5);
      expectMelody(notes, notes[0].time, 0, 1);
    };
    await expectFromStart();
    await page.keyboard.press('p');
    await page.keyboard.press('r');
    await expectFromStart();
    await loseGame(page);
    await takeSounds(page);
    await page.clock.runFor(3000);
    expect(await musicNotes(page)).toEqual([]);
    await page.keyboard.press('Enter');
    await expectFromStart();
  });

  test('silenciada ou em zero, avança sem som e não recomeça ao religar', async ({ page }) => {
    await startGame(page);
    await page.clock.runFor(1000);
    await quickMute(page).click();
    expect((await output(page)).master).toBe(0);
    await page.clock.runFor(2000);
    await quickMute(page).click();
    expect((await output(page)).master).toBe(1);
    await page.clock.runFor(1000);
    const notes = sorted(await musicNotes(page));
    expectMelody(notes, notes[0].time, 0, 1);

    await page.keyboard.press('p');
    await music(paused(page)).press('Home');
    await page.keyboard.press('p');
    await takeSounds(page);
    await page.clock.runFor(2000);
    expect((await output(page)).music).toBe(0);
    expect((await musicNotes(page)).length).toBeGreaterThan(5);
    await page.keyboard.press('p');
    await music(paused(page)).press('End');
    await page.keyboard.press('p');
    await takeSounds(page);
    await page.clock.runFor(1000);
    expect((await output(page)).music).toBe(1);
    const resumed = sorted(await musicNotes(page));
    expect(pitches(resumed.slice(0, 5))).not.toEqual(pitches(SCORE.slice(0, 5)));
  });
});

test.describe('controles de som', () => {
  const screens: [string, (page: Page) => ReturnType<typeof ready>, (page: Page) => Promise<void>][] = [
    ['início', ready, (page) => openGame(page, 'T')],
    [
      'pausa',
      paused,
      async (page) => {
        await startGame(page, 'T');
        await page.keyboard.press('p');
      },
    ],
  ];

  for (const [name, screenOf, open] of screens) {
    test(`${name}: o teclado ajusta só o controle em foco, com amostra`, async ({ page }) => {
      await open(page);
      const screen = screenOf(page);
      const pieces = await blocks(page);
      await expect(effects(screen)).toHaveValue('80');
      await expect(music(screen)).toHaveValue('40');
      await expect(mute(screen)).toHaveAccessibleName('Som ligado');

      // A primeira tecla também libera o áudio.
      await effects(screen).focus();
      await takeSounds(page).catch(() => []);
      await page.keyboard.press('ArrowRight');
      await expect(effects(screen)).toHaveValue('85');
      await expect(effects(screen)).toHaveAttribute('aria-valuetext', '85%');
      await expect(screen.locator('.volume').first()).toContainText('85%');
      await expect(music(screen)).toHaveValue('40');
      await expect.poll(async () => (await recordedAudio(page)).notes.length).toBeGreaterThan(0);
      expect(await takeSounds(page)).toEqual(['clear']);
      const loud = await output(page);
      expect(loud.effects).toBeGreaterThan(loud.music);

      await page.clock.runFor(1000);
      await music(screen).focus();
      await page.keyboard.press('ArrowDown');
      await expect(music(screen)).toHaveValue('35');
      expect((await musicNotes(page)).length).toBeGreaterThan(0);
      expect((await output(page)).effects).toBe(loud.effects);
      expect((await output(page)).music).toBeLessThan(loud.music);

      for (const key of ['Space', 'Enter']) {
        await mute(screen).focus();
        await page.keyboard.press(key);
        await expect(mute(screen)).toHaveAccessibleName('Som silenciado');
        await expect(mute(screen)).toHaveAttribute('aria-pressed', 'false');
        expect((await output(page)).master).toBe(0);
        await page.keyboard.press(key);
        await expect(mute(screen)).toHaveAccessibleName('Som ligado');
      }
      await expect(screen).toBeVisible();
      expect(await blocks(page)).toEqual(pieces);
    });
  }

  test('silenciado, os volumes mudam sem amostra e sem religar o som', async ({ page }) => {
    await openGame(page);
    const screen = ready(page);
    await mute(screen).click();
    await takeSounds(page);
    await effects(screen).press('ArrowLeft');
    await music(screen).press('ArrowLeft');
    await expect(effects(screen)).toHaveValue('75');
    await expect(music(screen)).toHaveValue('35');
    await expect(screen.locator('output')).toHaveText(['75%', '35%']);
    await expect(mute(screen)).toHaveAccessibleName('Som silenciado');
    expect(await recordedAudio(page)).toMatchObject({ notes: [], volumes: { master: 0 } });
  });

  test('o mouse ajusta os volumes, e em zero não há som', async ({ page }) => {
    await openGame(page);
    const slider = effects(ready(page));
    const { x, y, width, height } = (await slider.boundingBox())!;
    await page.mouse.click(x + width / 2, y + height - 12);
    await expect(slider).toHaveValue('50');
    await expect.poll(() => takeSounds(page)).toEqual(['clear']);
    await page.clock.runFor(1000);
    await page.mouse.click(x + 1, y + height - 12);
    await expect(slider).toHaveValue('0');
    expect(await takeSounds(page)).toEqual([]);
    expect(await output(page)).toMatchObject({ master: 1, effects: 0 });
    expect((await output(page)).music).toBeGreaterThan(0);
    await expect(mute(ready(page))).toHaveAccessibleName('Som ligado');
  });

  for (const key of ['p', 'Escape']) {
    for (const control of [effects, mute]) {
      test(`${key} continua com o foco em ${control === mute ? 'silenciar' : 'um volume'}`, async ({ page }) => {
        await startGame(page, 'T');
        const before = await blocks(page);
        await page.keyboard.press('p');
        await control(paused(page)).focus();
        await page.keyboard.press(key);
        await expectPlaying(page);
        await page.keyboard.press('ArrowLeft');
        expect(await blocks(page)).not.toEqual(before);
        await page.keyboard.press('Space');
        expect((await blocks(page)).length).toBeGreaterThan(before.length);
        expect((await output(page)).master).toBe(1);
      });
    }
  }

  test('ao iniciar com um volume em foco, as setas voltam a mover a peça', async ({ page }) => {
    await openGame(page, 'T');
    await effects(ready(page)).focus();
    await page.keyboard.press('Enter');
    await expectPlaying(page);
    const before = await blocks(page);
    await page.keyboard.press('ArrowLeft');
    expect(await blocks(page)).not.toEqual(before);
    await page.keyboard.press('p');
    await expect(effects(paused(page))).toHaveValue('80');
  });

  test('silenciar durante a partida não pausa nem mexe na peça, e Espaço continua do jogo', async ({ page }) => {
    await startGame(page, 'T');
    const before = await blocks(page);
    await quickMute(page).click();
    await expect(quickMute(page)).toHaveText('Mudo');
    await expectPlaying(page);
    expect(await blocks(page)).toEqual(before);
    await page.keyboard.press('Space');
    await expect(quickMute(page)).toHaveText('Mudo');
    expect((await blocks(page)).length).toBeGreaterThan(before.length);
  });

  test('todos têm foco visível', async ({ page }) => {
    await openGame(page);
    await page.keyboard.press('Tab');
    for (const control of [mute, effects, music]) {
      await page.keyboard.press('Tab');
      await expect(control(ready(page))).toBeFocused();
      await expect(control(ready(page))).toHaveCSS('outline', /solid 3px|3px solid/);
    }
  });

  test('as escolhas continuam ao recarregar, e campos inválidos voltam ao padrão', async ({ page }) => {
    await openGame(page);
    const expectSound = async (name: string, volumes: string[]) => {
      await expect(mute(ready(page))).toHaveAccessibleName(name);
      await expect(ready(page).locator('output')).toHaveText(volumes);
    };
    await mute(ready(page)).click();
    await effects(ready(page)).press('ArrowLeft');
    await music(ready(page)).press('ArrowRight');
    await page.reload();
    await expectSound('Som silenciado', ['75%', '45%']);
    for (const [saved, name, volumes] of [
      ['{quebrado', 'Som ligado', ['80%', '40%']],
      ['{"muted":true,"effects":500,"music":10}', 'Som silenciado', ['80%', '10%']],
    ] as const) {
      await page.evaluate(([key, value]) => localStorage.setItem(key, value), [SOUND_KEY, saved]);
      await page.reload();
      await expectSound(name, [...volumes]);
    }
  });

  test('com o armazenamento bloqueado, as escolhas valem até fechar', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() =>
      Object.defineProperty(window, 'localStorage', {
        get: () => {
          throw new DOMException('bloqueado', 'SecurityError');
        },
      }),
    );
    await openGame(page);
    await effects(ready(page)).press('ArrowLeft');
    await page.keyboard.press('Enter');
    await page.keyboard.press('p');
    await expect(effects(paused(page))).toHaveValue('75');
    expect(errors).toEqual([]);
  });
});
