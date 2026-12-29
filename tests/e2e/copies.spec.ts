import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launchWithExtension } from '../../harness/extension.mjs';
import { startServers } from '../../harness/server.mjs';
import { literalOut, PRESETS } from '../../src/core/color/roles.ts';

// A page can load the same sheet several times. It is walked once, and only the last copy has a
// mirror (docs/RUNTIME.md section 6).

const out = (role: 'bg' | 'fg', color: string) => literalOut(color, role, PRESETS.default) ?? color;
const WHITE = out('bg', '#ffffff');
const PINK = out('bg', '#ffdde8');
const GREEN = out('bg', '#ddffe8');

const link = (name: string, id = '') => `<link rel="stylesheet" href="${name}" id="${id}">`;
const page = (head: string) =>
  `<!doctype html><title>t</title>${head}<div class="a">a</div><div class="b">b</div>`;
const FILES = {
  'same.css': '.a { background: #fff } .b { background: #fff }',
  'other.css': '.a { background: #ffdde8 }',
  'one.html': page(link('same.css')),
  'three.html': page(
    link('same.css', 'first') + link('other.css') + link('same.css') + link('same.css', 'last'),
  ),
  // the name has no colour yet when the first copy is walked
  'late.css': '.a { --x: 1px } .b { --x: #fff; background: var(--x) }',
  'late.html': page(link('late.css') + link('late.css') + link('late.css')),
  'media.html': page(
    link('same.css').replace('>', ' media="(min-width: 1px)">') + link('same.css'),
  ),
  // what the browser drops from the rule is found in the text of the file (R25)
  'lost.css': '.a { --y: #fff; border: 1px solid; background: var(--y); background-size: 3px }',
  'lost.html': page(link('lost.css') + link('lost.css')),
  'lossy.css': `.a { --y: #fff; background: var(--y); background-size: 3px }
    .b { background: #fff } .c { background: #fff } .d { background: #fff }`,
  'lossy.html': page(link('lossy.css')),
  // the name gets a colour in the next sheet, and .a has to take it back
  'name.css': `.a { --x: 1px } .b { --y: #fff; background: var(--y); background-size: 3px }
    .c { background: #fff }`,
  'name.html': page(`${link('name.css')}<style>:root { --x: #fff }</style>`),
};

let root: string;
let servers: Awaited<ReturnType<typeof startServers>>;
let ext: Awaited<ReturnType<typeof launchWithExtension>>;

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-copies-'));
  for (const [name, text] of Object.entries(FILES)) fs.writeFileSync(path.join(root, name), text);
  servers = await startServers({ root, ports: [0, 0] });
  ext = await launchWithExtension({});
  // the content scripts are registered a moment after the start
  await expect.poll(async () => (await open('one.html')).walks).toBe(1);
});

test.afterAll(async () => {
  await ext?.close();
  await servers?.close();
  fs.rmSync(root, { recursive: true, force: true });
});

type Report = { work: { walks: number; rules: number } };
const reportOf = (page: Page) =>
  page.evaluate(() => sessionStorage.getItem(`okdark:probe:${performance.timeOrigin}`));

async function open(name: string) {
  const page = await ext.context.newPage();
  await page.goto(`${servers.a}/${name}`);
  await page.waitForTimeout(400);
  const none = '{"work":{"walks":0,"rules":0}}';
  const { work } = JSON.parse((await reportOf(page)) ?? none) as Report;
  return { page, ...work };
}

const colorOf = (page: Page, selector: string) =>
  page.locator(selector).evaluate((element) => getComputedStyle(element).backgroundColor);
/** So many sheets of ours have a rule for this selector. */
const mirrorsOf = (page: Page, selector: string) =>
  page.evaluate(
    (selector) =>
      document.adoptedStyleSheets.filter((sheet) =>
        [...sheet.cssRules].some((rule) => (rule as CSSStyleRule).selectorText === selector),
      ).length,
    selector,
  );

test('copies are walked once, and the last one wins', async () => {
  const { page, walks } = await open('three.html');
  expect(walks).toBe(2);
  expect(await mirrorsOf(page, '.b')).toBe(1);
  expect(await colorOf(page, '.a')).toBe(WHITE);
  // now the other sheet comes after the last copy
  await page.evaluate(() => {
    const links = document.querySelectorAll('link');
    links[2]!.remove();
    links[3]!.remove();
  });
  await expect.poll(() => colorOf(page, '.a')).toBe(PINK);
  expect(await colorOf(page, '.b'), 'the first copy has its mirror again').toBe(WHITE);
  await page.close();
});

test('a copy that is added later takes its place in the order', async () => {
  const { page } = await open('three.html');
  await page.evaluate(() => {
    document.querySelectorAll('link').forEach((link, i) => i > 1 && link.remove());
  });
  await expect.poll(() => colorOf(page, '.a')).toBe(PINK);
  await page.evaluate(() => {
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet' });
    link.href = 'same.css';
    document.head.append(link);
  });
  await expect.poll(() => colorOf(page, '.a')).toBe(WHITE);
  expect(await mirrorsOf(page, '.b')).toBe(1);
  await page.close();
});

test('script that changes one copy does not change the others', async () => {
  const { page } = await open('three.html');
  await page.evaluate(() => {
    const { sheet } = document.querySelector<HTMLLinkElement>('#last')!;
    sheet!.insertRule('.b { background: #ddffe8 }', sheet!.cssRules.length);
  });
  await expect.poll(() => colorOf(page, '.b')).toBe(GREEN);
  await page.evaluate(() => document.querySelector('#last')!.remove());
  await expect.poll(() => colorOf(page, '.b')).toBe(WHITE);
  await page.close();
});

test('a copy is walked again when more is known about its variables', async () => {
  const { page, walks } = await open('late.html');
  expect(walks).toBe(2);
  expect(await mirrorsOf(page, '.a')).toBe(1);
  const companions = await page.evaluate(() =>
    document.adoptedStyleSheets
      .flatMap((sheet) => [...sheet.cssRules])
      .filter((rule) => (rule as CSSStyleRule).selectorText === '.a')
      .map((rule) => (rule as CSSStyleRule).style.getPropertyValue('--x--dmbg')),
  );
  expect(companions, 'it does not get the white of a rule for more elements').toEqual(['1px']);
  await page.close();
});

test('a copy for other media has a mirror of its own', async () => {
  const { page } = await open('media.html');
  const setMedia = (i: number, media: string) =>
    page.evaluate(([i, media]) => (document.querySelectorAll('link')[i]!.media = media), [
      i,
      media,
    ] as const);
  expect(await colorOf(page, '.b')).toBe(WHITE);
  await setMedia(1, '(min-width: 9999px)');
  await expect.poll(() => mirrorsOf(page, '.b'), 'both are in a media block').toBe(0);
  expect(await colorOf(page, '.b'), 'the first one is in use').toBe(WHITE);
  await setMedia(0, '(min-width: 9999px)');
  await expect.poll(() => colorOf(page, '.b')).toBe('rgba(0, 0, 0, 0)');
  await setMedia(1, 'screen');
  await expect.poll(() => colorOf(page, '.b')).toBe(WHITE);
  await page.close();
});

test('what the browser has lost is found for the copy that counts', async () => {
  const { page } = await open('lost.html');
  await expect.poll(() => colorOf(page, '.a')).toBe(WHITE);
  expect(await mirrorsOf(page, '.a')).toBe(1);
  await page.close();
});

test('only a rule that has lost something is walked again', async () => {
  const { page, rules } = await open('lossy.html');
  expect(await colorOf(page, '.a')).toBe(WHITE);
  expect(await colorOf(page, '.b')).toBe(WHITE);
  expect(rules, '4 rules, and one of them again').toBe(5);
  await page.close();
});

test('a rule that lacks a reset by then is walked again too', async () => {
  const { page, rules } = await open('name.html');
  expect(await colorOf(page, '.b')).toBe(WHITE);
  const companion = await page
    .locator('.a')
    .evaluate((element) => getComputedStyle(element).getPropertyValue('--x--dmbg'));
  expect(companion).toBe('1px');
  expect(rules, '3 rules and the one of the next sheet, then .a and .b again').toBe(6);
  await page.close();
});
