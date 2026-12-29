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
const [STYLE, SCRIPT] = [
  '<style>body { background: #fff; color: #222 }</style>',
  '<script src="late.js?delay=300"></script>',
];
const page = (head: string) => `<!doctype html><title>t</title>${head}<h1>Title</h1><p>Text</p>`;
const PAGE = page(STYLE + SCRIPT);
const [WHITE, COVER] = ['rgb(255, 255, 255)', 'rgb(18, 18, 18)'];
const DARK = literalOut('#fff', 'bg', PRESETS.default)!;

/** What stands in front of the engine, in its own world: reading `name` fails there. */
const broken = (type: string, name: string) =>
  `Object.defineProperty(${type}.prototype, '${name}', { get() { throw new Error('on purpose'); } });\n`;

type Ext = Awaited<ReturnType<typeof launchWithExtension>>;
type Seen = { page: Page; ext: Ext; other: string; ground: () => Promise<string> };

/** Opens the page with an engine that has a fault. */
async function openWith(fault: string, run: (seen: Seen) => Promise<void>, html = PAGE) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-failing-'));
  const extension = path.join(root, 'extension');
  fs.cpSync(EXTENSION, extension, { recursive: true });
  const engine = path.join(extension, 'engine.js');
  fs.writeFileSync(engine, fault + fs.readFileSync(engine, 'utf8'));
  fs.writeFileSync(path.join(root, 'index.html'), html);
  fs.writeFileSync(path.join(root, 'late.js'), '');
  fs.writeFileSync(path.join(root, 'far.css'), 'h1 { color: #333 }');
  const servers = await startServers({ root, ports: [0, 0] });
  const ext = await launchWithExtension({ extension });
  try {
    const page = await ext.context.newPage();
    const uncaught: string[] = [];
    page.on('pageerror', (error) => uncaught.push(String(error)));
    await page.goto(`${servers.a}/`);
    const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await run({ page, ext, other: servers.b!, ground });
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
    await expect.poll(ground).toBe(DARK);
    expect(await errors(seen)).toEqual([0, false]);

    await page.evaluate(() => void document.dispatchEvent(new Event('break')));
    await storm();
    expect(await ground()).toBe(WHITE);
    await storm();
    expect(await errors(seen)).toEqual([3, true]);
  });
});

test('the cover does not stay when no mirror can be made', async () => {
  const run = async (seen: Seen) => {
    expect(await seen.ground()).toBe(COVER);
    expect(await errors(seen)).toEqual([1, false]);
    // nothing happens in this page, so there is no third error
    await expect.poll(seen.ground, { timeout: 4000 }).toBe(WHITE);
    expect((await errors(seen))[1]).toBe(true);
  };
  // the settings are there before the style: with both at once there can be 2 errors at the start
  await openWith(broken('StyleSheet', 'ownerNode'), run, page(SCRIPT + STYLE));
});

test('an engine that cannot start leaves the page alone', async () => {
  await openWith(broken('Document', 'adoptedStyleSheets'), async ({ page, ground }) => {
    await page.waitForTimeout(500);
    expect(await ground()).toBe(WHITE);
  });
});

test('an engine whose extension is gone keeps the page dark, and is quiet', async () => {
  await openWith('', async ({ page, ext, other, ground }) => {
    await expect.poll(ground).toBe(DARK);
    // without developer mode Chrome does not start it again
    await ext.worker.evaluate(() => chrome.runtime.reload()).catch(() => {});
    await expect.poll(() => ext.context.serviceWorkers().length).toBe(0);
    // nobody fetches the text of this one, and that is worth a message to the worker
    await page.evaluate((href) => {
      const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href });
      document.head.append(link);
    }, `${other}/far.css`);
    await page.waitForTimeout(1000);
    expect(await ground()).toBe(DARK);
  });
});
