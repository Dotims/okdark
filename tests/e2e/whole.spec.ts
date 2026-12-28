import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launchWithExtension } from '../../harness/extension.mjs';
import { startServers } from '../../harness/server.mjs';
import { literalOut, PRESETS } from '../../src/core/color/roles.ts';
import { DEFAULT_SETTINGS } from '../../src/core/settings/schema.ts';

// The whole extension at once: what is clicked in the popup is seen on the open page.

declare const chrome: typeof import('wxt/browser').browser;

const PAGE = `<!doctype html><title>t</title><link rel="stylesheet" href="a.css">
<style>.card { background: #f5f5f5; color: #333 }</style>
<h1>Title</h1><p class="card">A card with text</p><p class="faint">Faint</p>
<p class="hidden">Not in view</p>
<div></div><section></section><x-box></x-box>
<script>
  // roots from before the engine is there, when the site is off at first
  const style = '<style>b { background: #fff }</style><b>in a root</b>';
  window.roots = [
    document.querySelector('div').attachShadow({ mode: 'open' }),
    document.querySelector('section').attachShadow({ mode: 'closed' }),
    document.querySelector('x-box').attachShadow({ mode: 'closed' }),
  ];
  for (const root of roots) root.innerHTML = style;
</script>`;
const CSS = `body { background: #fff; color: #222 }
.faint { color: #bbb }
.hidden { position: absolute; top: 9000px; color: #fff }`;

let root: string;
let servers: Awaited<ReturnType<typeof startServers>>;
let ext: Awaited<ReturnType<typeof launchWithExtension>>;

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-whole-'));
  fs.writeFileSync(path.join(root, 'index.html'), PAGE);
  fs.writeFileSync(path.join(root, 'a.css'), CSS);
  servers = await startServers({ root, ports: [0, 0] });
  const args = ['--host-resolver-rules=MAP *.test 127.0.0.1'];
  ext = await launchWithExtension({ args: args as never[] });
});

test.afterAll(async () => {
  await ext?.close();
  await servers?.close();
  fs.rmSync(root, { recursive: true, force: true });
});

test.beforeEach(async () => {
  await ext.worker.evaluate(
    (settings) => chrome.storage.local.set({ settings }),
    DEFAULT_SETTINGS as unknown as Record<string, unknown>,
  );
});
test.afterEach(async () => {
  for (const page of ext.context.pages().slice(1)) await page.close();
});

/** A page of ours, and the popup that belongs to its tab. */
async function open(host: string) {
  const site = await ext.context.newPage();
  await site.goto(`http://${host}.test:${new URL(servers.a!).port}/`);
  const tab = await ext.worker.evaluate(async () => {
    const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return active!.id!;
  });
  const popup = await ext.context.newPage();
  await popup.setViewportSize({ width: 340, height: 600 });
  await popup.goto(`chrome-extension://${ext.id}/popup.html?tab=${tab}`);
  return { site, popup };
}

const inRoots = (page: Page) => () =>
  page.evaluate(() =>
    (window as unknown as { roots: ShadowRoot[] }).roots.map(
      (root) => getComputedStyle(root.querySelector('b')!).backgroundColor,
    ),
  );
const ground = (page: Page) => () =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const filter = (page: Page) => () =>
  page.evaluate(() => getComputedStyle(document.documentElement).filter);
const status = (popup: Page) => popup.getByRole('status');
const pick = (popup: Page, name: string) => popup.getByRole('radio', { name, exact: true }).check();

const WHITE = 'rgb(255, 255, 255)';
const DARK = literalOut('#fff', 'bg', PRESETS.default)!;

test('every control of the popup changes the open page without a reload', async () => {
  const { site, popup } = await open('one');
  await site.evaluate(() => (document.title = 'same document'));
  await expect.poll(ground(site)).toBe(DARK);
  await expect.poll(inRoots(site)).toEqual([DARK, DARK, DARK]);
  await expect(status(popup)).toContainText('all fine');

  await pick(popup, 'OLED');
  await expect.poll(ground(site)).toBe('rgb(0, 0, 0)');
  await pick(popup, 'Soft');
  await expect.poll(ground(site)).toBe(literalOut('#fff', 'bg', PRESETS.soft)!);
  await popup.getByRole('slider', { name: 'Background darkness' }).press('End');
  await expect.poll(ground(site)).toBe('rgb(0, 0, 0)');

  await pick(popup, 'Invert');
  await expect.poll(filter(site)).toContain('invert');
  await expect.poll(ground(site)).toBe(WHITE);
  await expect(status(popup)).toHaveText('The whole page is inverted');
  await pick(popup, 'Off');
  await expect.poll(filter(site)).toBe('none');
  await expect.poll(ground(site)).toBe(WHITE);
  await pick(popup, 'Smart');
  await expect.poll(ground(site)).toBe('rgb(0, 0, 0)');

  const everywhere = popup.getByRole('switch', { name: 'okdark on every site' });
  await everywhere.uncheck();
  await expect.poll(ground(site)).toBe(WHITE);
  await everywhere.check();
  await expect.poll(ground(site)).toBe('rgb(0, 0, 0)');
  expect(await site.title()).toBe('same document');
});

test('a tab that was loaded while its site was off gets the engine at once', async () => {
  const first = await open('two');
  await pick(first.popup, 'Off');
  await expect.poll(ground(first.site)).toBe(WHITE);
  await first.site.close();
  await first.popup.close();

  const { site, popup } = await open('two');
  expect(await site.evaluate(() => sessionStorage.getItem('okdark:probe'))).toBeNull();
  await expect(status(popup)).toHaveText('The page keeps its own colours');
  await pick(popup, 'Smart');
  await expect.poll(ground(site)).toBe(DARK);
  await expect.poll(inRoots(site)).toEqual([DARK, DARK, DARK]);
  await expect(status(popup)).toContainText('all fine');
});

test('the check of a page counts what can be read, now and without okdark', async () => {
  const { site, popup } = await open('three');
  await expect.poll(ground(site)).toBe(DARK);
  const before = await site.evaluate(() => document.adoptedStyleSheets.length);
  await popup.getByRole('button', { name: 'Check this page' }).click();
  // the faint one was at 1.9 on white
  await expect(status(popup)).toContainText('0 of 6 texts hard to read, 0 worse than before');
  expect(await site.evaluate(() => document.adoptedStyleSheets.length)).toBe(before);
  expect(await ground(site)()).toBe(DARK);

  // the page itself makes a text unreadable that was fine
  await site.evaluate(() => {
    const sheet = new CSSStyleSheet({ media: 'screen, okdark' });
    sheet.replaceSync('.card { color: #222 !important }');
    document.adoptedStyleSheets.push(sheet);
  });
  await popup.getByRole('button', { name: 'Check this page' }).click();
  await expect(status(popup)).toContainText('1 worse than before');
});

test('inline colours that are gone leave no rules behind', async () => {
  const { site } = await open('four');
  await expect.poll(ground(site)).toBe(DARK);
  /** Puts 2600 colours on the page that were not there before. */
  const paint = (from: number) =>
    site.evaluate((from) => {
      let box = document.getElementById('box');
      box?.remove();
      box = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'box' }));
      for (let i = from; i < from + 2600; i++) {
        const mark = document.createElement('i');
        mark.style.color = `rgb(${i >> 8}, ${i & 255}, 0)`;
        box.append(mark);
      }
      return (box.lastElementChild as HTMLElement).style.color;
    }, from);
  const rules = () =>
    site.evaluate(() =>
      document.adoptedStyleSheets.reduce((sum, sheet) => sum + sheet.cssRules.length, 0),
    );
  let last = '';
  for (const from of [0, 2600, 5200, 7800]) {
    last = await paint(from);
    await expect.poll(rules).toBeGreaterThan(2600);
  }
  // never more than twice of what the page needs, and not one for each of the 10400 colours
  await expect.poll(rules).toBeLessThan(5300);
  expect(
    await site.evaluate(
      () => getComputedStyle(document.querySelector('#box > :last-child')!).color,
    ),
  ).toBe(literalOut(last, 'fg', PRESETS.default));
});
