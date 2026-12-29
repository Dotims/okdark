import { defineConfig } from '@playwright/test';

export default defineConfig({
  workers: 1,
  reporter: [['list']],
  outputDir: 'test-results',
  use: { channel: 'chromium', headless: true, launchOptions: { args: ['--mute-audio'] } },
  projects: [
    { name: 'browser', testDir: 'tests/browser' },
    { name: 'gate', testDir: 'tests/gate', timeout: 600_000 },
    { name: 'bench', testDir: 'tests/bench' },
    { name: 'e2e', testDir: 'tests/e2e' },
  ],
});
