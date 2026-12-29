import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { EXTENSION, launchWithExtension } from '../../harness/extension.mjs';
import { startServers } from '../../harness/server.mjs';
import { literalOut, PRESETS } from '../../src/core/color/roles.ts';

// An engine that fails takes everything back (docs/milestones/M7-robustness.md, task 5).

declare const chrome: typeof import('wxt/browser').browser;

// the script takes its time, so the settings come when the style sheet is there
const PAGE = `<!doctype html><title>t</title><style>body { background: #fff; color: #222 }</style>
<script src="late.js?delay=300"></script><h1>Title</h1><p>Text</p>`;
const [WHITE, COVER] = ['rgb(255, 255, 255)', 'rgb(18, 18, 18)'];

/** What stands in front of the engine, in its own world: reading `name` fails there. */
const broken = (type: string, name: string) =>
  `Object.defineProperty(${type}.prototype, '${name}', { get() { throw new Error('on purpose'); } });\n`;

type Ext = Awaited<ReturnType<typeof launchWithExtension>>;
type Seen = { page: Page; ext: Ext; uncaught: string[]; ground: () => Promise<string> };

/** Opens the page with an engine that has a fault. */
async function openWith(fault: string, run: (seen: Seen) => Promise<void>) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-failing-'));
  const extension = path.join(root, 'extension');
  fs.cpSync(EXTENSION, extension, { recursive: true });
  const engine = path.join(extension, 'engine.js');
  fs.writeFileSync(engine, fault + fs.readFileSync(engine, 'utf8'));
  fs.writeFileSync(path.join(root, 'index.html'), PAGE);
  fs.writeFileSync(path.join(root, 'late.js'), '');
  const servers = await startServers({ root, ports: [0, 0] });
  const ext = await launchWithExtension({ extension });
  try {
    const page = await ext.context.newPage();
    const uncaught: string[] = [];
    page.on('pageerror', (error) => uncaught.push(String(error)));
    await page.goto(`${servers.a}/`);
    const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await run({ page, ext, uncaught, ground });
    expect(uncaught).toEqual([]);
  } finally {
    await ext.close();
    await servers.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const errors = ({ ext }: Seen) =>
  ext.worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const status = await chrome.tabs.sendMessage(tab!.id!, { t: 'status.get' });
    return [status.counts.errors, status.gaveUp];
  });

test('an engine that fails 3 times gives the page its own colours back, and stays away', async () => {
  const fault = `document.addEventListener('break', () => { ${broken('CSSStyleSheet', 'cssRules')} });\n`;
  await openWith(fault, async (seen) => {
    const { page, ground } = seen;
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
    expect(await errors(seen)).toEqual([0, false]);

    await page.evaluate(() => void document.dispatchEvent(new Event('break')));
    await storm();
    expect(await ground()).toBe(WHITE);
    await storm();
    expect(await errors(seen)).toEqual([3, true]);
  });
});

test('the cover does not stay when no mirror can be made', async () => {
  await openWith(broken('StyleSheet', 'ownerNode'), async (seen) => {
    expect(await seen.ground()).toBe(COVER);
    expect(await errors(seen)).toEqual([1, false]);
    // nothing happens in this page, so there is no third error
    await expect.poll(seen.ground, { timeout: 4000 }).toBe(WHITE);
    expect((await errors(seen))[1]).toBe(true);
  });
});

test('an engine that cannot start leaves the page alone', async () => {
  await openWith(broken('Document', 'adoptedStyleSheets'), async ({ page, ground }) => {
    await page.waitForTimeout(500);
    expect(await ground()).toBe(WHITE);
  });
});
