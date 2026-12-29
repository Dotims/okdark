import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { engineSettled } from '../../harness/capture.mjs';
import { launchWithExtension } from '../../harness/extension.mjs';
import { decode, pixelAt } from '../../harness/pixels.mjs';
import { DEFAULT_SETTINGS, type Settings } from '../../src/core/settings/schema.ts';

declare const chrome: typeof import('wxt/browser').browser;

const FIXTURES = path.resolve('tests/fixtures');
const [INK, GROUND, PHOTOS] = ['F61-dark-ink', 'F62-light-bg-image', 'F60-text-over-image'];
const TYPES = { html: 'text/html', png: 'image/png', svg: 'image/svg+xml', jpg: 'image/jpeg' };

let server: http.Server;
let requests: { host: string; url: string; headers: http.IncomingHttpHeaders }[] = [];
let ext: Awaited<ReturnType<typeof launchWithExtension>>;

const at = (host: string, file = '') =>
  `http://${host}:${(server.address() as AddressInfo).port}/${file}`;

/** Every site has a second host for some of its files, and no test finds files of another one. */
const page = (host: string) => {
  const [cdn, open] = [at(`cdn.${host}`), at(`cdn.${host}`, 'open/')];
  const icon = `background: url(${cdn}${INK}/search.svg) no-repeat`;
  return `<!doctype html><title>t</title>
<style>
  body { background: url(/${GROUND}/linen.png) }
  p { background: url(${cdn}${GROUND}/dots.png) }
  h2 { background: url(${cdn}${INK}/partner-plate.png); width: 400px; height: 96px }
</style>
<style id="icons">
  i { display: inline-block; height: 40px }
  .icon { ${icon}; width: 40px }
  .mark::before { ${icon}; content: ""; display: inline-block; width: 40px; height: 40px }
  .word { ${icon}; padding-left: 40px }
  .away { ${icon}; width: 40px; overflow: hidden; text-indent: -999px }
  .bar .icon { filter: invert(1) opacity(0.9) }
  .bar .grey { ${icon}; width: 40px; filter: brightness(0) invert(1) }
</style>
<img id="own" width="200" src="/${INK}/wordmark.png">
<img id="other" width="200" src="${cdn}${INK}/partner-plate.png">
<img id="drawn" width="80" src="${cdn}${INK}/search.svg">
<img id="open" width="200" src="${open}${INK}/wordmark-small.png">
<img id="gone" width="80" height="20" src="${cdn}logo-that-is-gone.png">
<img id="moved" width="80" height="20" src="${cdn}moved.png">
<p>Text on a tile</p><h2>Text on a plate</h2>
<i class="icon"></i><i class="mark">Text</i><i class="word">Text</i><i class="away">Text</i>
<div class="bar"><i class="icon"></i><i class="grey"></i></div>`;
};

/** A light plate as a background, and in an <img>. */
const PLATES = `<!doctype html><title>t</title>
<style>
  b, img { display: inline-block; width: 48px; height: 48px } .a, .b { background: url(/${GROUND}/badge.png) }
  .c { background: url(/${GROUND}/badge.png) 0 0 no-repeat }
</style>
<b class="a"></b><img src="/${GROUND}/badge.png" alt="logo">`;

const RING = 'a11 11 0 1 0 22 0a11 11 0 1 0 -22 0m5 0a6 6 0 1 1 12 0a6 6 0 1 1 -12 0';
const WHITE = '<rect width="160" height="40" fill="#fff"/>';
const DRAWN = {
  '/plate.svg': `${WHITE}<path d="M13 20${RING}M69 20${RING}M125 20${RING}" fill="#1a1a1a"/>`,
  '/tile.svg': `${WHITE}<path d="M0 20h160" stroke="#e4e4e4" stroke-width="2"/>`,
};

/** White from one edge to the other, in every way in which a picture goes dark. */
const whites = (host: string) => {
  const plate = `${INK}/partner-plate.png`;
  const other = `url(${at(`cdn.${host}`)}${plate}) 0 0 / 100% 100%`;
  return `<!doctype html><title>t</title>
<style>
  body { margin: 8px; background: #fff } img, b, p { display: block; width: 160px; height: 40px; margin: 0 0 8px }
  #tile { background: url(/tile.svg) } #bare, #text { background: ${other} }
</style>
<img id="drawing" src="/plate.svg"><img id="bitmap" src="/${plate}"><b id="tile"></b>
<img id="turned" src="${at(`cdn.${host}`)}${plate}"><b id="bare"></b><p id="text">Text</p>`;
};

/** Photos under text, with text elsewhere, and with something between them. */
const OVER = `<!doctype html><title>t</title>
<style>
  section { position: relative; width: 600px; height: 160px; color: #222 }
  img, .back { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover }
  .back { background: url(/${PHOTOS}/morning.jpg) center / cover }
  p { position: relative; margin: 0; padding: 30px } .plate { background: #fff }
</style>
<section><img id="under" src="/${PHOTOS}/morning.jpg?1"><div><p>Dark text</p></div></section>
<section><img id="plate" src="/${PHOTOS}/morning.jpg?2"><p class="plate">With a plate</p></section>
<section><img id="alone" src="/${PHOTOS}/morning.jpg?3"></section><p>Below the picture</p>
<section style="color: #fff"><img id="white" src="/${PHOTOS}/morning.jpg?4"><p>White text</p></section>
<section style="color: #ddd"><img id="night" src="/${PHOTOS}/night.jpg"><p>Light text</p></section>
<section><div class="back" id="back"></div><p>Dark text</p></section>`;

/** 400 rules for one icon, most of them in use, and script that adds an element all the time. */
const busy = (host: string) => {
  const icon = `${at(`cdn.${host}`)}${INK}/search.svg`;
  const rules = Array.from({ length: 400 }, (_, i) => `.i${i} { background: url(${icon}) }`);
  const icons = Array.from({ length: 1500 }, (_, i) => `<b class="i${i % 300}"></b>`);
  return `<!doctype html><title>t</title>
<style>b { display: inline-block; width: 20px; height: 20px } ${rules.join('\n')}</style>
<img src="${icon}" alt=""><script>setInterval(() => document.body.append(document.createElement('p')), 20)</script>
${icons.join('')}`;
};

test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url!, `http://${req.headers.host}`);
    if (url.pathname === '/favicon.ico') return void res.writeHead(204).end();
    if (url.pathname === '/') {
      return void res.writeHead(200, { 'content-type': 'text/html' }).end(page(url.hostname));
    }
    if (url.pathname === '/busy') {
      return void res.writeHead(200, { 'content-type': 'text/html' }).end(busy(url.hostname));
    }
    if (url.pathname === '/over') {
      return void res.writeHead(200, { 'content-type': 'text/html' }).end(OVER);
    }
    if (url.pathname === '/whites') {
      const policy = `img-src 'self' http://cdn.${req.headers.host} ${url.search.slice(1)}`;
      const headers = { 'content-type': 'text/html', 'content-security-policy': policy };
      return void res.writeHead(200, headers).end(whites(url.hostname));
    }
    const drawn = DRAWN[url.pathname as keyof typeof DRAWN];
    if (drawn) {
      const size = 'width="160" height="40" viewBox="0 0 160 40"';
      res.writeHead(200, { 'content-type': TYPES.svg });
      return void res.end(`<svg xmlns="http://www.w3.org/2000/svg" ${size}>${drawn}</svg>`);
    }
    if (url.pathname === '/plates') {
      const policy = `img-src 'self' ${url.search.slice(1)}; style-src 'self' 'unsafe-inline'`;
      const headers = { 'content-type': 'text/html', 'content-security-policy': policy };
      return void res.writeHead(200, headers).end(PLATES);
    }
    requests.push({ host: url.hostname, url: url.pathname, headers: req.headers });
    if (url.pathname === '/moved.png') {
      return void res.writeHead(302, { location: `/${INK}/wordmark.png` }).end();
    }
    const isOpen = url.pathname.startsWith('/open/');
    const file = path.join(FIXTURES, url.pathname.replace('/open/', '/'));
    if (!fs.existsSync(file)) return void res.writeHead(404).end();
    const type = TYPES[path.extname(file).slice(1) as keyof typeof TYPES];
    res.writeHead(200, {
      'content-type': type,
      'cache-control': 'max-age=3600',
      'set-cookie': `${req.headers.referer ? 'page' : 'worker'}=1; path=/`,
      ...(isOpen ? { 'access-control-allow-origin': '*' } : {}),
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

const save = (processImages: boolean, more: Partial<Settings> = {}) =>
  ext.worker.evaluate((settings) => chrome.storage.local.set({ settings }), {
    ...DEFAULT_SETTINGS,
    processImages,
    ...more,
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

/** Which pictures are shown as they are, as another one, turned by a filter or under black. */
const shown = (page: Page) =>
  page.evaluate(() => {
    const kind = (picture: string, filter: string) => {
      if (filter !== 'none') return 'turned';
      if (picture.includes('cross-fade')) return 'dimmed';
      return /blob:|data:/.test(picture) ? 'ours' : 'own';
    };
    const image = (id: string) => {
      const { content, filter } = getComputedStyle(document.getElementById(id)!);
      return kind(content, filter);
    };
    const ground = (name: string, part?: string) => {
      const style = getComputedStyle(document.querySelector(name)!, part);
      return kind(style.backgroundImage, style.filter);
    };
    return {
      own: image('own'),
      other: image('other'),
      drawn: image('drawn'),
      open: image('open'),
      gone: image('gone'),
      moved: image('moved'),
      body: ground('body'),
      p: ground('p'),
      h2: ground('h2'),
      icon: ground('.icon'),
      mark: ground('.mark', '::before'),
      word: ground('.word'),
      away: ground('.away'),
    };
  });
/** The page gets a copy only of files that it may read. A filter would turn the text as well. */
const OURS = {
  ...{ own: 'ours', other: 'turned', drawn: 'turned', open: 'ours', gone: 'own', moved: 'own' },
  ...{ body: 'ours', p: 'dimmed', h2: 'dimmed' },
  ...{ icon: 'turned', mark: 'turned', word: 'own', away: 'turned' },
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
        /data:[^"]+/.exec(getComputedStyle(document.getElementById(id)!).content)?.at(0),
      ),
    );
  await expect.poll(async () => (await contents()).filter(Boolean)).toHaveLength(2);
  // one file is one picture, however often it is shown
  const [late, own] = await contents();
  expect(late).toBe(own);
  expect(count('five.test')).toMatchObject({ 'wordmark-small.png': 1 });
});

test('the page gets no copy of a file that it may not read', async () => {
  const page = await visit('seven.test');
  const copies = await page.evaluate(() => {
    const texts = document.adoptedStyleSheets.flatMap((sheet) =>
      [...sheet.cssRules].map((rule) => rule.cssText),
    );
    return new Set(texts.join().match(/(?:data:image|blob:)[^"]+/g)).size;
  });
  // a logo and the texture of its own server, and a file for everybody
  expect(copies).toBe(3);
});

test('a light photo gets darker where the page has dark text on it', async () => {
  const page = await visit('over.test', 'over');
  const looks = () =>
    page.evaluate(() =>
      Object.fromEntries(
        [...document.querySelectorAll('section > [id]')].map((element) => {
          const { filter, backgroundImage } = getComputedStyle(element);
          const share = /[\d.]+\)$/.exec(backgroundImage)?.[0];
          return [element.id, share ? 1 - parseFloat(share) : filter];
        }),
      ),
    );
  await expect.poll(async () => (await looks()).under).toMatch(/^brightness\(0\.3\d*\)$/);
  const { under, back, ...others } = await looks();
  expect(others).toEqual({ plate: 'none', alone: 'none', white: 'none', night: 'none' });
  expect(back).toBeCloseTo(parseFloat(under!.toString().slice(11)), 2);
  expect(count('over.test')).toEqual({ 'morning.jpg': 5, 'night.jpg': 1 });
});

test('an icon that the page itself has turned for a dark bar stays light', async () => {
  const page = await visit('ten.test');
  const filters = await page.evaluate(() =>
    ['.bar .icon', '.bar .grey', ':not(.bar) > .icon'].map(
      (name) => getComputedStyle(document.querySelector(name)!).filter,
    ),
  );
  const ours = 'invert(0.93) hue-rotate(180deg)';
  expect(filters).toEqual(['invert(1) opacity(0.9)', 'brightness(0) invert(1)', ours]);
});

test('a filter for a background comes with its elements and goes with its rule', async () => {
  const page = await visit('eight.test');
  const filter = () =>
    page.evaluate(() => getComputedStyle(document.querySelector('.late')!).filter);
  await page.evaluate(
    (url) => {
      const style = document.createElement('style');
      style.textContent = `.late { width: 40px; height: 40px; background: url(${url}) }`;
      document.head.append(style);
    },
    `${at('cdn.eight.test')}${INK}/search.svg`,
  );
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    document.body.append(Object.assign(document.createElement('div'), { className: 'late' }));
  });
  await expect.poll(filter).toContain('invert');
  await page.evaluate(() => document.head.lastElementChild!.remove());
  await expect.poll(filter).toBe('none');
  expect((await shown(page)).icon).toBe('turned');
  await page.evaluate(() => document.getElementById('icons')!.remove());
  await expect.poll(async () => (await shown(page)).icon).toBe('own');
});

test('a page with many icons that never rests gets them too', async () => {
  const page = await visit('nine.test', 'busy');
  const all = await page.evaluate(() => document.querySelectorAll('b').length);
  const turned = () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll('b')].filter((b) => getComputedStyle(b).filter !== 'none')
          .length,
    );
  await expect.poll(turned, { timeout: 5000 }).toBe(all);
});

/** The grey of the page, and of each picture where it is white. */
async function greys(page: Page) {
  const picture = decode(await page.screenshot());
  const places = await page.evaluate(() =>
    ['img, b, p', 'html'].map((selector) =>
      [...document.querySelectorAll(selector)].map((one) => one.getBoundingClientRect().toJSON()),
    ),
  );
  const at = ({ x, y }: DOMRect) =>
    pixelAt(picture, { x: x + 2, y: y + 2, width: 1, height: 1 }, [0, 0]).colours[0]![0]!;
  return { ground: at(places[1]![0]), pictures: places[0]!.map(at) };
}

const PRESET_GROUNDS = { oled: 0, soft: 27, contrast: 18, default: 18 } as const;
for (const [preset, ground] of Object.entries(PRESET_GROUNDS)) {
  test(`the white of a picture becomes the ground of the page: ${preset}`, async () => {
    await save(true, { preset: preset as Settings['preset'] });
    const page = await visit('eleven.test', 'whites?data:');
    const seen = await greys(page);
    expect(seen.ground).toBe(ground);
    for (const grey of seen.pictures) expect(Math.abs(grey - ground)).toBeLessThan(2);
  });
}

for (const kind of ['data:', 'blob:']) {
  test(`other colours in an open page, with a ${kind} address for each picture`, async () => {
    const page = await visit('twelve.test', `whites?${kind}`);
    /** Notes in every frame which pictures are shown as the page has them. */
    const before = await page.evaluate((kind) => {
      const bare = new Set<string>();
      const look = () => {
        for (const one of document.querySelectorAll('img, b, p')) {
          const { content, backgroundImage, filter } = getComputedStyle(one);
          const isChanged = /data:|blob:|cross-fade/.test(content + backgroundImage);
          if (!isChanged && filter === 'none') bare.add(one.id);
        }
        requestAnimationFrame(look);
      };
      look();
      Object.assign(window, { bare });
      const { content } = getComputedStyle(document.getElementById('drawing')!);
      return content.match(new RegExp(`${kind}[^"]+`))![0];
    }, kind);
    // a darkness that is dragged
    for (const A of [0.19, 0.2, 0.21, 0.22, 0.23, 0.24, 0.25]) await save(true, { params: { A } });
    const isDone = async () => {
      const { ground, pictures } = await greys(page);
      return ground === 34 && pictures.every((grey) => Math.abs(grey - ground) < 2);
    };
    await expect.poll(isDone).toBe(true);
    expect(await page.evaluate(() => [...(window as never as { bare: Set<string> }).bare])).toEqual(
      [],
    );
    // it looks as if it had begun with them
    const fresh = await visit('twelve.test', `whites?${kind}`);
    expect((await page.screenshot()).equals(await fresh.screenshot())).toBe(true);
    // the worker was not asked at every step, and an old picture is not kept
    const kept = Object.keys(await ext.worker.evaluate(() => chrome.storage.session.get()));
    const colours = new Set(
      kept.filter((key) => /^image /.test(key)).map((key) => key.split(' ')[3]),
    );
    expect(colours.size).toBeLessThan(5);
    const isThere = (url: string) =>
      page.evaluate((url) => fetch(url).then(Boolean, () => false), url);
    if (kind === 'blob:') expect(await isThere(before)).toBe(false);
  });
}

// Another picture has an address that the page may refuse: data: is tried first, then blob:.
for (const [allowed, isDark, refused] of [
  ['data:', true, 0],
  ['blob:', true, 1],
  ['', false, 2],
] as const) {
  test(`a page that allows ${allowed || 'nothing but its own files'}`, async () => {
    const page = await ext.context.newPage();
    const reports: string[] = [];
    page.on('console', (message) => reports.push(message.text()));
    await page.goto(at('six.test', `plates?${allowed}`));
    await engineSettled(page);
    /** The colour in the corner of each picture, where the plate was. */
    const corners = async (selector: string) => {
      const boxes = await page.evaluate(
        (selector) =>
          [...document.querySelectorAll(selector)].map((b) => b.getBoundingClientRect().toJSON()),
        selector,
      );
      const colors = [];
      for (const { x, y } of boxes) {
        const png = await page.screenshot({ clip: { x: x + 2, y: y + 2, width: 1, height: 1 } });
        colors.push(pixelAt(decode(png), { x: 0, y: 0, width: 1, height: 1 }, [0, 0]).text);
      }
      return colors;
    };
    // without another picture a filter turns the one of the page
    const plate = isDark ? 'rgb(18, 18, 18)' : 'rgb(31, 31, 31)';
    expect(await corners('b, img')).toEqual([plate, plate]);
    // elements that come later, with the same rule, with another one, and with more than one
    for (const name of ['a', 'b', 'c', 'a other']) {
      await page.evaluate((name) => {
        document.body.append(Object.assign(document.createElement('b'), { className: name }));
      }, name);
    }
    await expect.poll(() => corners('b')).toEqual(Array(5).fill(plate));
    expect(reports).toHaveLength(refused);
  });
}
