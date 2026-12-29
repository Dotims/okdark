import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { EXTENSION, launchWithExtension } from '../../harness/extension.mjs';
import { startServers } from '../../harness/server.mjs';
import { literalOut, PRESETS } from '../../src/core/color/roles.ts';

// An engine that fails again and again takes everything back (docs/milestones/M7-robustness.md).

declare const chrome: typeof import('wxt/browser').browser;

const PAGE = `<!doctype html><title>t</title>
<style>body { background: #fff; color: #222 }</style><h1>Title</h1><p>Text</p>`;

/** In front of the engine, in its own world: once the event came, no rule can be read there. */
const FAULT = `document.addEventListener('break', () => {
  const get = () => { throw new Error('broken on purpose'); };
  Object.defineProperty(CSSStyleSheet.prototype, 'cssRules', { get });
});\n`;

test('an engine that fails 3 times gives the page its own colours back, and stays away', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-failing-'));
  const extension = path.join(root, 'extension');
  fs.cpSync(EXTENSION, extension, { recursive: true });
  const engine = path.join(extension, 'engine.js');
  fs.writeFileSync(engine, FAULT + fs.readFileSync(engine, 'utf8'));
  fs.writeFileSync(path.join(root, 'index.html'), PAGE);
  const servers = await startServers({ root, ports: [0, 0] });
  const ext = await launchWithExtension({ extension });
  try {
    const page = await ext.context.newPage();
    const uncaught: string[] = [];
    page.on('pageerror', (error) => uncaught.push(String(error)));
    await page.goto(`${servers.a}/`);
    const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const errors = () =>
      ext.worker.evaluate(async () => {
        const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        const status = await chrome.tabs.sendMessage(tab!.id!, { t: 'status.get' });
        return [status.counts.errors, status.gaveUp];
      });
    // every new rule is a hint of its own
    const storm = () =>
      page.evaluate(async () => {
        for (let i = 0; i < 50; i++) {
          document.styleSheets[0]!.insertRule(`p { color: rgb(${i} 0 0) }`);
          await null;
        }
      });

    await storm();
    await expect.poll(ground).toBe(literalOut('#fff', 'bg', PRESETS.default));
    expect(await errors()).toEqual([0, false]);

    await page.evaluate(() => void document.dispatchEvent(new Event('break')));
    await storm();
    expect(await ground()).toBe('rgb(255, 255, 255)');
    await storm();
    expect(await errors()).toEqual([3, true]);
    expect(uncaught).toEqual([]);
  } finally {
    await ext.close();
    await servers.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
