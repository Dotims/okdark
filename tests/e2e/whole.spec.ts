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

const box = (name: string) => `<style>b { background: #fff }</style><b>${name}</b>`;
const declared = (mode: string, name: string, more = '') =>
  `<template shadowrootmode="${mode}">${box(name)}${more}</template>`;
/** Roots of every kind. Nobody can report them: the parser has made some, script made the others early. */
const ROOTS = `<!doctype html><title>t</title><style>body { background: #fff }</style>
<div>${declared('open', 'parsed, open')}</div>
<section>${declared('closed', 'parsed, closed', `<div>${declared('closed', 'in a closed one')}</div>`)}</section>
<x-parsed>${declared('closed', 'parsed, custom')}</x-parsed>
<p></p><article></article><x-made></x-made><main></main>
<script>
  window.attach = (host, mode, name) => {
    const root = host.attachShadow({ mode });
    root.innerHTML = \`${box('${name}')}<div></div>\`;
    return root;
  };
  attach(document.querySelector('p'), 'open', 'made, open');
  window.closedRoot = attach(document.querySelector('article'), 'closed', 'made, closed');
  attach(document.querySelector('x-made'), 'closed', 'made, custom');
</script>`;

let root: string;
let servers: Awaited<ReturnType<typeof startServers>>;
let ext: Awaited<ReturnType<typeof launchWithExtension>>;

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-whole-'));
  fs.writeFileSync(path.join(root, 'index.html'), PAGE);
  fs.writeFileSync(path.join(root, 'a.css'), CSS);
  fs.writeFileSync(path.join(root, 'roots.html'), ROOTS);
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
async function open(host: string, file = '') {
  const site = await ext.context.newPage();
  await site.goto(`http://${host}.test:${new URL(servers.a!).port}/${file}`);
  const tab = await ext.worker.evaluate(async () => {
    const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return active!.id!;
  });
  const popup = await ext.context.newPage();
  await popup.setViewportSize({ width: 340, height: 600 });
  await popup.goto(`chrome-extension://${ext.id}/popup.html?tab=${tab}`);
  return { site, popup, tab };
}

/** The ground in every shadow root of a page by its name, also in those that only we can see. */
const inAllRoots = (tab: number) => () =>
  ext.worker.evaluate(async (tabId) => {
    const func = () => {
      const found: Record<string, string> = {};
      const look = (node: Document | ShadowRoot) => {
        for (const host of node.querySelectorAll<HTMLElement>('*')) {
          const root = chrome.dom.openOrClosedShadowRoot(host) as ShadowRoot | null;
          const inside = root?.querySelector('b');
          if (!inside) continue;
          found[inside.textContent] = getComputedStyle(inside).backgroundColor;
          look(root!);
        }
      };
      look(document);
      return found;
    };
    return (await chrome.scripting.executeScript({ target: { tabId }, func }))[0]!.result;
  }, tab);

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
const pick = (popup: Page, name: 'dark' | 'light') =>
  popup.locator('.words').getByRole('radio', { name, exact: true }).click();
/** A name on the band of darkness. */
const pickDark = (popup: Page, name: string) =>
  popup.locator('.band').getByText(name, { exact: true }).click();
const press = (popup: Page, name: string) =>
  popup.getByRole('button', { name, exact: true }).click();
const everywhere = (popup: Page, name: 'on' | 'off') =>
  popup
    .getByRole('radiogroup', { name: 'okdark on every site' })
    .getByRole('radio', { name, exact: true })
    .click();

const WHITE = 'rgb(255, 255, 255)';
const DARK = literalOut('#fff', 'bg', PRESETS.default)!;

test('the pen writes its sign also when the engine has to start first', async () => {
  await ext.worker.evaluate((settings) => chrome.storage.local.set({ settings }), {
    ...DEFAULT_SETTINGS,
    sites: { 'pen.test': { mode: 'off' } },
  } as unknown as Record<string, unknown>);
  const { popup } = await open('pen');
  const pen = popup.locator('.words .pen');
  await expect(pen).toBeVisible();
  await expect(pen).not.toHaveAttribute('data-fresh');
  for (const word of ['dark', 'light'] as const) {
    await pick(popup, word);
    await expect(pen).toHaveAttribute('data-fresh', 'true');
    // the next word starts from a pen that has written this one
    await popup.waitForTimeout(500);
  }
});

test('every control of the popup changes the open page without a reload', async () => {
  const { site, popup } = await open('one');
  await site.evaluate(() => (document.title = 'same document'));
  await expect.poll(ground(site)).toBe(DARK);
  await expect.poll(inRoots(site)).toEqual([DARK, DARK, DARK]);
  await expect(status(popup)).toContainText('all fine');

  await pickDark(popup, 'black');
  await expect.poll(ground(site)).toBe('rgb(0, 0, 0)');
  await pickDark(popup, 'soft');
  await expect.poll(ground(site)).toBe(literalOut('#fff', 'bg', PRESETS.soft)!);
  await popup.getByRole('slider', { name: 'Background darkness' }).press('End');
  await expect.poll(ground(site)).toBe('rgb(0, 0, 0)');

  await press(popup, 'invert');
  await expect.poll(filter(site)).toContain('invert');
  await expect.poll(ground(site)).toBe(WHITE);
  await expect(status(popup)).toHaveText('The whole page is inverted');
  await pick(popup, 'light');
  await expect.poll(filter(site)).toBe('none');
  await expect.poll(ground(site)).toBe(WHITE);
  await pick(popup, 'dark');
  await expect.poll(ground(site)).toBe('rgb(0, 0, 0)');

  await everywhere(popup, 'off');
  await expect.poll(ground(site)).toBe(WHITE);
  await everywhere(popup, 'on');
  await expect.poll(ground(site)).toBe('rgb(0, 0, 0)');
  expect(await site.title()).toBe('same document');
});

test('the popup has the colour that the page has, on the way there and back', async () => {
  const { site, popup } = await open('one');
  await site.evaluate(() => (document.body.style.background = '#f6f6ef'));
  await expect.poll(ground(site)).not.toBe('rgb(246, 246, 239)');
  const paper = () =>
    popup.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  expect(await paper()).toBe(DARK);
  await pick(popup, 'light');
  await expect.poll(paper).toBe('rgb(246, 246, 239)');
  await pick(popup, 'dark');
  await expect.poll(paper).toBe(DARK);
});

test('a tab that was loaded while its site was off gets the engine at once', async () => {
  const first = await open('two');
  await pick(first.popup, 'light');
  await expect.poll(ground(first.site)).toBe(WHITE);
  await first.site.close();
  await first.popup.close();

  const { site, popup } = await open('two');
  const reports = () => Object.keys(sessionStorage).filter((key) => key.startsWith('okdark'));
  expect(await site.evaluate(reports)).toEqual([]);
  await expect(status(popup)).toHaveText('The page keeps its own colours');
  await pick(popup, 'dark');
  await expect.poll(ground(site)).toBe(DARK);
  await expect.poll(inRoots(site)).toEqual([DARK, DARK, DARK]);
  await expect(status(popup)).toContainText('all fine');
});

test('a page that is open for a long time: roots from the parser and from script, and later ones', async () => {
  await ext.worker.evaluate((settings) => chrome.storage.local.set({ settings }), {
    ...DEFAULT_SETTINGS,
    enabled: false,
  } as unknown as Record<string, unknown>);
  const scripts = () => ext.worker.evaluate(() => chrome.scripting.getRegisteredContentScripts());
  await expect.poll(scripts).toEqual([]);
  const { site, popup, tab } = await open('long', 'roots.html');
  const all = (names: string[], color: string) =>
    Object.fromEntries(names.map((name) => [name, color]));
  const early = [
    ...['parsed, open', 'parsed, closed', 'in a closed one', 'parsed, custom'],
    ...['made, open', 'made, closed', 'made, custom'],
  ];
  expect(await inAllRoots(tab)()).toEqual(all(early, WHITE));
  await everywhere(popup, 'on');
  await expect.poll(inAllRoots(tab)).toEqual(all(early, DARK));

  // the look through the page is over: from now on the hook reports what comes
  await expect(status(popup)).toContainText('all fine');
  await site.evaluate(() => {
    const { attach, closedRoot } = window as unknown as {
      attach(host: Element, mode: string, name: string): ShadowRoot;
      closedRoot: ShadowRoot;
    };
    attach(document.querySelector('main')!, 'open', 'later, open');
    attach(closedRoot.querySelector('div')!, 'closed', 'later, in a closed one');
    // not in the page yet
    const host = document.createElement('div');
    attach(host, 'closed', 'later, closed');
    setTimeout(() => document.body.append(host), 50);
  });
  const later = ['later, open', 'later, in a closed one', 'later, closed'];
  await expect.poll(inAllRoots(tab)).toEqual(all([...early, ...later], DARK));
});

test('the check of a page counts what can be read, now and without okdark', async () => {
  const { site, popup } = await open('three');
  await expect.poll(ground(site)).toBe(DARK);
  const before = await site.evaluate(() => document.adoptedStyleSheets.length);
  await press(popup, 'check');
  // the faint one was at 1.9 on white
  await expect(popup.getByText('0 of 6 texts hard to read, 0 worse than before')).toBeVisible();
  expect(await site.evaluate(() => document.adoptedStyleSheets.length)).toBe(before);
  expect(await ground(site)()).toBe(DARK);

  // an inline !important is stronger than any rule of ours
  await site.locator('.card').evaluate((card) => {
    card.style.setProperty('color', '#222', 'important');
  });
  await press(popup, 'check');
  await expect(popup.getByText('1 worse than before')).toBeVisible();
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
