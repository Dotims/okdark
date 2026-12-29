import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { engineSettled } from '../../harness/capture.mjs';
import { launchWithExtension } from '../../harness/extension.mjs';
import { literalOut, PRESETS } from '../../src/core/color/roles.ts';
import { DEFAULT_SETTINGS } from '../../src/core/settings/schema.ts';

// What the extension asks for (docs/ARCHITECTURE.md section 8): nothing that the policy of a page
// or another extension has stopped, and nothing before the browser has loaded it itself.

declare const chrome: typeof import('wxt/browser').browser;

const FIXTURES = path.resolve('tests/fixtures');
const [INK, GROUND] = ['F61-dark-ink', 'F62-light-bg-image'];
const TYPES: Record<string, string> = { '.png': 'image/png', '.svg': 'image/svg+xml' };

type Seen = { host: string; path: string; byPage: boolean; at: number };

let blocker: string;
let server: http.Server;
let requests: Seen[] = [];
let ext: Awaited<ReturnType<typeof launchWithExtension>>;

const at = (host: string, file = '') =>
  `http://${host}:${(server.address() as AddressInfo).port}/${file}`;

/** Names files of another host in every way that a page has. */
const naming = (host: string) => `<!doctype html><title>t</title>
<link rel="stylesheet" href="${at(host, 'link.css')}">
<style>
  @import url(${at(host, 'import.css')});
  .rule { background: url(${at(host, `${GROUND}/badge.png`)}) }
  div { width: 300px; height: 100px }
</style>
<img src="${at(host, `${INK}/wordmark.png`)}" width="200" height="60" alt="logo">
<div class="rule">Text</div>
<div style="background: url(${at(host, `${INK}/badge.png`)})">Text</div>`;

const SHEETS: Record<string, (host: string) => string> = {
  '/link.css': () => 'body { background: #fff; color: #222 } h1 { color: #333 }',
  '/import.css': () => 'p { color: #444; background: #eee }',
  '/nested.css': () =>
    `@import url(${at('third.test', 'import.css')}); @import url(slow.css); h2 { color: #333 }`,
  '/slow.css': () => 'h1 { color: #333 }',
  // the browser does not tell what a shorthand with var() in it was: the text is read again for it
  '/open.css': () =>
    `h1 { --x: #fedcba; background: var(--x) none; background-size: auto } p { background: url(${GROUND}/badge.png) }`,
};

/** In a closed <details>, and in slots of a box that its shadow root does not show. */
const shut = (rules: string) => `<!doctype html><title>t</title><style>${rules}
  main { min-height: 150vh } .icon { width: 120px; height: 40px }
  .icon { background: url(${at('other.test', `${INK}/wordmark.png`)}) }
  .shut .icon { list-style-image: url(${at('evil.test', `${INK}/badge.png`)}) }
  .shut p { background: url(${at('evil.test', `${GROUND}/badge.png`)}) }
  </style><img src="${at('other.test', `${INK}/badge.png`)}" alt=""><main><div class="icon"></div>
  <details class="shut"><summary>Text</summary><div class="icon"></div><p>Text</p></details>
  <x-open class="shut"><div class="icon"></div><p>Text</p></x-open>
  <x-closed class="shut"><div class="icon"></div><p>Text</p></x-closed></main>
  <script>for (const mode of ['open', 'closed']) {
    const box = document.createElement('div');
    box.style.contentVisibility = 'hidden';
    box.append(document.createElement('slot'));
    document.querySelector('x-' + mode).attachShadow({ mode }).append(box);
  }</script>`;

const PAGES: Record<string, (host: string) => string> = {
  '/stopped': () => naming('evil.test'),
  '/blocked': () => naming('blocked.test'),
  '/loaded': () =>
    `<!doctype html><title>t</title><link rel="stylesheet" href="${at('other.test', 'slow.css')}"><h1>Title</h1>`,
  '/nested': () =>
    `<!doctype html><title>t</title><link rel="stylesheet" href="${at('other.test', 'nested.css')}"><h1>Title</h1><h2>Title</h2><p>Text</p>`,
  '/both': (host) =>
    `<img src="${at('third.test', `${INK}/badge.png`)}" alt="">${PAGES['/nested']!(host)}`,
  '/open': () =>
    `<!doctype html><title>t</title><link rel="stylesheet" crossorigin href="${at('other.test', 'open.css')}"><h1>Title</h1><p>Text</p>`,
  // the icon that is in sight is turned by a filter, and the same rule has an element far below
  '/far': () => `<!doctype html><title>t</title><style>
  .icon { width: 120px; height: 40px; background: url(${at('other.test', `${INK}/wordmark.png`)}) }
  .far { margin-top: 5000px; content-visibility: auto; contain-intrinsic-size: 100px }
  .far .icon { list-style-image: url(${at('evil.test', `${INK}/badge.png`)}) }
  </style><img src="${at('other.test', `${INK}/badge.png`)}" alt=""><div class="icon"></div><div class="far"><div class="icon"></div></div>`,
  // parts that the browser skips although nothing around them says so
  '/shut': () => shut('body { background: #fff; color: #222 }'),
  '/shut-dark': () => shut('body { margin: 0; background: #10121b; color: #eee }'),
  // a link for print that is switched on when it is there, from a site that the page has used before
  '/switched': () =>
    `<!doctype html><title>t</title><img src="${at('other.test', `${INK}/badge.png`)}" alt=""><h1>Title</h1><script>
    setTimeout(() => {
      const link = document.createElement('link');
      Object.assign(link, { rel: 'stylesheet', media: 'print', href: '${at('other.test', 'slow.css')}' });
      link.onload = () => (link.media = 'all');
      document.head.append(link);
    }, 500)</script>`,
  '/gone': () =>
    `<!doctype html><title>t</title><link rel="stylesheet" href="http://other.test:9/a.css"><link rel="stylesheet" href="${at('other.test', 'gone.css')}"><h1>Title</h1>`,
};

test.beforeAll(async () => {
  blocker = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-blocker-'));
  const manifest = {
    manifest_version: 3,
    name: 'blocker',
    version: '1',
    permissions: ['declarativeNetRequest'],
    declarative_net_request: { rule_resources: [{ id: 'r', enabled: true, path: 'rules.json' }] },
  };
  const rule = { id: 1, action: { type: 'block' }, condition: { urlFilter: '||blocked.test' } };
  fs.writeFileSync(path.join(blocker, 'manifest.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(blocker, 'rules.json'), JSON.stringify([rule]));

  server = http.createServer((req, res) => {
    const url = new URL(req.url!, `http://${req.headers.host}`);
    const page = PAGES[url.pathname];
    if (page) {
      const policy = "default-src 'self'; style-src 'self' 'unsafe-inline'";
      const headers = { 'content-type': 'text/html' };
      if (url.pathname === '/stopped') {
        Object.assign(headers, { 'content-security-policy': policy });
      }
      if (/^\/(?:far|shut)/.test(url.pathname)) {
        const only = `img-src ${at('other.test')}`;
        Object.assign(headers, { 'content-security-policy': only });
      }
      return void res.writeHead(200, headers).end(page(url.hostname));
    }
    if (url.pathname === '/favicon.ico') return void res.writeHead(204).end();
    const byPage = !!req.headers.referer;
    requests.push({ host: url.hostname, path: url.pathname, byPage, at: performance.now() });
    const sheet = SHEETS[url.pathname];
    if (sheet) {
      const open = url.pathname === '/open.css' ? { 'access-control-allow-origin': '*' } : {};
      res.writeHead(200, { 'content-type': 'text/css', ...open });
      return void setTimeout(
        () => res.end(sheet(url.hostname)),
        url.pathname === '/slow.css' ? 300 : 0,
      );
    }
    const file = path.join(FIXTURES, url.pathname);
    if (!fs.existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'text/plain' });
    res.end(fs.readFileSync(file));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const args = ['--host-resolver-rules=MAP *.test 127.0.0.1'];
  ext = await launchWithExtension({ args: args as never[], others: [blocker] as never[] });
});

test.afterAll(async () => {
  await ext?.close();
  server?.closeAllConnections();
  server?.close();
  fs.rmSync(blocker, { recursive: true, force: true });
});

const save = (over: object) =>
  ext.worker.evaluate((settings) => chrome.storage.local.set({ settings }), {
    ...DEFAULT_SETTINGS,
    ...over,
  } as unknown as Record<string, unknown>);

test.beforeEach(async () => {
  await save({});
  await ext.worker.evaluate(() => chrome.storage.session.clear());
});
test.afterEach(async () => {
  for (const page of ext.context.pages().slice(1)) await page.close();
  requests = [];
});

async function visit(host: string, file: string) {
  const page = await ext.context.newPage();
  await page.goto(at(host, file));
  await engineSettled(page);
  await page.waitForTimeout(400);
  return page;
}

const from = (host: string) => requests.filter((request) => request.host === host);
const colorOf = (page: Page, selector: string) =>
  page.evaluate((selector) => getComputedStyle(document.querySelector(selector)!).color, selector);

test('what the policy of a page stops is not asked for by the extension', async () => {
  const page = await visit('one.test', 'stopped');
  expect(await colorOf(page, 'div')).not.toBe('rgb(0, 0, 0)');
  expect(from('evil.test')).toEqual([]);
});

test('nor when the extension comes to a page that is open already', async () => {
  await save({ sites: { 'two.test': { mode: 'off' } } });
  await expect
    .poll(() => ext.worker.evaluate(() => chrome.scripting.getRegisteredContentScripts()))
    .toMatchObject([{ excludeMatches: ['*://*.two.test/*'] }, {}]);
  const page = await ext.context.newPage();
  await page.goto(at('two.test', 'stopped'));
  await page.waitForTimeout(300);
  await save({});
  await expect.poll(() => colorOf(page, 'div')).not.toBe('rgb(0, 0, 0)');
  await engineSettled(page);
  await page.waitForTimeout(400);
  expect(from('evil.test')).toEqual([]);
});

test('what another extension blocks is not asked for behind its back', async () => {
  const page = await visit('three.test', 'blocked');
  expect(await colorOf(page, 'div')).not.toBe('rgb(0, 0, 0)');
  expect(from('blocked.test')).toEqual([]);
});

test('a sheet of another site is read once the browser has loaded it', async () => {
  const page = await visit('four.test', 'loaded');
  const asked = from('other.test');
  expect(asked.map(({ byPage }) => byPage)).toEqual([true, false]);
  // the server needs 300 ms for this sheet
  expect(asked[1]!.at - asked[0]!.at).toBeGreaterThan(280);
  expect(await colorOf(page, 'h1')).not.toBe('rgb(51, 51, 51)');
});

test('the text of a sheet that is switched on when it is there is asked for before that', async () => {
  const page = await visit('ten.test', 'switched');
  await expect.poll(() => colorOf(page, 'h1')).not.toBe('rgb(51, 51, 51)');
  await expect.poll(() => colorOf(page, 'h1')).not.toBe('rgb(0, 0, 0)');
  const asked = from('other.test').filter(({ path }) => path === '/slow.css');
  expect(asked.map(({ byPage }) => byPage)).toEqual([true, false]);
  // the server needs 300 ms for this sheet
  expect(asked[1]!.at - asked[0]!.at).toBeLessThan(200);
});

test('what such a sheet imports is read when the browser has loaded something from there', async () => {
  const page = await visit('five.test', 'nested');
  const grey = 'rgb(51, 51, 51)';
  for (const name of ['h1', 'h2']) expect(await colorOf(page, name), name).not.toBe(grey);
  // nothing tells whether the browser has got this one, or a blocker has stopped it
  expect(await colorOf(page, 'p')).toBe('rgb(68, 68, 68)');
  expect(from('third.test').every(({ byPage }) => byPage)).toBe(true);
  expect((await engineSettled(page))!.status.counts).toMatchObject({ failed: 0, pending: 0 });

  const other = await visit('seven.test', 'both');
  expect(await colorOf(other, 'p')).not.toBe('rgb(68, 68, 68)');
});

test('a sheet that the browser could not load is no failure of ours', async () => {
  const page = await visit('six.test', 'gone');
  expect((await engineSettled(page))!.status.counts).toMatchObject({ failed: 0, pending: 0 });
});

test('a sheet with readable rules opens its site too', async () => {
  const page = await visit('eight.test', 'open');
  const surface = () =>
    page.evaluate(() => getComputedStyle(document.querySelector('h1')!).backgroundColor);
  await expect.poll(surface).toBe(literalOut('#fedcba', 'bg', PRESETS.default));
  const badge = ({ path, byPage }: Seen) => path.endsWith('/badge.png') && !byPage;
  await expect.poll(() => from('other.test').filter(badge).length).toBe(1);
});

test('nor what it skips in boxes that only the browser knows', async () => {
  for (const name of ['shut', 'shut-dark']) {
    const page = await visit(`${name}.test`, name);
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(1500);
    expect(from('evil.test'), name).toEqual([]);
    expect((await engineSettled(page))!.status, name).toMatchObject({
      native: name === 'shut-dark',
      counts: { errors: 0 },
    });
  }
});

test('what the browser has not laid out yet is not loaded for the extension', async () => {
  const page = await visit('nine.test', 'far');
  const filter = () =>
    page.evaluate(() => getComputedStyle(document.querySelector('.icon')!).filter);
  await expect.poll(filter).toContain('invert');
  await page.waitForTimeout(500);
  expect(from('evil.test')).toEqual([]);
});
