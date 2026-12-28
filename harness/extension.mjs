// Starts headless Chromium with the built extension in a throwaway profile.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';

const ROOT = path.resolve(import.meta.dirname, '..');
export const EXTENSION = path.join(ROOT, '.output/test/chrome-mv3');

/** channel 'chromium' is needed: the default headless shell loads no extension (pitfall P34). */
export async function launchWithExtension({ extension = EXTENSION, args = [], ...options } = {}) {
  if (!fs.existsSync(path.join(extension, 'manifest.json'))) {
    throw new Error(`no built extension in ${extension}`);
  }
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-profile-'));
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    args: [
      '--mute-audio',
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
      ...args,
    ],
    ...options,
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  return {
    context,
    worker,
    id: new URL(worker.url()).host,
    close: async () => {
      await context.close();
      fs.rmSync(profile, { recursive: true, force: true });
    },
  };
}
