import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type Page } from '@playwright/test';
import { launchWithExtension } from '../../harness/extension.mjs';
import { readProbe } from '../../harness/probe.mjs';
import { literalOut, PRESETS } from '../../src/core/color/roles.ts';

// What the engine writes for a sheet is kept for the next visit (docs/RUNTIME.md section 12).

const out = (role: 'bg' | 'fg', color: string) => literalOut(color, role, PRESETS.default) ?? color;
const [WHITE, PINK, GREEN, BLUE] = ['#ffffff', '#ffdde8', '#ddffe8', '#dde8ff'].map((color) =>
  out('bg', color),
);

/** Enough rules to be worth it. `color` stands in the middle, where nobody looks at first. */
const sheet = (color: string, last = '.z { margin: 0 }') =>
  [
    ...Array.from({ length: 30 }, (_, i) => `.r${i} { color: rgb(${i}, 0, 0) }`),
    `#a { background: ${color} }`,
    ...Array.from({ length: 30 }, (_, i) => `.s${i} { color: rgb(0, ${i}, 0) }`),
    last,
  ].join('\n');

/** What a server has, by path. `later`: how long everyone but the first one waits. */
type Files = Record<string, { body: string; delay?: number; later?: number }>;
const own: Files = {};
const foreign: Files = {};
const asked: string[] = [];

const serve = (files: Files) =>
  http.createServer((request, response) => {
    const { pathname } = new URL(request.url!, 'http://x');
    const isFirst = !asked.includes(pathname);
    asked.push(pathname);
    const isSheet = pathname.endsWith('.css');
    // a file never comes as fast as from this server
    const { body, delay = isSheet ? 100 : 0, later = delay } = files[pathname] ?? { body: '' };
    setTimeout(
      () => {
        const type = isSheet ? 'text/css' : 'text/html';
        response.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
        response.end(body);
      },
      isFirst ? delay : later,
    );
  });

const servers = [serve(own), serve(foreign)];
let ext: Awaited<ReturnType<typeof launchWithExtension>>;
let a = '';
let b = '';

test.beforeAll(async () => {
  for (const server of servers) {
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  }
  const [first, second] = servers.map((server) => (server.address() as AddressInfo).port);
  [a, b] = [`http://one.test:${first}`, `http://two.test:${second}`];
  const args = ['--host-resolver-rules=MAP *.test 127.0.0.1'];
  ext = await launchWithExtension({ args: args as never[] });
  own['/empty.html'] = { body: '<!doctype html><title>t</title>' };
  await expect.poll(async () => (await visit('/empty.html')).work).not.toBeNull();
});

test.afterAll(async () => {
  await ext?.close();
  for (const server of servers) server.close();
});

type Work = { walks: number; recalls: number };
const workOf = (page: Page) =>
  page.evaluate(() => {
    const text = sessionStorage.getItem(`okdark:probe:${performance.timeOrigin}`);
    return text ? (JSON.parse(text) as { work: Work }).work : null;
  });

async function visit(path: string, wait = 500) {
  const page = await ext.context.newPage();
  await page.goto(a + path);
  await page.waitForTimeout(wait);
  const work = await workOf(page);
  return { page, work };
}

/** A visit that is long enough for the templates to be stored. */
async function stay(path: string) {
  const { page, work } = await visit(path, 2000);
  await page.close();
  return work;
}

const colorOf = (page: Page, selector = '#a') =>
  page.locator(selector).evaluate((element) => getComputedStyle(element).backgroundColor);

/** The cover hides the background pictures of the page by their size. */
const isCovered = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundSize !== 'auto');

const html = (head: string, body = '<div id="a">a</div>') => ({
  body: `<!doctype html><title>t</title>${head}${body}`,
});

// the first one: after a write Chrome counts for a while with the room that there was
test('what Chrome has no room for is not kept, and the page does not notice', async () => {
  own['/full.css'] = { body: sheet('#fff') };
  own['/full.html'] = html('<link rel="stylesheet" href="full.css">');
  const cdp = await ext.context.newCDPSession(await ext.context.newPage());
  const origin = `chrome-extension://${ext.id}`;
  await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: 1 });
  await stay('/full.html');
  const { page, work } = await visit('/full.html', 2000);
  expect(work).toMatchObject({ walks: 1, recalls: 0 });
  expect(await colorOf(page)).toBe(WHITE);
  expect((await readProbe(page))!.status).toMatchObject({ degraded: false, gaveUp: false });

  await cdp.send('Storage.overrideQuotaForOrigin', { origin });
  await stay('/full.html');
  expect(await stay('/full.html')).toMatchObject({ walks: 0, recalls: 1 });
});

test('a second visit walks nothing and has the same colours', async () => {
  own['/same.css'] = { body: sheet('#fff') };
  own['/same.html'] = html('<link rel="stylesheet" href="same.css">');
  expect(await stay('/same.html')).toMatchObject({ walks: 1, recalls: 0 });
  const { page, work } = await visit('/same.html');
  expect(work).toMatchObject({ walks: 0, recalls: 1 });
  expect(await colorOf(page)).toBe(WHITE);
});

test('what is stored can arrive while a long sheet is walked', async () => {
  const long = Array.from({ length: 400 }, (_, i) => sheet('#fff').replaceAll(' {', `.x${i} {`));
  own['/long.css'] = { body: `${long.join('\n')} #a { background: #ddffe8 }`, delay: 0 };
  own['/long.html'] = html('<link rel="stylesheet" href="long.css">');
  const first = await visit('/long.html', 4000);
  expect(first.work).toMatchObject({ walks: 1, recalls: 0 });
  await first.page.close();
  const { page, work } = await visit('/long.html', 1000);
  expect(work).toMatchObject({ recalls: 1 });
  expect(await colorOf(page)).toBe(GREEN);
});

test('a sheet with another size is walked at once', async () => {
  own['/size.css'] = { body: sheet('#fff') };
  own['/size.html'] = html('<link rel="stylesheet" href="size.css">');
  await stay('/size.html');
  own['/size.css'] = { body: sheet('#ffdde8') };
  const { page, work } = await visit('/size.html');
  expect(work).toMatchObject({ walks: 1, recalls: 0 });
  expect(await colorOf(page)).toBe(PINK);
});

test('a change that nothing gives away at first is found when the page rests', async () => {
  own['/middle.css'] = { body: sheet('#ffdde8') };
  own['/middle.html'] = html('<link rel="stylesheet" href="middle.css">');
  await stay('/middle.html');
  own['/middle.css'] = { body: sheet('#ddffe8') };
  const { page, work } = await visit('/middle.html', 300);
  expect(work).toMatchObject({ walks: 0, recalls: 1 });
  await expect.poll(() => colorOf(page), { timeout: 4000 }).toBe(GREEN);
  await page.waitForTimeout(1500);
  const again = await visit('/middle.html');
  expect(again.work).toMatchObject({ walks: 0, recalls: 1 });
  expect(await colorOf(again.page), 'what was found is stored').toBe(GREEN);
});

test('a single rule with many variables is kept, and a change in it is found', async () => {
  const variables = (color: string) => {
    const names = Array.from({ length: 300 }, (_, i) => `--c${i}: rgb(${i % 256}, 0, 0)`);
    names[77] = `--c77: ${color}`;
    return { body: `:root { ${names.join('; ')} }` };
  };
  own['/names.css'] = variables('#ffffff');
  own['/names.html'] = html(
    '<link rel="stylesheet" href="names.css"><style>#a { background: var(--c77) }</style>',
  );
  expect(await stay('/names.html')).toMatchObject({ walks: 2, recalls: 0 });
  const { page, work } = await visit('/names.html');
  expect(work).toMatchObject({ walks: 1, recalls: 1 });
  expect(await colorOf(page)).toBe(WHITE);
  own['/names.css'] = variables('#ffdde8');
  const changed = await visit('/names.html');
  await expect.poll(() => colorOf(changed.page), { timeout: 4000 }).toBe(PINK);
});

test('a hidden sheet has its mirror before its text comes', async () => {
  foreign['/hidden.css'] = { body: sheet('#fff') };
  own['/hidden.html'] = html(`<link rel="stylesheet" href="${b}/hidden.css">`);
  expect(await stay('/hidden.html')).toMatchObject({ walks: 1, recalls: 0 });

  // the page is the first one to ask
  foreign['/hidden.css'] = { body: sheet('#fff'), later: 3000 };
  asked.length = 0;
  const { page, work } = await visit('/hidden.html');
  expect(await colorOf(page)).toBe(WHITE);
  expect(work).toMatchObject({ walks: 0, recalls: 1 });
  expect(await isCovered(page), 'until the text comes').toBe(false);
});

test('a page is not covered until a slow sheet comes whose mirror is known', async () => {
  foreign['/slow.css'] = { body: sheet('#fff') };
  own['/slow.html'] = html(`<script>
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '${b}/slow.css';
    document.head.append(link);
  </script>`);
  expect(await stay('/slow.html')).toMatchObject({ walks: 1, recalls: 0 });

  // a link of a script does not hold the browser up either
  foreign['/slow.css'] = { body: sheet('#fff'), delay: 1300, later: 1300 };
  asked.length = 0;
  const page = await ext.context.newPage();
  await page.goto(`${a}/slow.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);
  expect(await isCovered(page)).toBe(false);
  await expect.poll(() => colorOf(page)).toBe(WHITE);
  // the report comes 250 ms after the colour
  await expect.poll(() => workOf(page)).toMatchObject({ walks: 0, recalls: 1 });
});

test('a hidden sheet that has changed is walked when its text is there', async () => {
  foreign['/changed.css'] = { body: sheet('#fff') };
  own['/changed.html'] = html(`<link rel="stylesheet" href="${b}/changed.css">`);
  await stay('/changed.html');
  foreign['/changed.css'] = { body: sheet('#dde8ff') };
  const { page } = await visit('/changed.html');
  await expect.poll(() => colorOf(page)).toBe(BLUE);
});

test('a long text in the page is kept at once, for all pages in the same folder', async () => {
  const many = Array.from({ length: 40 }, (_, i) => sheet('#fff').replaceAll(' {', `.x${i} {`));
  const text = `${many.join('\n')} #a { background: #fff url(dot.png) }`;
  const late = '<link rel="stylesheet" href="late.css"><script>0</script>';
  own['/late.css'] = { body: '#b { color: red }' };
  own['/films/watch'] = html(`${late.replace('late', '/late')}<style>${text}</style>`);
  expect(await stay('/films/watch?v=1')).toMatchObject({ walks: 2, recalls: 0 });
  const { page, work } = await visit('/films/watch?v=2');
  expect(work).toMatchObject({ walks: 1, recalls: 1 });
  expect(await colorOf(page)).toBe(WHITE);
  const picture = () =>
    page.locator('#a').evaluate((element) => getComputedStyle(element).backgroundImage);
  expect(await picture()).toBe(`url("${a}/films/dot.png")`);
  // the same address is another file there
  own['/other/watch'] = own['/films/watch']!;
  const other = await visit('/other/watch');
  expect(other.work).toMatchObject({ walks: 2, recalls: 0 });
});

test('a short text in the page is kept when it comes a second time', async () => {
  const late = '<link rel="stylesheet" href="late.css">';
  own['/late.css'] = { body: '#b { color: red }' };
  // the parser waits for the link before it comes to the text
  own['/text.html'] = html(`${late}<script>0</script><style>${sheet('#fff')}</style>`);
  expect(await stay('/text.html')).toMatchObject({ walks: 2, recalls: 0 });
  expect(await stay('/text.html')).toMatchObject({ walks: 2, recalls: 0 });
  const { page, work } = await visit('/text.html');
  expect(work).toMatchObject({ walks: 1, recalls: 1 });
  expect(await colorOf(page)).toBe(WHITE);
  // script edits it: from then on it is a sheet like no other
  await page.evaluate(() => {
    const { sheet } = document.querySelector('style')!;
    sheet!.insertRule('#a { background: #ddffe8 }', sheet!.cssRules.length);
  });
  await expect.poll(() => colorOf(page)).toBe(GREEN);
});

test('a text in the page whose rules script changes to something else on each visit', async () => {
  // nothing reports a change of the style of a rule
  const names = Array.from({ length: 40 }, (_, i) => `--c${i}: rgb(${i}, 0, 0)`);
  own['/late.css'] = { body: '#b { color: red }' };
  own['/theme.html'] = html(`<link rel="stylesheet" href="late.css"><script>
    const style = document.createElement('style');
    style.textContent = ${JSON.stringify(`:root { ${names.join('; ')} } ${sheet('#fff')}
      #a { background: var(--c7) }`)};
    document.head.append(style);
    style.sheet.cssRules[0].style.setProperty('--c7', new URLSearchParams(location.search).get('c'));
  </script>`);
  const see = (color: string) => visit(`/theme.html?c=%23${color}`, 300);
  for (const _ of [1, 2]) {
    expect(await stay('/theme.html?c=%23ffdde8')).toMatchObject({ walks: 2, recalls: 0 });
  }
  const same = await see('ffdde8');
  expect(same.work).toMatchObject({ walks: 1, recalls: 1 });
  expect(await colorOf(same.page)).toBe(PINK);
  const other = await see('ddffe8');
  await expect.poll(() => colorOf(other.page), { timeout: 4000 }).toBe(GREEN);
  await other.page.waitForTimeout(1500);
  // it is a new text now: what is kept at once would show the wrong colour when it changes again
  expect(await stay('/theme.html?c=%23ddffe8')).toMatchObject({ walks: 2, recalls: 0 });
  const again = await see('ddffe8');
  expect(again.work).toMatchObject({ walks: 1, recalls: 1 });
  expect(await colorOf(again.page)).toBe(GREEN);
});

test('what script has changed is not stored', async () => {
  own['/edited.css'] = { body: sheet('#fff') };
  const script = `<script>
    const { sheet } = document.querySelector('link');
    sheet.insertRule('#a { background: #ffdde8 }', sheet.cssRules.length);
  </script>`;
  own['/edited.html'] = html(
    '<link rel="stylesheet" href="edited.css">',
    `<div id="a">a</div>${script}`,
  );
  await stay('/edited.html');
  own['/edited.html'] = html('<link rel="stylesheet" href="edited.css">');
  const { page, work } = await visit('/edited.html');
  expect(work).toMatchObject({ walks: 1, recalls: 0 });
  expect(await colorOf(page)).toBe(WHITE);
});

test('a kept template without a reset that is needed now is walked again', async () => {
  const names = sheet('var(--x)', '#b { --x: 1px }');
  own['/first.css'] = { body: '#a { --x: #ffdde8 }' };
  own['/names.css'] = { body: names };
  const body = '<div id="a">a<div id="b">b</div></div>';
  own['/alone.html'] = html('<link rel="stylesheet" href="names.css">', body);
  own['/after.html'] = html(
    '<link rel="stylesheet" href="first.css"><link rel="stylesheet" href="names.css">',
    body,
  );
  await stay('/alone.html');
  const { page, work } = await visit('/after.html');
  expect(work).toMatchObject({ walks: 2, recalls: 0 });
  const companion = await page
    .locator('#b')
    .evaluate((element) => getComputedStyle(element).getPropertyValue('--x--dmbg'));
  expect(companion).toBe('1px');
});

test('a shorthand that the browser has lost needs no second request', async () => {
  const lost = '#a { --y: #fff; border: 1px solid; background: var(--y); background-size: 3px }';
  own['/lost.css'] = { body: sheet('#dde8ff', lost) };
  own['/lost.html'] = html('<link rel="stylesheet" href="lost.css">');
  await stay('/lost.html');
  asked.length = 0;
  const { page } = await visit('/lost.html', 1000);
  expect(asked.filter((path) => path === '/lost.css')).toHaveLength(1);
  expect(await colorOf(page)).toBe(WHITE);
});

test('a short sheet is kept too when it has lost a shorthand', async () => {
  const lost = '#a { --y: #fff; border: 1px solid; background: var(--y); background-size: 3px }';
  own['/brief.css'] = { body: lost };
  own['/brief.html'] = html('<link rel="stylesheet" href="brief.css">');
  await stay('/brief.html');
  asked.length = 0;
  const { page, work } = await visit('/brief.html', 1000);
  expect(asked.filter((path) => path === '/brief.css')).toHaveLength(1);
  expect(work).toMatchObject({ walks: 0, recalls: 1 });
  expect(await colorOf(page)).toBe(WHITE);
});
