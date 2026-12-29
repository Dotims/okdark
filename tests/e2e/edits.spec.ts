import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { engineSettled } from '../../harness/capture.mjs';
import { launchWithExtension } from '../../harness/extension.mjs';
import { startServers } from '../../harness/server.mjs';
import { literalOut, PRESETS } from '../../src/core/color/roles.ts';
import { DEFAULT_SETTINGS } from '../../src/core/settings/schema.ts';

// Style sheets that script makes or changes, also before the engine is there: an extension can come
// to a page that is open already (docs/RUNTIME.md sections 6 and 9).

declare const chrome: typeof import('wxt/browser').browser;

const [WHITE, PINK, GREEN] = ['#ffffff', '#ffdde8', '#ddffe8'].map((c) => darkOf(c));
function darkOf(color: string) {
  return literalOut(color, 'bg', PRESETS.default)!;
}

const LIGHT = '<style>body { background: #fff; color: #222 }</style>';
const page = (head: string, body = '') =>
  `<!doctype html><title>t</title>${head}<div class="a on">a</div><div class="b">b</div>${body}`;
/** Three styles without a text. */
const FILL = `for (const rule of ['body{background:#fff}', '.a{background:#ffdde8}', '.b{background:#ddffe8}']) {
  const style = document.createElement('style');
  document.head.append(style);
  style.sheet.insertRule(rule);
}`;
/** Two styles with one text. Nothing reports what script does to the style of a rule. */
const SAME = `for (const [name, color] of [['.a', '#ffdde8'], ['.b', '#ddffe8']]) {
  const style = document.createElement('style');
  style.textContent = '.x{color:#222}';
  document.head.append(style);
  const [rule] = style.sheet.cssRules;
  rule.selectorText = name;
  rule.style.backgroundColor = color;
}`;

/** Links to a port where nobody listens. */
const stopped = (count: number) =>
  Array.from(
    { length: count },
    (_, i) => `<link rel="stylesheet" href="http://other.test:9/${i}.css">`,
  ).join('');

const PLAYER = `<style>p { background: #ffdde8 } .bar { background: #101418; padding: 9px }
  button { background: #fff; color: #111; border: 0 }</style>
  <p>Text</p><div class="bar"><button class="cta">Play</button></div>`;
const FILES = {
  'light.html': page(LIGHT),
  'plain.html': page(''),
  'filled.html': page('', `<script>${FILL}</script>`),
  'same.html': page('', `<script>${SAME}</script>`),
  'text.html': page('<style id="s">.a { background: #fff } .x { color: #222 }</style>'),
  'media.html': page(
    `${LIGHT}<style id="s" media="screen">@namespace svg url(http://www.w3.org/2000/svg); .x { color: #222 }</style>`,
  ),
  'moving.html': page(`${LIGHT}<style>html { transition: background-color .3s }</style>`),
  'heavy.html': `<!doctype html><html class="day"><title>t</title>${LIGHT}
    <style>html.day { background: #fafafa !important; color-scheme: dark !important }</style>`,
  'named.html': `<!doctype html><html id="a"><title>t</title>${LIGHT}`,
  'player.html': page(
    LIGHT,
    `<x-player></x-player><iframe></iframe><script>
      customElements.define('x-player', class extends HTMLElement {
        constructor() {
          super();
          this.attachShadow({ mode: 'open' }).innerHTML = ${JSON.stringify(PLAYER)};
        }
      });
    </script>`,
  ),
  'address.html': page(
    `${LIGHT}<link rel="stylesheet" href="https://">`,
    '<p style="background: #ffdde8">Text</p>',
  ),
  'stopped-1.html': page(LIGHT + stopped(1)),
  'stopped-3.html': page(LIGHT + stopped(3)),
};

let root: string;
let servers: Awaited<ReturnType<typeof startServers>>;
let ext: Awaited<ReturnType<typeof launchWithExtension>>;

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-edits-'));
  for (const [name, text] of Object.entries(FILES)) fs.writeFileSync(path.join(root, name), text);
  servers = await startServers({ root, ports: [0, 0] });
  const args = ['--host-resolver-rules=MAP *.test 127.0.0.1'];
  ext = await launchWithExtension({ args: args as never[] });
  // the content scripts are registered a moment after the start
  await expect.poll(async () => await groundOf(await open('light.html'), 'body')).toBe(WHITE);
});
test.afterEach(async () => {
  for (const page of ext.context.pages().slice(1)) await page.close();
});
test.afterAll(async () => {
  await ext?.close();
  await servers?.close();
  fs.rmSync(root, { recursive: true, force: true });
});

const at = (host: string, file: string) => `http://${host}:${new URL(servers.a!).port}/${file}`;

async function open(file: string, host = 'open.test') {
  const page = await ext.context.newPage();
  await page.goto(at(host, file));
  await page.waitForTimeout(300);
  return page;
}

const save = (sites: object) =>
  ext.worker.evaluate((settings) => chrome.storage.local.set({ settings }), {
    ...DEFAULT_SETTINGS,
    sites,
  } as unknown as Record<string, unknown>);

/** A page that is open for a while before the extension comes to it. */
async function openEarly(file: string) {
  await save({ 'late.test': { mode: 'off' } });
  await expect
    .poll(() => ext.worker.evaluate(() => chrome.scripting.getRegisteredContentScripts()))
    .toMatchObject([{ excludeMatches: ['*://*.late.test/*'] }, {}]);
  const page = await open(file, 'late.test');
  await save({});
  return page;
}

const groundOf = (page: Page, selector: string) =>
  page.evaluate((one) => getComputedStyle(document.querySelector(one)!).backgroundColor, selector);
const statusOf = async (page: Page) => (await engineSettled(page))!.status;

test('links whose files could not be loaded are no failure of ours', async () => {
  const pages = [];
  for (const name of ['stopped-1', 'stopped-3']) {
    pages.push(await open(`${name}.html`), await openEarly(`${name}.html`));
  }
  await pages[0]!.waitForTimeout(2000);
  for (const page of pages) {
    expect(await groundOf(page, 'body')).toBe(WHITE);
    expect(await statusOf(page)).toMatchObject({ gaveUp: false, counts: { failed: 0, errors: 0 } });
  }
});

test('a link with an address that is none does not hide what comes after it', async () => {
  const page = await open('address.html');
  await expect.poll(() => groundOf(page, 'p')).toBe(PINK);
  expect(await statusOf(page)).toMatchObject({ counts: { errors: 0 } });
});

test('every style that script has filled has a mirror of its own', async () => {
  const early = await openEarly('filled.html');
  await expect.poll(() => groundOf(early, 'body')).toBe(WHITE);
  // the script of another extension: nothing tells of what it does
  const page = await open('plain.html');
  const cdp = await page.context().newCDPSession(page);
  const { frameTree } = await cdp.send('Page.getFrameTree');
  const { executionContextId: contextId } = await cdp.send('Page.createIsolatedWorld', {
    frameId: frameTree.frame.id,
    worldName: 'other',
  });
  await cdp.send('Runtime.evaluate', { contextId, expression: FILL });
  for (const one of [early, page]) {
    await expect.poll(() => groundOf(one, 'body')).toBe(WHITE);
    expect(await groundOf(one, '.a')).toBe(PINK);
    expect(await groundOf(one, '.b')).toBe(GREEN);
  }
});

test('two styles with one text that script has changed before they were seen', async () => {
  const page = await open('same.html');
  await expect.poll(() => groundOf(page, '.a')).toBe(PINK);
  expect(await groundOf(page, '.b')).toBe(GREEN);
});

test('a style that script has edited is not taken for another one with its text', async () => {
  const page = await open('text.html');
  await expect.poll(() => groundOf(page, '.a')).toBe(WHITE);
  await page.evaluate(() => document.querySelector<HTMLStyleElement>('#s')!.sheet!.deleteRule(0));
  await expect.poll(() => groundOf(page, '.a')).toBe('rgba(0, 0, 0, 0)');
  await page.evaluate(() => {
    const style = document.createElement('style');
    style.textContent = document.querySelector('#s')!.textContent;
    document.head.append(style);
  });
  await expect.poll(() => groundOf(page, '.a')).toBe(WHITE);

  const grounds = await page.evaluate(async () => {
    const make = (host: Element) => {
      const shadow = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = 'p { background: #fff } b { color: #333 }';
      shadow.append(style, document.createElement('p'));
      return shadow;
    };
    const pause = () => new Promise((go) => setTimeout(go, 200));
    const first = make(document.querySelector('.a')!);
    await pause();
    first.querySelector('style')!.sheet!.insertRule('p { background: #ffdde8 }', 2);
    await pause();
    const second = make(document.querySelector('.b')!);
    await pause();
    return [first, second].map((one) => getComputedStyle(one.querySelector('p')!).backgroundColor);
  });
  expect(grounds).toEqual([PINK, WHITE]);
});

test('a rule that script puts into a style rule, and takes out again', async () => {
  const page = await open('text.html');
  const edit = (run: 'insertRule' | 'deleteRule') =>
    page.evaluate((run) => {
      const { sheet } = document.querySelector<HTMLStyleElement>('#s')!;
      const rule = sheet!.cssRules[0] as CSSStyleRule;
      if (run === 'insertRule') rule.insertRule('&.on { background: #ffdde8 }', 0);
      else rule.deleteRule(0);
    }, run);
  for (const _ of [1, 2]) {
    await expect.poll(() => groundOf(page, '.a')).toBe(WHITE);
    await edit('insertRule');
    await expect.poll(() => groundOf(page, '.a')).toBe(PINK);
    await edit('deleteRule');
  }
  await expect.poll(() => groundOf(page, '.a')).toBe(WHITE);
});

test('a blend that comes with an edit, in a shadow root', async () => {
  const page = await open('light.html');
  const blend = await page.evaluate(async () => {
    const shadow = document.querySelector('.a')!.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    const photo = document.createElement('img');
    shadow.append(photo);
    shadow.adoptedStyleSheets = [sheet];
    const pause = () => new Promise((go) => setTimeout(go, 300));
    sheet.insertRule('p { background: #ffdde8 }');
    await pause();
    sheet.insertRule('img { mix-blend-mode: multiply }', 1);
    await pause();
    return getComputedStyle(photo).mixBlendMode;
  });
  expect(blend, 'a picture on a dark ground is not multiplied').toBe('normal');
});

test('script edits a style with media and a namespace', async () => {
  const page = await open('media.html');
  for (const color of ['#ffffff', '#ffdde8', '#ddffe8', '#ffffff']) {
    await page.evaluate((color) => {
      const { sheet } = document.querySelector<HTMLStyleElement>('#s')!;
      sheet!.insertRule(`.a { background: ${color} }`, sheet!.cssRules.length);
    }, color);
    await expect.poll(() => groundOf(page, '.a')).toBe(darkOf(color));
  }
  expect(await statusOf(page)).toMatchObject({ gaveUp: false, counts: { errors: 0 } });
});

test('what a page does with its root is not taken for a browser that darkens pages', async () => {
  for (const name of ['moving', 'heavy', 'named']) {
    const page = await openEarly(`${name}.html`);
    await expect.poll(() => groundOf(page, 'body'), name).toBe(WHITE);
    expect(await statusOf(page), name).toMatchObject({ chromeFlag: false, mode: 'smart' });
  }
});

test('a component that script moves into another document, and back again', async () => {
  const page = await open('player.html');
  const inPlayer = () =>
    page.evaluate(() => {
      const frame = document.querySelector('iframe')!.contentDocument!;
      const player = document.querySelector('x-player') ?? frame.querySelector('x-player')!;
      return getComputedStyle(player.shadowRoot!.querySelector('p')!).backgroundColor;
    });
  await expect.poll(inPlayer).toBe(PINK);
  await page.evaluate(async () => {
    const player = document.querySelector('x-player')!;
    document.querySelector('iframe')!.contentDocument!.body.append(player);
    // each of them is a reason to look at everything again
    for (let i = 0; i < 5; i++) {
      player.shadowRoot!.append(document.createElement('style'));
      document.head.append(document.createElement('style'));
      const button = `<button class="cta c${i}">Text</button>`;
      player.shadowRoot!.querySelector('.bar')!.insertAdjacentHTML('beforeend', button);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  });
  expect(await groundOf(page, 'body')).toBe(WHITE);
  await page.evaluate(() => {
    const frame = document.querySelector('iframe')!.contentDocument!;
    document.body.append(frame.querySelector('x-player')!);
  });
  await expect.poll(inPlayer).toBe(PINK);
  expect(await statusOf(page)).toMatchObject({ gaveUp: false, counts: { errors: 0 } });
});
