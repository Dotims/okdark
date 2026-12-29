import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launchWithExtension } from '../../harness/extension.mjs';
import { startServers } from '../../harness/server.mjs';
import { literalOut, type Role, PRESETS } from '../../src/core/color/roles.ts';

// Script that moves an element writes a new style="" in every frame. The colours in it stay the same,
// so they need no new rule (docs/RUNTIME.md section 7).

const out = (role: Role, color: string) => literalOut(color, role, PRESETS.default) ?? color;

let root: string;
let servers: Awaited<ReturnType<typeof startServers>>;
let ext: Awaited<ReturnType<typeof launchWithExtension>>;

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-inline-'));
  const head = '<!doctype html><title>t</title><style>#strong { color: #ddf !important }</style>';
  fs.writeFileSync(path.join(root, 'page.html'), `${head}<main></main>`);
  servers = await startServers({ root, ports: [0, 0] });
  ext = await launchWithExtension({});
  // the content scripts are registered a moment after the start
  await expect.poll(async () => await rulesOf(await open('')).catch(() => -1)).toBe(0);
});

test.afterAll(async () => {
  await ext?.close();
  await servers?.close();
  fs.rmSync(root, { recursive: true, force: true });
});

async function open(html: string) {
  const page = await ext.context.newPage();
  await page.goto(`${servers.a}/page.html`);
  await page.waitForFunction(() => document.adoptedStyleSheets.length > 0, null, { timeout: 2000 });
  await page.evaluate((html) => (document.querySelector('main')!.innerHTML = html), html);
  await page.waitForTimeout(100);
  return page;
}

/** How many rules for style="" there are. */
const rulesOf = (page: Page) =>
  page.evaluate(
    () =>
      document.adoptedStyleSheets
        .flatMap((sheet) => [...sheet.cssRules])
        .filter((rule) => (rule as CSSStyleRule).selectorText?.includes('[style')).length,
  );

const styleOf = (page: Page, selector: string, property: string) =>
  page
    .locator(selector)
    .evaluate(
      (element, property) => getComputedStyle(element).getPropertyValue(property),
      property,
    );

/** Runs a step in each of so many frames, and gives the values that a property had in them. */
const animate = (page: Page, frames: number, selector: string, property: string, step: string) =>
  page.evaluate(
    async ({ frames, selector, property, step }) => {
      const element = document.querySelector<HTMLElement>(selector)!;
      const run = new Function('element', 'i', step);
      const seen = new Set<string>();
      for (let i = 0; i < frames; i++) {
        await new Promise(requestAnimationFrame);
        run(element, i);
        await new Promise((done) => setTimeout(done));
        seen.add(getComputedStyle(element).getPropertyValue(property));
      }
      return [...seen];
    },
    { frames, selector, property, step },
  );

test('an element that script moves does not get a rule for every frame', async () => {
  const page = await open('<p id="a" style="opacity: 0; color: #222222;">a</p>');
  const step = 'element.style.opacity = i / 40; element.style.transform = `translateX(${i}px)`;';
  expect(await animate(page, 40, '#a', 'color', step)).toEqual([out('fg', '#222222')]);
  expect(await rulesOf(page)).toBeLessThanOrEqual(2);
  // the attribute as text, the way some libraries write it
  const text = 'element.setAttribute("style", `color:#222222;opacity:${i / 40}`)';
  expect(await animate(page, 40, '#a', 'color', text)).toEqual([out('fg', '#222222')]);
  expect(await rulesOf(page)).toBeLessThanOrEqual(3);
});

test('many elements with the same colour and something else beside it share a rule', async () => {
  const bars = Array.from(
    { length: 50 },
    (_, i) => `<b style="display:block;width:${i + 20}px;height:9px;background:#ffdde8">.</b>`,
  );
  const page = await open(bars.join(''));
  expect(await rulesOf(page)).toBeLessThanOrEqual(2);
  const colors = await page.evaluate(() =>
    [...document.querySelectorAll('b')].map((b) => getComputedStyle(b).backgroundColor),
  );
  expect(new Set(colors)).toEqual(new Set([out('bg', '#ffdde8')]));
});

test('a colour that comes or goes beside a moving part is followed', async () => {
  const page = await open('<p id="a" style="color: #222222; opacity: 0.1;">a</p>');
  await animate(page, 5, '#a', 'color', 'element.style.opacity = i / 9');
  await page.locator('#a').evaluate((element) => (element.style.backgroundColor = '#ffffff'));
  await expect.poll(() => styleOf(page, '#a', 'background-color')).toBe(out('bg', '#ffffff'));
  expect(await styleOf(page, '#a', 'color')).toBe(out('fg', '#222222'));

  await page.locator('#a').evaluate((element) => element.style.setProperty('color', '#00f'));
  await expect.poll(() => styleOf(page, '#a', 'color')).toBe(out('fg', '#0000ff'));
  await page.locator('#a').evaluate((element) => element.style.removeProperty('color'));
  await page.locator('#a').evaluate((element) => (element.style.opacity = '0.77'));
  // the text of the page: nothing of the old rules is left on it
  await expect.poll(() => styleOf(page, '#a', 'color')).toBe(await styleOf(page, 'main', 'color'));
});

test('a box that gets thin turns into a line and back', async () => {
  const page = await open(
    '<p id="a" style="background-color: #bbbbbb; height: 90px; opacity: 1;">a</p>',
  );
  const step = 'element.style.height = `${[90, 60, 2, 1, 40][i]}px`';
  const seen = await animate(page, 5, '#a', 'background-color', step);
  expect(seen).toEqual([out('bg', '#bbbbbb'), out('bd', '#bbbbbb')]);
  expect(await styleOf(page, '#a', 'background-color')).toBe(out('bg', '#bbbbbb'));
});

test('a property that comes twice in a style is not mistaken for its first value', async () => {
  const both = (i: number) => `<b style="background:#eee;opacity:0.${i}">b</b>`;
  const page = await open(`${both(1)}${both(2)}${both(3)}
    <p id="none" style="background:#eee;background:none">a</p>
    <p id="other" style="background:#eee;opacity:.9;background-color:#ffdde8">a</p>`);
  expect(await styleOf(page, 'b:last-of-type', 'background-color')).toBe(out('bg', '#eeeeee'));
  expect(await styleOf(page, '#none', 'background-color')).toBe('rgba(0, 0, 0, 0)');
  expect(await styleOf(page, '#other', 'background-color')).toBe(out('bg', '#ffdde8'));
});

test('an important rule of the page is still stronger', async () => {
  const page = await open('<p id="strong" style="color: #222222; opacity: 0.1;">a</p>');
  const step = 'element.style.opacity = i / 9';
  expect(await animate(page, 5, '#strong', 'color', step)).toEqual(['rgb(221, 221, 255)']);
});

test('a style that changes no colour needs no rule', async () => {
  const page = await open(`<p style="outline: none; border: none; background: none">a</p>
    <p style="color: inherit; box-shadow: none; background-color: transparent">a</p>
    <p style="--shade: 0.5; --size: 4px">a</p>`);
  expect(await rulesOf(page)).toBe(0);
});
