// Starts headless Chromium in a throwaway profile, with or without an extension.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';

const ROOT = path.resolve(import.meta.dirname, '..');
/** OKDARK_EXT points to another build, for example one of another branch. */
export const EXTENSION = process.env.OKDARK_EXT ?? path.join(ROOT, '.output/test/chrome-mv3');

/** channel 'chromium' is needed: the default headless shell loads no extension (pitfall P34). */
export async function launchBrowser({ args = [], ...options } = {}) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-profile-'));
  const clean = () => fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  process.once('exit', clean);
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    // pnpm sites opens real pages, and Playwright switches the sandbox off unless told otherwise
    chromiumSandbox: true,
    // a light scrollbar on a dark page is a defect, so the bars must be in the pictures
    ignoreDefaultArgs: ['--hide-scrollbars'],
    args: ['--mute-audio', ...args],
    ...options,
  });
  return {
    context,
    close: async () => {
      await context.close();
      clean();
      process.off('exit', clean);
    },
  };
}

/** The arguments that load these unpacked extensions and no other. */
export const loadArgs = (...extensions) => [
  `--disable-extensions-except=${extensions}`,
  `--load-extension=${extensions}`,
];

/**
 * For an extension with a service worker, which gives its id. `others`: folders of extensions
 * without one that run beside it.
 */
export async function launchWithExtension({
  extension = EXTENSION,
  others = [],
  args = [],
  ...options
} = {}) {
  if (!fs.existsSync(path.join(extension, 'manifest.json'))) {
    throw new Error(`no built extension in ${extension}`);
  }
  const all = loadArgs(extension, ...others);
  const browser = await launchBrowser({ args: [...all, ...args], ...options });
  const worker =
    browser.context.serviceWorkers()[0] ?? (await browser.context.waitForEvent('serviceworker'));
  return { ...browser, worker, id: new URL(worker.url()).host };
}
