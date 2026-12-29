import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { record } from '../../harness/bench/trace.mjs';
import { launchWithExtension } from '../../harness/extension.mjs';
import { startServers } from '../../harness/server.mjs';
import { DEFAULT_SETTINGS } from '../../src/core/settings/schema.ts';

// With the same style sheet twice in a page, and a cascade layer in it, Chrome styles the whole page
// again after every change of any sheet (docs/PITFALLS.md P163). So each change of ours counts.

const LAYERED = '@layer parts { .part { padding: 1px } }';
const LINK = '<link rel="stylesheet" href="layered.css">';
const CSS = `.dark { background: #1b1f3b; color: #fff; padding: 9px }
  .btn { background: #fff; color: #111; padding: 9px; transition: background-color 0.4s }`;
const MANY = 300;
const parts = Array.from({ length: MANY }, (_, i) => `<div class="part">${i}</div>`).join('');

let root: string;
let servers: Awaited<ReturnType<typeof startServers>>;
let ext: Awaited<ReturnType<typeof launchWithExtension>>;

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-passes-'));
  fs.writeFileSync(path.join(root, 'layered.css'), LAYERED);
  servers = await startServers({ root, ports: [0, 0] });
  ext = await launchWithExtension({});
});

test.afterAll(async () => {
  await ext?.close();
  await servers?.close();
  fs.rmSync(root, { recursive: true, force: true });
});

let count = 0;
async function open(body: string, links = LINK + LINK): Promise<Page> {
  const name = `page-${++count}.html`;
  const head = `<!doctype html><title>t</title>${links}<style>${CSS}</style>`;
  fs.writeFileSync(path.join(root, name), `${head}${body}<main>${parts}</main>`);
  const page = await ext.context.newPage();
  await page.goto(new URL(name, servers.a!).href);
  return page;
}

/** How many elements the browser styles in each of its passes while something runs. */
async function passesOf(page: Page, run: () => Promise<unknown>): Promise<number[]> {
  const session = await ext.context.newCDPSession(page);
  const stop = await record(session);
  await run();
  const events = await stop();
  await session.detach();
  return events
    .filter(({ name, ph }) => name === 'UpdateLayoutTree' && ph === 'X')
    .map(({ args }) => args.elementCount ?? 0);
}

const isWhole = (elements: number) => elements >= MANY;

const styleOf = (page: Page, selector: string, name: string) =>
  page
    .locator(selector)
    .evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), name);

const addColoured = (page: Page, color: string) =>
  page.evaluate((color) => {
    document.body.insertAdjacentHTML('afterbegin', `<p id="new" style="color: ${color}">new</p>`);
  }, color);

for (const [name, links, expected] of [
  ['the same sheet with a layer twice', LINK + LINK, 1],
  ['it once', LINK, 0],
] as const) {
  test(`a new rule in a page with ${name} is ${expected} pass over everything`, async () => {
    const page = await open('<p style="color: #123456">first</p>', links);
    await page.waitForTimeout(500);
    const passes = await passesOf(page, () => addColoured(page, '#654321'));
    expect(passes.filter(isWhole)).toHaveLength(expected);
    await page.close();
  });
}

test('what keeps a kept button from fading in leaves with the next change', async () => {
  const page = await open(
    '<p style="color: #123456">first</p><section class="dark"><a class="btn">one</a></section>',
  );
  await expect.poll(() => styleOf(page, '.btn', 'background-color')).toBe('rgb(255, 255, 255)');
  await page.evaluate(() => new Promise((go) => requestAnimationFrame(() => setTimeout(go))));
  const passes = await passesOf(page, async () => {
    expect(await styleOf(page, '.btn', 'transition-duration')).toBe('0s');
    await addColoured(page, '#654321');
    expect(await styleOf(page, '.btn', 'transition-duration')).toBe('0.4s');
    await page.waitForTimeout(2500);
  });
  // none of its own later
  expect(passes).toHaveLength(1);
  await page.close();
});

const DARK_ON_LIGHT = 'rgb(20, 20, 60)';
const MOVER = `<p id="mover" style="color: ${DARK_ON_LIGHT}">moves <b>with it</b></p>`;
const save = (settings: object) =>
  ext.worker.evaluate((settings) => chrome.storage.local.set({ settings }), {
    ...DEFAULT_SETTINGS,
    ...settings,
  } as unknown as Record<string, unknown>);

/** Gives an element a new dark colour in each of some frames, and what was seen of it in each. */
const move = (page: Page, frames = 20) =>
  page.evaluate(async (frames) => {
    const mover = document.querySelector<HTMLElement>('#mover')!;
    const seen: string[] = [];
    for (let i = 0; i < frames; i++) {
      await new Promise(requestAnimationFrame);
      mover.style.color = `rgb(${i}, 20, 60)`;
      // after ours, and before the browser paints
      await new Promise<void>((go) => queueMicrotask(() => queueMicrotask(go)));
      seen.push(getComputedStyle(mover.firstElementChild!).color);
    }
    return seen;
  }, frames);
const isLight = (color: string) =>
  color
    .match(/[\d.]+/g)!
    .slice(0, 3)
    .every((n) => +n > 120);
const ownAnimations = (page: Page) => page.evaluate(() => document.getAnimations().length);

test('a text colour that script changes in every frame restyles its element alone', async () => {
  const page = await open(MOVER);
  await page.waitForTimeout(500);
  let seen: string[] = [];
  const passes = await passesOf(page, async () => void (seen = await move(page)));
  // the first of them get a rule, as everywhere
  expect(passes.filter(isWhole).length).toBeLessThanOrEqual(2);
  expect(seen.filter((color) => !isLight(color))).toEqual([]);
  expect(await ownAnimations(page)).toBe(1);

  // it looks as with a rule
  await page.evaluate(() => {
    const text = document.querySelector('#mover')!.getAttribute('style')!;
    document.body.insertAdjacentHTML('afterbegin', `<p id="still" style="${text}">still</p>`);
  });
  await expect.poll(() => styleOf(page, '#still', 'color')).toBe(seen.at(-1));
  await page.close();
});

test('where a new rule is cheap, a moving colour gets rules', async () => {
  const page = await open(MOVER, LINK);
  await page.waitForTimeout(500);
  expect((await move(page)).filter((color) => !isLight(color))).toEqual([]);
  expect(await ownAnimations(page)).toBe(0);
  await page.close();
});

test('what carries a moving colour follows its element, the page and the settings', async () => {
  const page = await open(MOVER);
  await page.waitForTimeout(500);
  await move(page, 6);
  const set = (text: string) =>
    page.evaluate((text) => document.querySelector('#mover')!.setAttribute('style', text), text);
  const color = () => styleOf(page, '#mover', 'color');
  const usual = await styleOf(page, 'main', 'color');

  // stronger than an animation, and than every rule
  await set('color: rgb(9, 9, 80) !important');
  expect(await color()).toBe('rgb(9, 9, 80)');
  expect(await ownAnimations(page)).toBe(0);

  await set('color: rgb(10, 9, 80)');
  expect(await ownAnimations(page)).toBe(1);
  await set('opacity: 0.9');
  expect(await color()).toBe(usual);
  expect(await ownAnimations(page)).toBe(0);

  await set('color: rgb(11, 9, 80)');
  await page.evaluate(() => document.getAnimations().forEach((one) => one.cancel()));
  await set('color: rgb(12, 9, 80)');
  expect(isLight(await color())).toBe(true);

  // it loses its style="" where nobody sees it
  await page.evaluate(() => {
    const mover = document.querySelector('#mover')!;
    mover.remove();
    mover.removeAttribute('style');
    document.body.prepend(mover);
  });
  expect(await color()).toBe(usual);

  await set('color: rgb(13, 9, 80)');
  const before = await color();
  await save({ params: { T: 0.8 } });
  await expect.poll(color).not.toBe(before);
  expect(await ownAnimations(page)).toBe(1);
  await save({ enabled: false });
  await expect.poll(color).toBe('rgb(13, 9, 80)');
  expect(await ownAnimations(page)).toBe(0);
  await save({});
  await page.close();
});
