import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type CDPSession } from '@playwright/test';
import { launchWithExtension } from '../../harness/extension.mjs';
import { startServers } from '../../harness/server.mjs';
import { literalOut, PRESETS } from '../../src/core/color/roles.ts';

// A page with a font of its own and cascade layers. Chrome lays out all of its text again when a
// sheet with layers is taken away, gets a new text or comes in between (docs/PITFALLS.md).

const ROWS = 400;
const INK = literalOut('#223344', 'fg', PRESETS.default)!;
const SURFACE = literalOut('#fedcba', 'bg', PRESETS.default)!;

let root: string;
let servers: Awaited<ReturnType<typeof startServers>>;
let ext: Awaited<ReturnType<typeof launchWithExtension>>;

const PAGE = `<!doctype html><title>t</title><link rel="stylesheet" href="page.css"><body>
${`<p class="row">Some words</p>`.repeat(ROWS)}<svg id="icon" width="9" height="9"></svg>`;
// the browser does not tell what a shorthand with var() in it was: the text is read again for it
const SHEET = `@layer base, more;
@font-face { font-family: Own; src: url(own.ttf) }
@layer base { body { font-family: Own; background: #fff; color: #223344 } }
@layer more { .row { --x: #fedcba; background: var(--x) none; background-size: auto } }`;

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-layout-'));
  fs.writeFileSync(path.join(root, 'page.html'), PAGE);
  fs.writeFileSync(path.join(root, 'page.css'), SHEET);
  const font = execFileSync('fc-match', ['-f', '%{file}', 'sans:fontformat=TrueType']).toString();
  fs.copyFileSync(font, path.join(root, 'own.ttf'));
  servers = await startServers({ root, ports: [0, 0] });
  ext = await launchWithExtension({});
});

test.afterAll(async () => {
  await ext?.close();
  await servers?.close();
  fs.rmSync(root, { recursive: true, force: true });
});

type TraceEvent = { name: string; args?: { beginData?: { dirtyObjects: number } } };

/** Records layouts: how many objects each of them had to do. */
async function recordLayouts(session: CDPSession) {
  const events: TraceEvent[] = [];
  session.on('Tracing.dataCollected', ({ value }) =>
    events.push(...(value as unknown as TraceEvent[])),
  );
  const traceConfig = { includedCategories: ['devtools.timeline'] };
  await session.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig });
  return async () => {
    const done = new Promise((resolve) => session.once('Tracing.tracingComplete', resolve));
    await session.send('Tracing.end');
    await done;
    return events
      .filter(({ name }) => name === 'Layout')
      .map(({ args }) => args?.beginData?.dirtyObjects ?? 0)
      .filter((count) => count > ROWS);
  };
}

test('the text of a page is not laid out again for our sheets', async () => {
  const page = await ext.context.newPage();
  const layouts = await recordLayouts(await ext.context.newCDPSession(page));
  await page.goto(new URL('page.html', servers.a!).href);
  const colours = () =>
    page.evaluate(() => {
      const { color, backgroundColor } = getComputedStyle(document.querySelector('.row')!);
      return [color, backgroundColor, document.fonts.check('16px Own')];
    });
  await expect.poll(colours).toEqual([INK, SURFACE, true]);
  await page.evaluate(() => document.getElementById('icon')!.setAttribute('fill', '#123456'));
  await page.waitForTimeout(700);
  // with the font that is first missing and then there
  expect((await layouts()).length).toBeLessThanOrEqual(2);
  await page.close();
});
