import { defineConfig, devices } from '@playwright/test';

const HOST = '127.0.0.1';
const PORT = 4317;
const URL = `http://${HOST}:${PORT}`;

export default defineConfig({
  testDir: 'e2e',
  use: {
    baseURL: URL,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 600 } },
    },
  ],
  // Servidor próprio, para nunca testar outra cópia do projeto que já esteja aberta.
  webServer: {
    command: `npm run dev -- --host ${HOST} --port ${PORT} --strictPort`,
    url: URL,
    reuseExistingServer: false,
  },
});
