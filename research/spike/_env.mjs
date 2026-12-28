// Shared setup for the spike scripts.
// PLAYWRIGHT_FROM  directory whose node_modules holds playwright-core (default: the repo root)
// CHROME_BIN       browser binary (default: newest Chrome for Testing in ~/.cache/ms-playwright, then system Chrome)
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

export const SPIKE = path.dirname(fileURLToPath(import.meta.url));

function loadPlaywright() {
  for (const dir of [process.env.PLAYWRIGHT_FROM, path.resolve(SPIKE, '../..')].filter(Boolean)) {
    try {
      return createRequire(path.join(dir, 'x.js'))('playwright-core');
    } catch {
      // try the next place
    }
  }
  throw new Error('playwright-core not found: set PLAYWRIGHT_FROM to a directory that has it in node_modules');
}

function findChrome() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  const cache = path.join(os.homedir(), '.cache/ms-playwright');
  const builds = fs.existsSync(cache)
    ? fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => +b.split('-')[1] - +a.split('-')[1])
    : [];
  for (const d of builds) {
    const bin = path.join(cache, d, 'chrome-linux64/chrome');
    if (fs.existsSync(bin)) return bin;
  }
  for (const bin of ['/opt/google/chrome/chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium']) {
    if (fs.existsSync(bin)) return bin;
  }
  throw new Error('no Chrome binary found: set CHROME_BIN');
}

export const { chromium } = loadPlaywright();
export const CHROME = findChrome();
