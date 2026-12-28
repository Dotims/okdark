import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launchWithExtension } from '../../harness/extension.mjs';
import { startServers } from '../../harness/server.mjs';

// Documents that are shown without being loaded: from the back/forward cache, and prerendered ones.

declare const chrome: typeof import('wxt/browser').browser;

const FILES = {
  // a scope without a prelude cannot be mirrored, so the page is marked
  'marked.html': `<!doctype html><title>marked</title><style>@scope { b { color: #222 } }</style><b>text</b>`,
  'plain.html': `<!doctype html><title>plain</title><p>text</p>`,
};

let root: string;
let servers: Awaited<ReturnType<typeof startServers>>;
let ext: Awaited<ReturnType<typeof launchWithExtension>>;

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-returning-'));
  for (const [name, text] of Object.entries(FILES)) fs.writeFileSync(path.join(root, name), text);
  servers = await startServers({ root, ports: [0, 0] });
  // Playwright switches the cache off unless told otherwise
  const ignoreDefaultArgs = ['--hide-scrollbars', '--disable-back-forward-cache'];
  ext = await launchWithExtension({ ignoreDefaultArgs } as never);
});

test.afterAll(async () => {
  await ext?.close();
  await servers?.close();
  fs.rmSync(root, { recursive: true, force: true });
});

const badge = () =>
  ext.worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true });
    return chrome.action.getBadgeText({ tabId: tab!.id! });
  });

const remember = (page: Page) => page.evaluate(() => void Object.assign(window, { stayed: true }));
const stayed = (page: Page) => page.evaluate(() => 'stayed' in window);

test('a page from the back/forward cache marks the icon again', async () => {
  const page = await ext.context.newPage();
  await page.goto(`${servers.a}/marked.html`);
  await expect.poll(badge).toBe('!');
  await remember(page);
  await page.goto(`${servers.b}/plain.html`);
  await expect.poll(badge).toBe('');
  await page.goBack({ waitUntil: 'commit' });
  expect(await stayed(page), 'the document was kept').toBe(true);
  await expect.poll(badge).toBe('!');
  await page.close();
});

// Chrome prerenders nothing while a debugger is attached, so only the event is played
test('a prerendered page marks the icon when it is shown', async () => {
  const page = await ext.context.newPage();
  await page.goto(`${servers.a}/marked.html`);
  await expect.poll(badge).toBe('!');
  await ext.worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true });
    await chrome.action.setBadgeText({ tabId: tab!.id!, text: '' });
  });
  await page.evaluate(() => void document.dispatchEvent(new Event('prerenderingchange')));
  await expect.poll(badge).toBe('!');
  await page.close();
});
