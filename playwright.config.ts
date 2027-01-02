import { defineConfig, devices } from '@playwright/test';

const HOST = '127.0.0.1';
const PORT = 4317;
const URL = `http://${HOST}:${PORT}`;
/** Testes do celular com toque. Os demais são do computador, com teclado e mouse. */
const PHONE_TESTS = /phone-.+\.spec\.ts/;

export default defineConfig({
  testDir: 'e2e',
  use: {
    baseURL: URL,
    // Sem animações: os testes das regras leem o tabuleiro logo após cada comando. Os testes dos
    // efeitos ligam o movimento normal.
    contextOptions: { reducedMotion: 'reduce' },
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: PHONE_TESTS,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 600 } },
    },
    {
      name: 'phone',
      testMatch: PHONE_TESTS,
      use: { ...devices['Pixel 7'], viewport: { width: 360, height: 640 }, deviceScaleFactor: 2 },
    },
  ],
  // Servidor próprio, para nunca testar outra cópia do projeto que já esteja aberta.
  webServer: {
    command: `npm run dev -- --host ${HOST} --port ${PORT} --strictPort`,
    url: URL,
    reuseExistingServer: false,
  },
});
