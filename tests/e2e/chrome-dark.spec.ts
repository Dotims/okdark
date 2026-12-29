import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { engineSettled } from '../../harness/capture.mjs';
import { launchWithExtension } from '../../harness/extension.mjs';
import { decode, lightShare } from '../../harness/pixels.mjs';
import { startServers } from '../../harness/server.mjs';
import { DEFAULT_SETTINGS } from '../../src/core/settings/schema.ts';

// A browser with "Auto Dark Mode for Web Contents": it paints pages dark by itself, so we must not.

declare const chrome: typeof import('wxt/browser').browser;

const STYLE = `<style>body { background: #fff; color: #222 }</style>`;

let root: string;
let servers: Awaited<ReturnType<typeof startServers>>;
let ext: Awaited<ReturnType<typeof launchWithExtension>>;

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-chrome-dark-'));
  servers = await startServers({ root, ports: [0, 0] });
  const other = `http://inner.test:${new URL(servers.b!).port}/inner.html`;
  fs.writeFileSync(path.join(root, 'inner.html'), `<!doctype html>${STYLE}Inside`);
  fs.writeFileSync(
    path.join(root, 'index.html'),
    `<!doctype html><title>t</title>${STYLE}<p>Text</p><iframe src="${other}"></iframe>`,
  );
  const args = [
    '--host-resolver-rules=MAP *.test 127.0.0.1',
    '--enable-features=WebContentsForceDark',
  ];
  ext = await launchWithExtension({ args: args as never[] });
});

test.afterAll(async () => {
  await ext?.close();
  await servers?.close();
  fs.rmSync(root, { recursive: true, force: true });
});

const open = async () => {
  const page = await ext.context.newPage();
  await page.goto(`http://flag.test:${new URL(servers.a!).port}/`);
  return page;
};
const flags = (page: Page) =>
  Promise.all(
    page.frames().map(async (frame) => {
      const probe = await engineSettled(frame as never);
      return [
        (probe?.status as { chromeFlag?: boolean } | undefined)?.chromeFlag,
        await frame.evaluate(() => document.adoptedStyleSheets.length),
      ];
    }),
  );

test('okdark waits while Chrome darkens the pages, and says so', async () => {
  // a frame inside learns it from what the top frame of an earlier page has stored
  await (await open()).close();
  const page = await open();
  expect(await flags(page)).toEqual([
    [true, 0],
    [true, 0],
  ]);
  expect(lightShare(decode(await page.screenshot()))).toBeLessThan(0.02);

  const tab = await ext.worker.evaluate(async () => {
    const [found] = await chrome.tabs.query({ url: '*://flag.test/*' });
    return found!.id!;
  });
  const badge = () => ext.worker.evaluate((tabId) => chrome.action.getBadgeText({ tabId }), tab);
  await expect.poll(badge).toBe('!');
  const popup = await ext.context.newPage();
  await popup.goto(`chrome-extension://${ext.id}/popup.html?tab=${tab}`);
  await expect(popup.getByRole('status')).toContainText('Chrome darkens this page, okdark waits');

  // who has switched okdark off here does not have to be told
  await ext.worker.evaluate((settings) => chrome.storage.local.set({ settings }), {
    ...DEFAULT_SETTINGS,
    sites: { 'flag.test': { mode: 'off' } },
  } as unknown as Record<string, unknown>);
  await expect.poll(badge).toBe('');
});
