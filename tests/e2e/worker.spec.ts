import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launchWithExtension } from '../../harness/extension.mjs';
import { startServers } from '../../harness/server.mjs';
import { toHost } from '../../src/core/settings/host.ts';
import { DEFAULT_SETTINGS, type Settings, type SiteRule } from '../../src/core/settings/schema.ts';

declare const chrome: typeof import('wxt/browser').browser;

type Seen = { url: string; headers: http.IncomingHttpHeaders };

let root: string;
let servers: Awaited<ReturnType<typeof startServers>>;
let odd: http.Server;
let oddRequests: Seen[] = [];
let ext: Awaited<ReturnType<typeof launchWithExtension>>;
/** A page of the extension that has no script of its own: it stands for the popup. */
let panel: Page;

const at = (host: string, file = 'page/', server = servers.a) =>
  `http://${host}:${new URL(server!).port}/${file}`;
const oddAt = (host: string, file: string) =>
  `http://${host}:${(odd.address() as AddressInfo).port}/${file}`;

async function openPanel() {
  panel = await ext.context.newPage();
  // Right after a reload of the extension Chrome does not know it for a moment.
  await expect(() => panel.goto(`chrome-extension://${ext.id}/manifest.json`)).toPass();
}

const registered = () => panel.evaluate(() => chrome.scripting.getRegisteredContentScripts());

/** Writes settings the way the popup does, and waits until Chrome has the patterns that follow. */
async function save(over: Partial<Settings>, expected: { matches?: string[]; not?: string[] }) {
  await panel.evaluate((settings) => chrome.storage.local.set({ settings }), {
    ...DEFAULT_SETTINGS,
    ...over,
  });
  const { matches = ['<all_urls>'], not = [] } = expected;
  await expect
    .poll(async () =>
      (await registered()).map((s) => [s.id, s.matches, [...(s.excludeMatches ?? [])].sort()]),
    )
    .toEqual(matches.length ? ['hook', 'engine'].map((id) => [id, matches, [...not].sort()]) : []);
}

const settings = () =>
  panel.evaluate(async () => (await chrome.storage.local.get('settings')).settings as Settings);

const rules = (...hosts: string[]): Record<string, SiteRule> =>
  Object.fromEntries(hosts.map((host) => [host, { mode: 'off' }]));

/** Evaluates in the world of our content scripts, which is where the engine lives. */
async function inOurWorld(page: Page, expression: string): Promise<unknown> {
  const cdp = await page.context().newCDPSession(page);
  const { frameTree } = await cdp.send('Page.getFrameTree');
  let contextId: number | undefined;
  cdp.on('Runtime.executionContextCreated', ({ context }) => {
    const ours = context.origin === `chrome-extension://${ext.id}`;
    if (ours && context.auxData?.frameId === frameTree.frame.id) contextId = context.id;
  });
  await cdp.send('Runtime.enable');
  const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', {
    contextId,
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  await cdp.detach();
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description);
  return result.value;
}

/** Sends a message as the engine of that page would. */
const sendFrom = (page: Page, message: unknown) =>
  inOurWorld(page, `chrome.runtime.sendMessage(${JSON.stringify(message)})`);

/** What has run in this very document: the engine leaves its probe, the hook its mark. */
const running = (page: Pick<Page, 'evaluate'>) =>
  page.evaluate(() => {
    return {
      engine: `okdark:probe:${performance.timeOrigin}` in sessionStorage,
      hook: Symbol.for('okdark.hook') in (CSSStyleSheet.prototype as object),
    };
  });

const runsIn = (page: Pick<Page, 'evaluate'>) =>
  expect.poll(() => running(page)).toEqual({ engine: true, hook: true });
const runsNotIn = async (page: Page) =>
  expect(await running(page)).toEqual({ engine: false, hook: false });

async function visit(url: string) {
  const page = await ext.context.newPage();
  await page.goto(url);
  return page;
}

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-worker-'));
  fs.mkdirSync(path.join(root, 'page'));
  fs.writeFileSync(path.join(root, 'page/index.html'), '<!doctype html><title>t</title><p>text');
  fs.writeFileSync(path.join(root, 'page/a.css'), '.zażółć{color:red}');
  const strict = [
    "default-src 'none'; style-src 'unsafe-inline'",
    "require-trusted-types-for 'script'; trusted-types 'none'",
  ].join('; ');
  fs.mkdirSync(path.join(root, 'strict'));
  fs.writeFileSync(path.join(root, 'strict/index.html'), '<!doctype html><style>a{}</style>');
  fs.writeFileSync(
    path.join(root, 'strict/headers.json'),
    JSON.stringify({ 'index.html': { 'Content-Security-Policy': strict } }),
  );
  servers = await startServers({ root, ports: [0, 0] });

  odd = http.createServer((req, res) => {
    const url = new URL(req.url!, 'http://odd');
    oddRequests.push({ url: req.url!, headers: req.headers });
    const to = url.searchParams.get('to');
    if (to) return void res.writeHead(302, { location: to }).end();
    const type = url.searchParams.get('type') ?? 'text/css';
    res.writeHead(200, { 'content-type': type, 'set-cookie': 'planted=1' });
    if (url.pathname !== '/endless.css') return void res.end('a{color:red}');
    const chunk = Buffer.alloc(256 * 1024, 'x');
    const more = () => {
      while (!res.destroyed && res.write(chunk));
    };
    res.on('drain', more);
    more();
  });
  await new Promise<void>((done) => odd.listen(0, '127.0.0.1', done));

  const args = ['--host-resolver-rules=MAP *.test 127.0.0.1'];
  // The harness is plain JavaScript: TypeScript takes its empty default for never[].
  ext = await launchWithExtension({ args: args as never[] });
  await openPanel();
});

test.afterAll(async () => {
  await ext?.close();
  await servers?.close();
  odd?.closeAllConnections();
  odd?.close();
  fs.rmSync(root, { recursive: true, force: true });
});

test.afterEach(async () => {
  for (const page of ext.context.pages()) if (page !== panel) await page.close();
  oddRequests = [];
});

test('registers both scripts on install, and stores valid settings', async () => {
  await expect.poll(async () => (await registered()).length).toBe(2);
  const common = {
    matches: ['<all_urls>'],
    runAt: 'document_start',
    allFrames: true,
    matchOriginAsFallback: true,
    persistAcrossSessions: true,
  };
  expect(await registered()).toEqual([
    expect.objectContaining({ id: 'hook', js: ['hook.js'], world: 'MAIN', ...common }),
    expect.objectContaining({ id: 'engine', js: ['engine.js'], world: 'ISOLATED', ...common }),
  ]);
  expect(await settings()).toEqual(DEFAULT_SETTINGS);
  await runsIn(await visit(at('site.test')));
});

test('the hook works under any policy of the page, and our world hears it', async () => {
  const page = await visit(at('site.test', 'strict/'));
  await runsIn(page);
  await inOurWorld(
    page,
    `heard = []; for (const type of ['okdark:sheet', 'okdark:root'])
      document.addEventListener(type, (event) => heard.push(event.type))`,
  );
  await page.evaluate(() => {
    document.styleSheets[0]!.insertRule('b{}');
    document.body.attachShadow({ mode: 'closed' });
  });
  expect(await inOurWorld(page, 'heard')).toEqual(['okdark:root', 'okdark:sheet']);
});

test('a site that is off is not injected, its subdomains neither', async () => {
  await save({ sites: rules('site.test') }, { not: ['*://*.site.test/*'] });
  await runsNotIn(await visit(at('site.test')));
  await runsNotIn(await visit(at('a.site.test')));
  await runsIn(await visit(at('notsite.test')));
  await runsIn(await visit(at('other.test')));
});

test('a site switched on runs in its open tab without a reload', async () => {
  await save(
    { sites: rules('site.test', 'b.test') },
    { not: ['*://*.site.test/*', '*://*.b.test/*'] },
  );
  const [page, sub, other] = [
    await visit(at('site.test')),
    await visit(at('a.site.test')),
    await visit(at('b.test')),
  ];
  const origin = await page.evaluate(() => performance.timeOrigin);
  await runsNotIn(page);
  await save({ sites: rules('b.test') }, { not: ['*://*.b.test/*'] });
  await runsIn(page);
  await runsIn(sub);
  await runsNotIn(other);
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(origin);
  await page.reload();
  await runsIn(page);
});

test('a subdomain can be on under a host that is off', async () => {
  const sites = { ...rules('site.test'), 'a.site.test': { mode: 'smart' as const } };
  await save({ sites }, { not: ['*://site.test/*'] });
  await runsNotIn(await visit(at('site.test')));
  await runsIn(await visit(at('a.site.test')));
});

test('on-list mode runs only on listed sites', async () => {
  const sites = { 'site.test': { mode: 'invert' as const }, ...rules('a.site.test') };
  const page = await visit(at('site.test'));
  await save({ listMode: 'on-list' }, { matches: [] });
  await page.reload();
  await runsNotIn(page);
  await save(
    { listMode: 'on-list', sites },
    { matches: ['*://*.site.test/*'], not: ['*://*.a.site.test/*'] },
  );
  await runsIn(page);
  await runsNotIn(await visit(at('a.site.test')));
  await runsNotIn(await visit(at('other.test')));
});

test('the global switch takes the registration away and brings every open tab back', async () => {
  await save({ enabled: false, sites: rules('b.test') }, { matches: [] });
  const [page, off] = [await visit(at('site.test')), await visit(at('b.test'))];
  await runsNotIn(page);
  await save({ sites: rules('b.test') }, { not: ['*://*.b.test/*'] });
  await runsIn(page);
  await runsNotIn(off);
});

test('a frame has the state of its page, whatever the list says about its own site', async () => {
  const ground = () =>
    getComputedStyle(document.body).backgroundColor === 'rgb(255, 255, 255)' ? 'light' : 'dark';
  // a frame that goes to another page has nothing to ask for a moment
  const grounds = (page: Page) =>
    Promise.all(page.frames().map((frame) => frame.evaluate(ground).catch(() => 'moving')));
  const on = { [`site.test`]: { mode: 'smart' as const } };
  const inner = `<style>body { background: #fff }</style><iframe srcdoc="<style>body { background: #fff }</style>"></iframe>`;
  fs.writeFileSync(path.join(root, 'page/inner.html'), `<!doctype html>${inner}`);
  const frame = (host: string) => `<iframe src="${at(host, 'page/inner.html')}"></iframe>`;
  fs.writeFileSync(
    path.join(root, 'page/outer.html'),
    `<!doctype html>${inner}${frame('site.test')}${frame('off.test')}`,
  );

  for (const [over, expected] of [
    [{ sites: rules('off.test') }, { not: ['*://*.off.test/*'] }],
    [{ listMode: 'on-list', sites: on }, { matches: ['*://*.site.test/*'] }],
  ] as const) {
    await save(over, expected as never);
    const page = await visit(at('site.test', 'page/outer.html'));
    await expect.poll(() => grounds(page)).toEqual(Array(6).fill('dark'));
    // one that comes later, and one that goes to another site
    await page.evaluate(
      (src) => {
        const late = document.createElement('iframe');
        late.src = src;
        document.body.append(late);
      },
      at('off.test', 'page/inner.html'),
    );
    await expect.poll(() => grounds(page)).toEqual(Array(8).fill('dark'));
    await page.evaluate(
      (src) => {
        document.querySelectorAll('iframe')[1]!.src = src;
      },
      at('a.off.test', 'page/inner.html'),
    );
    await expect.poll(() => grounds(page)).toEqual(Array(8).fill('dark'));

    const light = await visit(at('off.test', 'page/outer.html'));
    await runsIn(light.frames().find((one) => one.url().includes('//site.test'))!);
    expect(await grounds(light)).toEqual(Array(6).fill('light'));
    await page.close();
    await light.close();
  }
});

test('an event that a page makes up does not ask for the scripts of its frames', async () => {
  await save({ sites: rules('off.test') }, { not: ['*://*.off.test/*'] });
  await ext.worker.evaluate(() => {
    const own = chrome.scripting.executeScript;
    const count = { injected: 0 };
    Object.assign(globalThis, { count });
    chrome.scripting.executeScript = ((how: never) => {
      count.injected++;
      return own(how);
    }) as typeof own;
  });
  const injected = () =>
    ext.worker.evaluate(
      () => (globalThis as unknown as { count: { injected: number } }).count.injected,
    );

  const page = await visit(at('site.test'));
  await page.evaluate((src) => {
    document.body.append(Object.assign(document.createElement('iframe'), { src }));
  }, at('off.test'));
  await expect.poll(() => page.frames().length).toBe(2);
  await runsIn(page.frames()[1]!);
  const before = await injected();
  expect(before).toBeGreaterThan(0);

  await page.evaluate(() => {
    const frame = document.querySelector('iframe')!;
    for (let i = 0; i < 100; i++) frame.dispatchEvent(new Event('load'));
  });
  await page.waitForTimeout(300);
  expect(await injected()).toBe(before);
});

test('site.set: from a page of the extension, and registered when the answer comes', async () => {
  await save({}, {});
  const patterns = await panel.evaluate(async () => {
    const send = (rule: unknown) =>
      chrome.runtime.sendMessage({ t: 'site.set', host: 'site.test', rule });
    const seen = [];
    for (const rule of [{ mode: 'off' }, { mode: 'nonsense' }, { mode: 'off' }, null]) {
      await send(rule);
      const [script] = await chrome.scripting.getRegisteredContentScripts();
      seen.push(script?.excludeMatches ?? []);
    }
    return seen;
  });
  expect(patterns).toEqual([['*://*.site.test/*'], [], ['*://*.site.test/*'], []]);
  expect((await settings()).sites).toEqual({});
});

test('site.set from a website does nothing', async () => {
  await save({}, {});
  const page = await visit(at('site.test'));
  const rule = { mode: 'off' };
  await sendFrom(page, { t: 'site.set', host: 'bank.test', rule }).catch(() => {});
  // The worker answers messages in order: this one was handled later.
  await sendFrom(page, { t: 'cache.get' });
  expect(await settings()).toEqual(DEFAULT_SETTINGS);
});

test('a stopped worker wakes up for a change and registers nothing twice', async () => {
  await save({}, {});
  const cdp = await ext.context.newCDPSession(panel);
  await cdp.send('ServiceWorker.enable');
  const statuses: string[] = [];
  cdp.on('ServiceWorker.workerVersionUpdated', ({ versions }) =>
    statuses.push(...versions.map(({ runningStatus }) => runningStatus)),
  );
  for (const host of ['a.test', 'b.test']) {
    await cdp.send('ServiceWorker.stopAllWorkers');
    await expect.poll(() => statuses.at(-1)).toBe('stopped');
    await save({ sites: rules(host) }, { not: [`*://*.${host}/*`] });
    expect(statuses.at(-1)).toBe('running');
  }
  await cdp.detach();
});

test('a reloaded extension registers again and starts in the open tabs', async () => {
  await save({ sites: rules('b.test') }, { not: ['*://*.b.test/*'] });
  const [page, off] = [await visit(at('site.test')), await visit(at('b.test'))];
  // Without developer mode Chrome does not start an unpacked extension again.
  const admin = await visit('chrome://extensions');
  await admin.evaluate(() => {
    const { developerPrivate } = chrome as unknown as {
      developerPrivate: { updateProfileConfiguration(change: object): Promise<void> };
    };
    return developerPrivate.updateProfileConfiguration({ inDeveloperMode: true });
  });
  await page.evaluate(() => sessionStorage.clear());
  const gone = panel.waitForEvent('close');
  await panel.evaluate(() => chrome.runtime.reload()).catch(() => {});
  await gone;
  await openPanel();
  await expect.poll(async () => (await registered()).length).toBe(2);
  expect((await registered())[0]?.excludeMatches).toEqual(['*://*.b.test/*']);
  await runsIn(page);
  await runsNotIn(off);
});

test('the shortcuts toggle the site and everything', async () => {
  await save({}, {});
  const page = await visit(at('site.test'));
  const press = async (command: string) => {
    // No key press reaches a headless browser from outside: the event is fired in the worker.
    const [worker] = ext.context.serviceWorkers().slice(-1);
    await page.bringToFront();
    await worker!.evaluate(async (name) => {
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      (chrome.commands.onCommand as unknown as { dispatch(...args: unknown[]): void }).dispatch(
        name,
        tab,
      );
    }, command);
  };
  await press('toggle-site');
  await expect.poll(async () => (await settings()).sites).toEqual(rules('site.test'));
  await expect.poll(async () => (await registered())[0]?.excludeMatches).toHaveLength(1);
  await page.reload();
  await runsNotIn(page);
  await press('toggle-site');
  await runsIn(page);
  expect(await settings()).toEqual(DEFAULT_SETTINGS);
  await press('toggle-global');
  await expect.poll(async () => (await registered()).length).toBe(0);
  await press('toggle-global');
  await expect.poll(async () => (await registered()).length).toBe(2);
  const commands = await panel.evaluate(() => chrome.commands.getAll());
  expect(commands.map(({ name }) => name)).toEqual(
    expect.arrayContaining(['toggle-site', 'toggle-global']),
  );
});

test.describe('css.fetch', () => {
  const fetchFrom = (page: Page, url: string) => sendFrom(page, { t: 'css.fetch', url });

  test('gives the text of a sheet on another origin', async () => {
    await save({}, {});
    const page = await visit(at('site.test'));
    const url = at('cdn.test', 'page/a.css', servers.b);
    expect(await fetchFrom(page, url)).toEqual({
      ok: true,
      text: '.zażółć{color:red}',
      finalUrl: url,
    });
    // The two origins of the fixture server are one private host.
    const local = await visit(`${servers.a}/page/`);
    expect(await fetchFrom(local, `${servers.b}/page/a.css`)).toMatchObject({ ok: true });
  });

  test('sends nothing about the user and keeps no cookie', async () => {
    const url = oddAt('cdn.test', 'a.css');
    await ext.context.addCookies([{ name: 'session', value: 'secret', url }]);
    const page = await visit(at('site.test'));
    expect(await fetchFrom(page, url)).toMatchObject({ ok: true });
    const [request] = oddRequests;
    for (const name of ['cookie', 'referer', 'origin', 'authorization']) {
      expect(request?.headers, name).not.toHaveProperty(name);
    }
    expect(JSON.stringify(request)).not.toContain(ext.id);
    const names = (await ext.context.cookies(url)).map(({ name }) => name);
    expect(names).toEqual(['session']);
  });

  test('refuses what the page may not have', async () => {
    const page = await visit(at('site.test'));
    const refused = async (url: string, reason: string) =>
      expect(await fetchFrom(page, url), url).toEqual({ ok: false, reason });
    await refused(`${servers.b}/page/a.css`, 'private host');
    await refused(oddAt('localhost', 'a.css'), 'private host');
    await refused(oddAt('2130706433', 'a.css'), 'private host');
    await refused(oddAt('0177.1', 'a.css'), 'private host');
    await refused(oddAt('[::ffff:7f00:1]', 'a.css'), 'private host');
    await refused('file:///etc/hostname', 'scheme');
    await refused(`chrome-extension://${ext.id}/manifest.json`, 'scheme');
    expect(oddRequests).toEqual([]);
    await refused(at('cdn.test', 'page/index.html', servers.b), 'type');
    await refused(at('cdn.test', 'page/missing.css', servers.b), 'http 404');
    await refused(oddAt('cdn.test', 'a.css?type=text/plain'), 'type');
    await refused('http://nothing-listens-here.test:1/', 'network');
  });

  test('follows no redirect: nothing is asked where it leads', async () => {
    const page = await visit(at('site.test'));
    for (const host of ['127.0.0.1', 'localhost', 'public.test']) {
      const to = encodeURIComponent(oddAt(host, 'a.css'));
      expect(await fetchFrom(page, oddAt('cdn.test', `?to=${to}`)), host).toEqual({
        ok: false,
        reason: 'redirect',
      });
    }
    const { host } = new URL(oddAt('cdn.test', ''));
    expect(oddRequests.map(({ headers }) => headers.host)).toEqual([host, host, host]);
  });

  test('stops at 5 MB', async () => {
    const page = await visit(at('site.test'));
    expect(await fetchFrom(page, oddAt('cdn.test', 'endless.css'))).toEqual({
      ok: false,
      reason: 'too large',
    });
  });

  test('gives an https page nothing over http', async () => {
    await ext.context.route('https://secure.test/', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><p>secure' }),
    );
    const page = await visit('https://secure.test/');
    expect(await fetchFrom(page, oddAt('cdn.test', 'a.css'))).toEqual({
      ok: false,
      reason: 'insecure',
    });
  });
});

test('cache and verdicts belong to the origin that sent them', async () => {
  const entry = { fp: 'f', tpl: 'template' };
  const [page, other] = [await visit(at('site.test')), await visit(at('other.test'))];
  const forged = { origin: new URL(at('other.test')).origin, host: 'other.test' };
  await sendFrom(page, { t: 'cache.put', sheets: { x: entry }, used: [], ...forged });
  expect(await sendFrom(page, { t: 'cache.get', ...forged })).toMatchObject({
    v: 1,
    browser: expect.any(Number),
    sheets: { x: { fp: 'f', tpl: 'template' } },
  });
  expect(await sendFrom(other, { t: 'cache.get' })).toBeNull();

  await sendFrom(page, { t: 'verdict.put', v: 'dark', ...forged });
  await sendFrom(other, { t: 'verdict.put', v: 'light' });
  const { verdicts } = await panel.evaluate(() => chrome.storage.local.get('verdicts'));
  expect(verdicts).toEqual({ 'site.test': { v: 'dark', at: expect.any(Number) } });
});

test('the options page deletes what is kept about the pages, and no setting', async () => {
  await save({ sites: rules('off.test') }, { not: ['*://*.off.test/*'] });
  const page = await visit(at('site.test'));
  await sendFrom(page, { t: 'cache.put', sheets: { x: { fp: 'f', tpl: 't' } }, used: [] });
  await sendFrom(page, { t: 'verdict.put', v: 'dark' });
  const kept = async () => [
    (await sendFrom(page, { t: 'cache.get' })) !== null,
    'verdicts' in (await panel.evaluate(() => chrome.storage.local.get())),
  ];
  expect(await kept()).toEqual([true, true]);

  // a website cannot ask for it
  await sendFrom(page, { t: 'data.clear' }).catch(() => {});
  expect(await kept()).toEqual([true, true]);

  const options = await ext.context.newPage();
  await options.goto(`chrome-extension://${ext.id}/options.html#general`);
  await options.getByRole('button', { name: 'Delete what is kept' }).click();
  await expect(options.getByRole('status')).toHaveText([/^$/, /^Deleted/]);
  expect(await kept()).toEqual([false, false]);
  expect(await settings()).toEqual({ ...DEFAULT_SETTINGS, sites: rules('off.test') });
});

test('the badge marks a degraded page and goes with it', async () => {
  const page = await visit(at('site.test'));
  const status = {
    mode: 'smart',
    native: false,
    verdict: null,
    chromeFlag: false,
    rival: false,
    degraded: true,
    gaveUp: false,
    counts: { ok: 1, failed: 1 },
  };
  const badge = () =>
    panel.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: '*://site.test/*' });
      const key = `status:${tab!.id}`;
      const kept = (await chrome.storage.session.get(key))[key];
      return [await chrome.action.getBadgeText({ tabId: tab!.id! }), kept];
    });
  await sendFrom(page, { t: 'status', status });
  expect(await badge()).toEqual(['!', status]);
  await sendFrom(page, { t: 'status', status: { ...status, degraded: false } });
  expect(await badge()).toEqual(['', { ...status, degraded: false }]);
  for (const [over, mark] of [
    [{ gaveUp: true }, '!'],
    [{}, ''],
    [{ chromeFlag: true }, '!'],
    [{ chromeFlag: true, mode: 'off' }, ''],
    [{ rival: true }, '!'],
    [{ gaveUp: true }, '!'],
  ] as const) {
    await sendFrom(page, { t: 'status', status: { ...status, degraded: false, ...over } });
    expect((await badge())[0], JSON.stringify(over)).toBe(mark);
  }
  await page.reload();
  expect((await badge())[0]).toBe('');
});

test('the toolbar icon follows the site list by rules in the browser', async () => {
  const shown = () =>
    panel.evaluate(
      () =>
        new Promise<unknown[]>((done) =>
          chrome.declarativeContent.onPageChanged.getRules((list) =>
            done(
              list
                .sort((a, b) => a.priority! - b.priority!)
                .map(({ conditions, actions }) => [
                  conditions.map(({ pageUrl }) => pageUrl?.hostSuffix ?? '*'),
                  actions.length,
                ]),
            ),
          ),
        ),
    );
  await save({}, {});
  await expect.poll(shown).toEqual([]);
  const sites = { ...rules('site.test', 'b.test'), 'a.site.test': { mode: 'smart' as const } };
  await save({ sites }, { not: ['*://site.test/*', '*://*.b.test/*'] });
  await expect.poll(shown).toEqual([
    [['.b.test', '.site.test'], 1],
    [['.a.site.test'], 1],
  ]);
  await save({ enabled: false, sites }, { matches: [] });
  await expect.poll(shown).toEqual([[['*'], 1]]);
});

test('Chrome accepts the pattern of every host that toHost() lets through', async () => {
  let seed = 7;
  const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const pieces = ['a', 'com', 'x-1', '_b', '-', '--', '0', '1', '255', '0xg', '1e3', 'xn--a', 'q'];
  const hosts = new Set<string>();
  while (hosts.size < 3_000) {
    const parts = Array.from({ length: 1 + next(5) }, () => pieces[next(pieces.length)]);
    const host = toHost(parts.join('.'));
    if (host) hosts.add(host);
  }
  for (const address of ['[::1]', '[2001:db8::1]', '10.0.0.1']) hosts.add(address);
  const patterns = [...hosts].map((host) =>
    host[0] === '[' ? `*://${host}/*` : `*://*.${host}/*`,
  );
  await save({ sites: rules(...hosts) }, { not: patterns });
});

test('500 sites register quickly', async () => {
  await save({}, {});
  const hosts = Array.from({ length: 500 }, (_, i) => `www.site-${i}.test`);
  const patterns = hosts.map((host) => `*://*.${host}/*`);
  const [worker] = ext.context.serviceWorkers().slice(-1);
  await worker!.evaluate(() => {
    const { scripting } = chrome;
    const update = scripting.updateContentScripts.bind(scripting);
    const times: number[] = [];
    Object.assign(globalThis, { times });
    scripting.updateContentScripts = async (scripts) => {
      const start = performance.now();
      await update(scripts);
      times.push(performance.now() - start);
    };
  });
  await save({ sites: rules(...hosts) }, { not: patterns });
  const times = await worker!.evaluate(() => (globalThis as unknown as { times: number[] }).times);
  console.log(`updateContentScripts with 500 excluded sites: ${times.map((t) => t.toFixed(1))} ms`);
  expect(times).toHaveLength(1);
  await runsNotIn(await visit(at(hosts[250]!)));
  await runsIn(await visit(at('www.site-500.test')));
});
