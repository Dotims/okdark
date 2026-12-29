import { expect, test } from '@playwright/test';
import { engineSettled } from '../../harness/capture.mjs';
import { audit, compareAudits, countAudit } from '../../harness/evaluate.mjs';
import { loadFixtures } from '../../harness/expect.mjs';
import { launchWithExtension } from '../../harness/extension.mjs';
import { measureFrame } from '../../harness/page.mjs';
import { startServers } from '../../harness/server.mjs';

// "Check this page" and the audit of the harness are two pieces of code. They have to count the same.

declare const chrome: typeof import('wxt/browser').browser;

type Sample = { image: boolean; box: { width: number; height: number } };

let servers: Awaited<ReturnType<typeof startServers>>;
let ext: Awaited<ReturnType<typeof launchWithExtension>>;
const save = (settings: object) =>
  ext.worker.evaluate((all) => chrome.storage.local.set({ settings: all }), settings);

test.beforeAll(async () => {
  servers = await startServers({ ports: [0, 0] });
  ext = await launchWithExtension();
});
test.afterAll(async () => {
  await ext?.close();
  await servers?.close();
});

for (const { id, url } of loadFixtures(
  ['F01', 'F03', 'F05', 'F10', 'F12', 'F20', 'F26', 'F42', 'F43'],
  'M9',
)) {
  test(`the check of a page counts what the harness counts, ${id}`, async () => {
    await save({});
    const page = await ext.context.newPage();
    // it looks at what is in view, so that has to be all of it
    await page.setViewportSize({ width: 1000, height: 4000 });
    await page.goto(new URL(url, servers.a).href);
    await engineSettled(page);
    const tab = await ext.worker.evaluate(async () => {
      const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      return active!.id!;
    });
    const read = async () => {
      const { samples } = await page.evaluate(measureFrame, { probes: [] });
      const seen = (samples as Sample[]).filter(
        ({ image, box }) => !image && box.width > 1 && box.height > 1,
      );
      return audit(seen);
    };
    const now = await read();
    const [answer] = await ext.worker.evaluate(
      (tabId) => chrome.scripting.executeScript({ target: { tabId }, files: ['/audit.js'] }),
      tab,
    );
    expect(await read()).toEqual(now);

    await save({ sites: { '127.0.0.1': { mode: 'off' } } });
    await expect.poll(() => page.evaluate(() => document.adoptedStyleSheets.length)).toBe(0);
    const { samples, under3 } = countAudit(now);
    const { worse } = compareAudits(await read(), now);
    expect(answer!.result).toEqual({ samples, below3: under3, worse });
    expect(samples).toBeGreaterThan(2);
    await page.close();
  });
}
