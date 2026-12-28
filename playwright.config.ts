import { defineConfig } from '@playwright/test';

export default defineConfig({
  workers: 1,
  reporter: [['list']],
  outputDir: 'test-results',
  use: { channel: 'chromium', headless: true, launchOptions: { args: ['--mute-audio'] } },
  projects: [
    { name: 'browser', testDir: 'tests/browser' },
    { name: 'e2e', testDir: 'tests/e2e' },
  ],
});
