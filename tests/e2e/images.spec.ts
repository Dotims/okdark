import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { engineSettled } from '../../harness/capture.mjs';
import { launchWithExtension } from '../../harness/extension.mjs';
import { decode, pixelAt } from '../../harness/pixels.mjs';
import { DEFAULT_SETTINGS } from '../../src/core/settings/schema.ts';

declare const chrome: typeof import('wxt/browser').browser;

const FIXTURES = path.resolve('tests/fixtures');
const [INK, GROUND] = ['F61-dark-ink', 'F62-light-bg-image'];
const TYPES = { html: 'text/html', png: 'image/png', svg: 'image/svg+xml', jpg: 'image/jpeg' };

let server: http.Server;
let requests: { host: string; url: string; headers: http.IncomingHttpHeaders }[] = [];
let ext: Awaited<ReturnType<typeof launchWithExtension>>;

const at = (host: string, file = '') =>
  `http://${host}:${(server.address() as AddressInfo).port}/${file}`;

/** Every site has a second host for some of its files, and no test finds files of another one. */
const page = (host: string) => `<!doctype html><title>t</title>
<style>
  body { background: url(/${GROUND}/linen.png) } p { background: url(${at(`cdn.${host}`)}${GROUND}/dots.png) }
</style>
<img id="own" width="200" src="/${INK}/wordmark.png">
<img id="other" width="200" src="${at(`cdn.${host}`)}${INK}/partner-plate.png">
<img id="drawn" width="80" src="${at(`cdn.${host}`)}${INK}/search.svg">
<img id="gone" width="80" height="20" src="${at(`cdn.${host}`)}logo-that-is-gone.png">
<img id="moved" width="80" height="20" src="${at(`cdn.${host}`)}moved.png">
<p>Text on a tile</p>`;

const STRICT = `<!doctype html><title>t</title>
<style>
  b { display: inline-block; width: 48px; height: 48px } .a, .b { background: url(/${GROUND}/badge.png) }
  .c { background: url(/${GROUND}/badge.png) 0 0 no-repeat }
</style>
<b class="a"></b>`;

test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url!, `http://${req.headers.host}`);
    if (url.pathname === '/favicon.ico') return void res.writeHead(204).end();
    if (url.pathname === '/') {
      return void res.writeHead(200, { 'content-type': 'text/html' }).end(page(url.hostname));
    }
    if (url.pathname === '/strict') {
      const policy = "img-src 'self'; style-src 'self' 'unsafe-inline'";
      const headers = { 'content-type': 'text/html', 'content-security-policy': policy };
      return void res.writeHead(200, headers).end(STRICT);
    }
    requests.push({ host: url.hostname, url: url.pathname, headers: req.headers });
    if (url.pathname === '/moved.png') {
      return void res.writeHead(302, { location: `/${INK}/wordmark.png` }).end();
    }
    const file = path.join(FIXTURES, url.pathname);
    if (!fs.existsSync(file)) return void res.writeHead(404).end();
    const type = TYPES[path.extname(file).slice(1) as keyof typeof TYPES];
    res.writeHead(200, {
      'content-type': type,
      'cache-control': 'max-age=3600',
      'set-cookie': `${req.headers.referer ? 'page' : 'worker'}=1; path=/`,
    });
    res.end(fs.readFileSync(file));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const args = ['--host-resolver-rules=MAP *.test 127.0.0.1'];
  ext = await launchWithExtension({ args: args as never[] });
});

test.afterAll(async () => {
  await ext?.close();
  server?.closeAllConnections();
  server?.close();
});

const save = (processImages: boolean) =>
  ext.worker.evaluate((settings) => chrome.storage.local.set({ settings }), {
    ...DEFAULT_SETTINGS,
    processImages,
  } as unknown as Record<string, unknown>);

test.beforeEach(async () => {
  await save(true);
  await ext.worker.evaluate(() => chrome.storage.session.clear());
  await ext.context.clearCookies();
});
test.afterEach(async () => {
  for (const page of ext.context.pages().slice(1)) await page.close();
  requests = [];
});

async function visit(host: string, file = '') {
  const page = await ext.context.newPage();
  await page.goto(at(host, file));
  await engineSettled(page);
  return page;
}

/** Which pictures of the page are shown as they are, and which as another one. */
const shown = (page: Page) =>
  page.evaluate(() => {
    const kind = (text: string) => (text.includes('blob:') ? 'ours' : 'own');
    const image = (id: string) => kind(getComputedStyle(document.getElementById(id)!).content);
    const ground = (name: string) =>
      kind(getComputedStyle(document.querySelector(name)!).backgroundImage);
    return {
      own: image('own'),
      other: image('other'),
      drawn: image('drawn'),
      gone: image('gone'),
      moved: image('moved'),
      body: ground('body'),
      p: ground('p'),
    };
  });
const OURS = {
  ...{ own: 'ours', other: 'ours', drawn: 'ours', body: 'ours', p: 'ours' },
  ...{ gone: 'own', moved: 'own' },
};
const count = (host: string) => {
  const counts: Record<string, number> = {};
  for (const request of requests) {
    if (request.host !== host) continue;
    const name = path.basename(request.url);
    counts[name] = (counts[name] ?? 0) + 1;
  }
  return counts;
};

test('a file of the page is not loaded again, one of another host once', async () => {
  const page = await visit('one.test');
  expect(await shown(page)).toEqual(OURS);
  const own = { 'wordmark.png': 1, 'linen.png': 1 };
  const other = { 'partner-plate.png': 2, 'search.svg': 2, 'dots.png': 2, 'moved.png': 2 };
  expect(count('one.test')).toEqual(own);
  // the page follows the redirect, the worker does not
  expect(count('cdn.one.test')).toMatchObject({ ...other, 'wordmark.png': 1 });

  // the next pages of this session ask for nothing new
  await page.reload();
  await engineSettled(page);
  expect(await shown(page)).toEqual(OURS);
  expect(await shown(await visit('one.test'))).toEqual(OURS);
  expect(count('one.test')).toEqual(own);
  expect(count('cdn.one.test')).toMatchObject({
    'partner-plate.png': 2,
    'search.svg': 2,
    'dots.png': 2,
  });
});

test('the worker says nothing about the user, and nothing of it reaches the disk', async () => {
  await ext.context.addCookies([{ name: 'session', value: 'secret', url: at('cdn.two.test') }]);
  await visit('two.test');
  const files = requests.filter(({ url }) => url.endsWith('partner-plate.png'));
  expect(files).toHaveLength(2);
  const worker = files.find(({ headers }) => !headers.referer)!;
  for (const name of ['cookie', 'referer', 'origin', 'authorization']) {
    expect(worker.headers, name).not.toHaveProperty(name);
  }
  expect(JSON.stringify(worker)).not.toContain(ext.id);
  const names = (await ext.context.cookies(at('cdn.two.test'))).map(({ name }) => name).sort();
  expect(names).toEqual(['page', 'session']);
  const local = await ext.worker.evaluate(() => chrome.storage.local.get());
  expect(Object.keys(local).filter((key) => /image/.test(key))).toEqual([]);
});

test('with the switch off nothing is asked for and nothing is changed', async () => {
  await save(false);
  const page = await visit('three.test');
  expect(new Set(Object.values(await shown(page)))).toEqual(new Set(['own']));
  expect(count('cdn.three.test')).toMatchObject({
    'partner-plate.png': 1,
    'search.svg': 1,
    'dots.png': 1,
  });
  expect(await ext.worker.evaluate(() => chrome.storage.session.get())).toEqual({});
  // the text is light all the same
  const color = await page.evaluate(() => getComputedStyle(document.querySelector('p')!).color);
  expect(color).not.toBe('rgb(0, 0, 0)');
});

test('the switch works on a page that is open', async () => {
  const page = await visit('four.test');
  await save(false);
  await expect
    .poll(async () => new Set(Object.values(await shown(page))))
    .toEqual(new Set(['own']));
  await save(true);
  await expect.poll(() => shown(page)).toEqual(OURS);
});

test('pictures that come later, and one that the page changes', async () => {
  const page = await visit('five.test');
  await page.evaluate((src) => {
    const late = Object.assign(new Image(), { id: 'late', src, width: 200 });
    document.body.append(late);
    (document.getElementById('own') as HTMLImageElement).src = src;
  }, `/${INK}/wordmark-small.png`);
  const contents = () =>
    page.evaluate(() =>
      ['late', 'own'].map((id) =>
        /blob:[^"]+/.exec(getComputedStyle(document.getElementById(id)!).content)?.at(0),
      ),
    );
  await expect.poll(async () => (await contents()).filter(Boolean)).toHaveLength(2);
  // one file is one picture, however often it is shown
  const [late, own] = await contents();
  expect(late).toBe(own);
  expect(count('five.test')).toMatchObject({ 'wordmark-small.png': 1 });
});

test('a page that names the hosts of its pictures: later elements get them as well', async () => {
  const page = await visit('six.test', 'strict');
  const reports: string[] = [];
  page.on('console', (message) => reports.push(message.text()));
  /** The colour in the corner of each picture, where the plate was. */
  const corners = async () => {
    const boxes = await page.evaluate(() =>
      [...document.querySelectorAll('b')].map((b) => b.getBoundingClientRect().toJSON()),
    );
    const colors = [];
    for (const { x, y } of boxes) {
      const png = await page.screenshot({ clip: { x: x + 2, y: y + 2, width: 1, height: 1 } });
      colors.push(pixelAt(decode(png), { x: 0, y: 0, width: 1, height: 1 }, [0, 0]).text);
    }
    return colors;
  };
  const DARK = 'rgb(18, 18, 18)';
  expect(await corners()).toEqual([DARK]);
  for (const name of ['a', 'b', 'c']) {
    await page.evaluate((name) => {
      document.body.append(Object.assign(document.createElement('b'), { className: name }));
    }, name);
    await page.waitForTimeout(300);
    await expect.poll(async () => new Set(await corners())).toEqual(new Set([DARK]));
  }
  // the policy counts for a rule that had no element before, until the rule is written again
  expect(reports).toHaveLength(1);
});
