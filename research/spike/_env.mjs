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

// Bodies of the style sheets the browser itself loaded for the page, by URL. Nothing is fetched a second time:
// a script that fetched every URL a page names would let a hostile page read whatever this machine can reach.
export function sheetBodies(page) {
  const bodies = new Map();
  const reads = [];
  page.on('response', (res) => {
    const req = res.request();
    if (req.resourceType() !== 'stylesheet' || !res.ok() || !/^text\/css\b/i.test(res.headers()['content-type'] || '')) return;
    let first = req;
    while (first.redirectedFrom()) first = first.redirectedFrom();
    const keep = (css) => bodies.set(first.url(), css).set(res.url(), css);
    reads.push(res.text().then(keep, () => {}));
  });
  return async () => {
    await Promise.all(reads);
    return [...bodies].map(([href, css]) => ({ href, css }));
  };
}

// Runs code in an isolated world of the main frame, like a content script: page scripts cannot see or replace it.
export async function isolatedWorld(ctx, page) {
  const cdp = await ctx.newCDPSession(page);
  const { frameTree } = await cdp.send('Page.getFrameTree');
  const { executionContextId } = await cdp.send('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: 'okdark-spike' });
  return async (expression) => {
    const r = await cdp.send('Runtime.evaluate', { expression, contextId: executionContextId, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
}
