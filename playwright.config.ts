import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 240_000,
  expect: { timeout: 30_000 },
  workers: 1,
  webServer: { command: 'npm run build && npm run preview -- --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI /* locally an old server on :4173 would silently be tested: kill it first */, timeout: 300_000 },
  use: { baseURL: 'http://localhost:4173', locale: 'cs-CZ' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
