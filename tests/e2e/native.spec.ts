import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { engineSettled } from '../../harness/capture.mjs';
import { launchWithExtension } from '../../harness/extension.mjs';
import { startServers } from '../../harness/server.mjs';
import { literalOut, PRESETS } from '../../src/core/color/roles.ts';
import { DEFAULT_SETTINGS } from '../../src/core/settings/schema.ts';

// Pages that are dark by themselves (docs/RUNTIME.md section 10), next to light ones on one site.

declare const chrome: typeof import('wxt/browser').browser;

const [WHITE, NIGHT] = ['rgb(255, 255, 255)', 'rgb(16, 18, 27)'];
const darkOf = (color: string) => literalOut(color, 'bg', PRESETS.default)!;
const DARK = darkOf('#fff');
const page = (sheet: string, more = '') =>
  `<!doctype html><title>t</title><link rel="stylesheet" href="${sheet}">${more}<h1>Title</h1><p>Text</p>`;
/** A light ground, and on it a dark part that fills the window but for its edges. */
const framed = (rules: string) =>
  `<!doctype html><title>t</title><style>body { margin: 0; background: #fff } ${rules}
  div { margin: 8px; height: 110vh; background: ${NIGHT}; color: #eee }</style><div>Text</div>`;
/** A dark page that is longer than the window, with something at its end. */
const tall = (more: string) => `<!doctype html><title>t</title><style>
  html { overflow-x: hidden } body { margin: 0; background: ${NIGHT}; color: #eee }
  header, section { height: 110vh } .day { background: #fff; color: #222 }
  .card { width: 300px; height: 400px }</style><header>Title</header>${more}`;
const CARD = '<section><div class="day" style="width: 62%; height: 480px">Text</div></section>';
const LAYER = 'position: fixed; inset: 0; overflow: auto';
const ON_TOP = 'position: absolute; top: 0; left: 0; right: 0';
const edged = (more: string) => `<!doctype html><title>t</title><style>
  :root { color-scheme: dark } body { margin: 0; background: #fff; color: #eee }</style>${more}`;
/** A page whose dark mode is a filter over everything, and once more over its pictures. */
const turned = (head: string) => `<!doctype html><title>t</title>${head}<style>
  html, body { margin: 0; background: #fff; color: #222 }
  .night, .night img { filter: invert(1) hue-rotate(180deg) }
  img { display: block; width: 200px; height: 200px }</style>
  <img src="photo.png"><h1>Title</h1><input>`;

const FILES = {
  'light.html': page('light.css'),
  'dark.html': page('dark.css'),
  // each with a style sheet that nobody has seen before, later than the end of the document
  ...Object.fromEntries(
    [1, 2, 3, 4, 5].map((n) => [`far${n}.html`, page(`OTHER/dark.css?delay=250&n=${n}`)]),
  ),
  'slow.html': page('/light.css', '<p>A page that comes in parts</p>'.repeat(20)),
  'framed.html': framed(':root { color-scheme: dark } body { color: #eee }'),
  'hero.html': framed('body { color: #eee }'),
  'hero-ink.html': framed(':root { color-scheme: dark } body { color: #222 }'),
  'hero-half.html': framed(':root { color-scheme: dark } body { color: #eee } div { width: 50% }'),
  'below.html': tall(
    '<div style="display: contents"><form><section class="day">Text</section></form></div>',
  ),
  ...Object.fromEntries(
    [
      `<div style="${ON_TOP}">`,
      '<div style="float: left; width: 100%">',
      `<div style="${LAYER}">`,
      `<nav style="height: 60px">Menu</nav><div style="${ON_TOP}">`,
      `<div><nav style="height: 60px">Menu</nav><div style="${ON_TOP}">`,
      `<div><div><nav style="height: 60px">Menu</nav><main style="${ON_TOP}">`,
    ].map((outer, i) => [
      `below-${i}.html`,
      tall('').replace('<header>', `${outer}<header>`) + '<section class="day">Text</section>',
    ]),
  ),
  // a light column that is not as wide as the window, and a light section with a light box in it
  'below-6.html': tall(
    '<section style="height: 300vh"><div class="day" style="width: 60%; height: 100%">Text</div></section>',
  ),
  'below-7.html': tall(
    '<section class="day"><div class="day" style="width: 55%; height: 100%">Text</div></section>',
  ),
  'busy.html': tall(
    `<style>${Array.from({ length: 2000 }, (_, i) => `.i${i} { color: rgb(${i % 200}, 9, 9) }`).join('')}</style>
    <section class="day">Text</section>${Array.from({ length: 4000 }, (_, i) => `<i class="i${i % 2000}"></i>`).join('')}`,
  ),
  // a narrow page: the light root is seen on both sides
  'below-8.html': `<!doctype html><html class="day"><title>t</title><style>
    .day { background: #fff } body { background: ${NIGHT}; color: #eee; width: 560px;
    margin: 0 auto; min-height: 100vh }</style><p>Text</p>`,
  // the dark parts lie on a light edge, and nothing says so but the text and the scheme
  'edge-layer.html': edged(
    `<div style="${LAYER}; z-index: -1; background: ${NIGHT}"></div>${'<p>Text</p>'.repeat(30)}`,
  ),
  'edge-rows.html': edged(`<div style="height: 15vh; background: ${NIGHT}">Text</div>`.repeat(20)),
  // it changes its body, and has none for a while
  'bodies.html': `<!doctype html><title>t</title><style>
    body { margin: 0; background: ${NIGHT}; color: #eee }
    .day { background: #fff; color: #222 }</style><h1>Title</h1><script>
    addEventListener('load', () => setTimeout(() => {
      document.body.remove();
      const more = () => document.head.append(document.createElement('meta'));
      for (const delay of [50, 300, 700, 1200, 1800]) setTimeout(more, delay);
      setTimeout(() => {
        document.documentElement.append(document.createElement('body'));
        document.body.className = 'day';
      }, 2400);
    }, 300))</script>`,
  // it is there when somebody comes to it
  'scrolled.html': tall(`<section></section><script>
    addEventListener('scroll', () => (document.querySelector('section').className = 'day'), { once: true });
  </script>`),
  ...Object.fromEntries(
    Object.entries({
      small: '<section><p class="day card">Text</p><button class="day">Text</button></section>',
      cards: CARD + CARD,
      // light from the top of the page to its end, but never half as wide as the window
      sidebar:
        '<section></section><div class="day" style="position: absolute; top: 0; width: 25%; height: 220vh">Text</div>',
      covered: `<main class="day"><section style="background: ${NIGHT}">Text</section></main>`,
      hidden: '<section class="day" style="position: absolute; opacity: 0">Text</section>',
      aside: '<section class="day" style="position: absolute; left: 100vw">Text</section>',
      form: '<form style="min-height: 100vh"><input name="style"><input name="children"></form>',
    }).map(([name, more]) => [`${name}.html`, tall(more)]),
  ),
  // dark while it loads
  'splash.html': `<!doctype html><title>t</title><style>
    body { margin: 0; background: ${NIGHT}; color: #eee }
    .day { min-height: 100vh; background: #fff; color: #222 }</style><div id="root">Loading</div>
    <script>addEventListener('load', () => setTimeout(() => {
      document.querySelector('#root').innerHTML = '<div class="day">Text</div>';
    }, 1500))</script>`,
  // no click, and nothing changes at html or body themselves but an attribute
  ...Object.fromEntries(
    Object.entries({
      app: `app.dataset.theme = 'light'`,
      root: `document.documentElement.dataset.theme = 'light'`,
      state: `view.dataset.state = 'open'`,
      style: `view.style.display = 'block'`,
    }).map(([name, turn]) => [
      `alone-${name}.html`,
      `<!doctype html><title>t</title><style>
      body { margin: 0; background: ${NIGHT}; color: #eee } #app { min-height: 100vh; background: ${NIGHT} }
      [data-theme=light]#app, [data-theme=light] #app { background: #fff; color: #222 }
      #view { display: none; position: absolute; inset: 0; background: #fff; color: #222 }
      #view[data-state=open] { display: block }</style>
      <div id="app">Text<div id="view">View</div></div><i id="bar"></i>
      <script>const [app, view, bar] = ['app', 'view', 'bar'].map((id) => document.getElementById(id));
        const move = () => { bar.style.width = performance.now() % 100 + 'px'; requestAnimationFrame(move) };
        if ('${name}' !== 'style') move();
        window.turn = () => { ${turn} }</script>`,
    ]),
  ),
  // a click leads to a light view, but not at once
  ...Object.fromEntries(
    Object.entries({
      sheet: `document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'light.css' }))`,
      body: `document.body.replaceWith(Object.assign(document.createElement('body'), { className: 'day' }))`,
    }).map(([name, turn]) => [
      `view-${name}.html`,
      `<!doctype html><title>t</title><style>
      body { margin: 0; background: ${NIGHT}; color: #eee }
      body.day { background: #fff; color: #222 }</style><button>Text</button><script>
      document.querySelector('button').onclick = () => {
        history.pushState({}, '', 'other');
        setTimeout(() => ${turn}, 1000);
      };</script>`,
    ]),
  ),
  'turned.html': turned(''),
  // the way a page does it that remembers what its reader has chosen
  'turned-night.html': turned("<script>document.documentElement.className = 'night'</script>"),
  'rival.html': page(
    'dark.css',
    "<script>document.documentElement.setAttribute('data-darkreader-mode', 'dynamic')</script>",
  ),
  'light.css': 'body { background: #fff; color: #222 }',
  'dark.css':
    'body { background: rgb(16, 18, 27); color: #eee } .day body { background: #fff; color: #222 }',
};

let root: string;
let servers: Awaited<ReturnType<typeof startServers>>;
let fixtures: Awaited<ReturnType<typeof startServers>>;
let ext: Awaited<ReturnType<typeof launchWithExtension>>;

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-native-'));
  servers = await startServers({ root, ports: [0, 0] });
  fixtures = await startServers({ ports: [0, 0] });
  const other = `http://other.test:${new URL(servers.b!).port}`;
  for (const [name, text] of Object.entries(FILES)) {
    fs.writeFileSync(path.join(root, name), text.replace('OTHER', other));
  }
  // orange with some noise, so that it is a photo
  const photo = new PNG({ width: 200, height: 200 });
  for (let i = 0; i < photo.data.length; i++) {
    photo.data[i] = i % 4 === 3 ? 255 : [200, 100, 40][i % 4]! + ((i * 7919) % 23) - 11;
  }
  fs.writeFileSync(path.join(root, 'photo.png'), PNG.sync.write(photo));
  const args = ['--host-resolver-rules=MAP *.test 127.0.0.1'];
  ext = await launchWithExtension({ args: args as never[] });
});

test.afterAll(async () => {
  await ext?.close();
  await servers?.close();
  await fixtures?.close();
  fs.rmSync(root, { recursive: true, force: true });
});

const at = (host: string, file: string, { a } = servers) =>
  `http://${host}:${new URL(a!).port}/${file}`;
const ground = (page: Page) => () =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const known = (host: string) => () =>
  ext.worker.evaluate(async (host) => {
    const { verdicts } = await chrome.storage.local.get('verdicts');
    return (verdicts as Record<string, { v: string }> | undefined)?.[host]?.v;
  }, host);

type Frame = { at: number; ground: string; lights: string[]; line: string };
/**
 * Notes what every frame shows. A size that changes in a frame is reported in the same frame, right
 * before it is painted.
 */
function record() {
  const ruler = document.createElement('i');
  const isLight = (color: string) => {
    const [r, g, b, alpha = 1] = color.match(/[\d.]+/g)!.map(Number);
    return alpha > 0.5 && Math.min(r!, g!, b!) > 150;
  };
  window.shown = [];
  const look = () => {
    const fills = [...document.querySelectorAll('html, body, body *')].map((element) => [
      `${element.localName}#${element.id}`,
      getComputedStyle(element).backgroundColor,
    ]);
    window.shown.push({
      at: performance.now(),
      ground: getComputedStyle(document.body).backgroundColor,
      lights: fills.filter(([, fill]) => isLight(fill!)).map(([name]) => name!),
      line: getComputedStyle(document.querySelector('header') ?? ruler).borderBottomColor,
    });
  };
  new ResizeObserver(look).observe(ruler);
  let width = 1;
  const tick = () => {
    if (document.body && !ruler.isConnected) document.body.append(ruler);
    ruler.style.cssText = `position: fixed; height: 1px; width: ${(width ^= 3)}px`;
    requestAnimationFrame(tick);
  };
  tick();
}
/** What was light in one of these frames. */
const lights = (frames: Frame[]) => [...new Set(frames.flatMap(({ lights }) => lights))];

test('light and dark pages of one site, one after the other', async () => {
  const page = await ext.context.newPage();
  const visit = async (file: string) => {
    await page.goto(at('both.test', `${file}.html`));
    await engineSettled(page);
  };
  for (const _ of [1, 2]) {
    await visit('light');
    await expect.poll(ground(page)).toBe(DARK);
    await visit('dark');
    await expect.poll(known('both.test')).toBe('dark');
    expect(await ground(page)()).toBe(NIGHT);
    // the site is known as dark now, and this page of it is not
    await visit('light');
    await expect.poll(ground(page)).toBe(DARK);
    await expect.poll(known('both.test')).not.toBe('dark');
  }
  await page.close();
});

test('a dark page with a light edge around it, and light pages that begin with a dark part', async () => {
  const page = await ext.context.newPage();
  for (const name of ['framed', 'edge-layer', 'edge-rows', 'hero', 'hero-ink', 'hero-half']) {
    await page.goto(`http://${name}.test:${new URL(servers.a!).port}/${name}.html`);
    await engineSettled(page);
    const isDark = !name.startsWith('hero');
    await expect.poll(known(`${name}.test`), name).toBe(isDark ? 'dark' : undefined);
    expect(await ground(page)(), name).toBe(isDark ? WHITE : DARK);
  }
  await page.close();
});

test('a dark page with a light part further down, there from the start or made later', async () => {
  const page = await ext.context.newPage();
  const part = () =>
    page.evaluate(() => getComputedStyle(document.querySelector('.day')!).backgroundColor);
  for (const name of ['below', ...Array.from({ length: 9 }, (_, i) => `below-${i}`)]) {
    await page.goto(at(`${name}.test`, `${name}.html`));
    const { status } = (await engineSettled(page))!;
    expect(status, name).toMatchObject({ native: false, verdict: 'mixed' });
    expect(await part(), name).toBe(DARK);
    expect(await ground(page)(), name).toBe(NIGHT);
  }

  await page.goto(at('scrolled.test', 'scrolled.html'));
  expect((await engineSettled(page))!.status).toMatchObject({ native: true, verdict: 'dark' });
  await page.mouse.move(300, 300);
  await page.mouse.wheel(0, 2000);
  await page.waitForSelector('.day');
  await expect.poll(part).toBe(DARK);
  await page.close();
});

test('a dark page that turns light without a click', async () => {
  const page = await ext.context.newPage();
  for (const name of ['app', 'root', 'state', 'style']) {
    await page.goto(at(`${name}.test`, `alone-${name}.html`));
    expect((await engineSettled(page))!.status, name).toMatchObject({ native: true });
    // the recorder adds an element, and after that there is a pause: what only moves makes none
    await page.evaluate(record);
    await page.waitForTimeout(1500);
    // from here on: before it the view is light too, but hidden
    await page.evaluate(() => {
      window.shown = [];
      (window as unknown as { turn(): void }).turn();
    });
    const status = async () => (await engineSettled(page))!.status;
    await expect.poll(status, name).toMatchObject({ native: false });
    // the recorder writes a style in every frame as well, so that one has to wait for its turn
    if (name !== 'style') {
      expect(lights(await page.evaluate(() => window.shown)), name).toEqual([]);
    }
  }
  await page.close();
});

test('a page with dark and light parts whose body gets another class all the time', async () => {
  const page = await ext.context.newPage();
  await page.goto(at('busy.test', 'busy.html'));
  const looks = async () => ((await engineSettled(page))!.marks as { measures: number }).measures;
  const before = await looks();
  await page.evaluate(async () => {
    for (let i = 0; i < 30; i++) {
      document.body.className = `scrolled-${i}`;
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
  });
  await page.waitForTimeout(1500);
  const during = (await looks()) - before;
  expect(during).toBeGreaterThan(0);
  expect(during).toBeLessThan(15);
  // when it has rested the page is looked at with its last class
  await page.evaluate(() => {
    document.body.className = 'x';
    document.querySelector('.day')!.remove();
    document.body.className = 'y';
  });
  await expect
    .poll(async () => (await engineSettled(page))!.status)
    .toMatchObject({ native: true, verdict: 'dark' });
  await page.close();
});

test('a dark page that gets a light view some time after a click, or after a splash screen', async () => {
  const page = await ext.context.newPage();
  await page.goto(at('splash.test', 'splash.html'));
  expect((await engineSettled(page))!.status).toMatchObject({ native: true, verdict: 'dark' });
  await page.evaluate(record);
  await page.waitForSelector('.day');
  await page.waitForTimeout(500);
  expect(lights(await page.evaluate(() => window.shown))).toEqual([]);

  for (const name of ['view-sheet', 'view-body']) {
    await page.goto(at(`${name}.test`, `${name}.html`));
    expect((await engineSettled(page))!.status, name).toMatchObject({ native: true });
    await page.click('button');
    await page.waitForTimeout(800);
    expect(await ground(page)(), name).toBe(NIGHT);
    await expect.poll(ground(page), name).toBe(DARK);
  }
  await page.close();
});

test('a dark page that has no body for a while, and then a light one', async () => {
  const page = await ext.context.newPage();
  await page.goto(at('bodies.test', 'bodies.html'));
  expect((await engineSettled(page))!.status).toMatchObject({ native: true, verdict: 'dark' });
  await page.waitForSelector('.day', { state: 'attached' });
  await expect.poll(ground(page)).toBe(DARK);
  const { status } = (await engineSettled(page))!;
  expect(status).toMatchObject({ gaveUp: false, counts: { errors: 0 } });
  await page.close();
});

test('a dark page whose light parts are small, covered or not to be seen stays as it is', async () => {
  const page = await ext.context.newPage();
  for (const name of ['small', 'cards', 'sidebar', 'covered', 'hidden', 'aside', 'form']) {
    await page.goto(at(`${name}.test`, `${name}.html`));
    const { status } = (await engineSettled(page))!;
    expect(status, name).toMatchObject({ native: true, verdict: 'dark', counts: { errors: 0 } });
  }
  await page.close();
});

test('a light page of a site that is known as dark is not seen light while it loads', async () => {
  const page = await ext.context.newPage();
  await page.goto(at('mixed.test', 'dark.html'));
  await expect.poll(known('mixed.test')).toBe('dark');
  await page.addInitScript(record);
  await page.goto(at('mixed.test', '__slow-html/slow.html?chunks=6&pause=100'));
  await engineSettled(page);
  const frames = await page.evaluate(() => window.shown);
  expect(frames.length).toBeGreaterThan(20);
  expect(lights(frames)).toEqual([]);
  expect(frames.at(-1)!.ground).toBe(DARK);
  await page.close();
});

test('a dark page that turns light, and dark again', async () => {
  const page = await ext.context.newPage();
  await page.goto(at('turns.test', 'dark.html'));
  await expect.poll(known('turns.test')).toBe('dark');
  const day = (isDay: boolean) =>
    page.evaluate((isDay) => document.documentElement.classList.toggle('day', isDay), isDay);
  for (const _ of [1, 2]) {
    await day(true);
    await expect.poll(ground(page)).toBe(DARK);
    await day(false);
    await expect.poll(ground(page)).toBe(NIGHT);
  }
  expect(await ground(page)()).not.toBe(WHITE);
  await page.close();
});

/** The mean colour of a part of the window, as it is seen. */
async function seen(page: Page, x: number, y: number) {
  const clip = { x, y, width: 40, height: 40 };
  const { data } = PNG.sync.read(await page.screenshot({ clip }));
  return [0, 1, 2].map((k) => {
    const channel = data.filter((_, i) => i % 4 === k);
    return Math.round(channel.reduce((sum, value) => sum + value, 0) / channel.length);
  });
}

test('a page whose dark mode turns all its colours around, but not its pictures', async () => {
  const page = await ext.context.newPage();
  const night = (isNight: boolean) =>
    page.evaluate((is) => document.documentElement.classList.toggle('night', is), isNight);
  const isAsWanted = async (when: string) => {
    const [ground, photo] = [await seen(page, 600, 100), await seen(page, 80, 80)];
    expect(Math.max(...ground), `ground ${when}`).toBeLessThan(60);
    for (const [k, value] of [200, 100, 40].entries()) {
      expect(Math.abs(photo[k]! - value), `photo ${when}: ${photo.join()}`).toBeLessThan(25);
    }
  };
  await page.goto(at('turned.test', 'turned.html'));
  await engineSettled(page);
  await isAsWanted('of the light page');
  for (const _ of [1, 2]) {
    await night(true);
    await expect.poll(ground(page), 'the page is left as it is').toBe(WHITE);
    await isAsWanted('of the turned page');
    await night(false);
    await expect.poll(ground(page)).toBe(DARK);
    await isAsWanted('of the light page again');
  }
  for (const visit of [1, 2]) {
    await page.goto(at('turned.test', 'turned-night.html'));
    expect((await engineSettled(page))!.status).toMatchObject({ native: true, verdict: 'dark' });
    await isAsWanted(`on visit ${visit}`);
    // what is light by itself is dark when it is turned around
    const scheme = () =>
      page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
    await expect.poll(scheme).toBe('normal');
  }
  await page.close();
});

test('a page that Dark Reader has darkened does not count as dark by itself', async () => {
  const page = await ext.context.newPage();
  await page.goto(at('rival.test', 'rival.html'));
  expect((await engineSettled(page))!.status).toMatchObject({ rival: true, native: true });
  await page.waitForTimeout(500);
  expect(await known('rival.test')()).toBeUndefined();
  // without the other extension the same page does
  await page.goto(at('rival.test', 'dark.html'));
  expect((await engineSettled(page))!.status).toMatchObject({ rival: false, native: true });
  await expect.poll(known('rival.test')).toBe('dark');
  await page.close();
});

test('a page that turns light is covered until the text of its style sheet is there', async () => {
  const page = await ext.context.newPage();
  await page.goto(at('far.test', 'far1.html'));
  await expect.poll(known('far.test')).toBe('dark');
  // the site is left as it is now, and nobody has asked for the text of this sheet
  await page.goto(at('far.test', 'far2.html'));
  expect((await engineSettled(page))!.status).toMatchObject({ native: true });
  await page.evaluate(record);
  await page.evaluate(() => document.documentElement.classList.add('day'));
  await expect.poll(ground(page)).toBe(DARK);
  await page.waitForTimeout(400);
  const frames = await page.evaluate(() => window.shown);
  expect(lights(frames)).toEqual([]);
  expect(frames.at(-1)!.ground).toBe(DARK);
  await page.close();
});

test('a dark page is not judged before its style sheet is there', async () => {
  const page = await ext.context.newPage();
  await page.goto(at('late.test', 'far1.html'));
  await expect.poll(known('late.test')).toBe('dark');
  for (const n of [2, 3, 4, 5]) {
    await page.goto(at('late.test', `far${n}.html`));
    const { status, work } = (await engineSettled(page))!;
    expect(await ground(page)()).toBe(NIGHT);
    expect(status).toMatchObject({ native: true, verdict: 'dark' });
    expect(work).toMatchObject({ walks: 0, recalls: 0 });
    expect(await known('late.test')()).toBe('dark');
  }
  await page.close();
});

/** Every property of every element of a page as it is now. */
const everything = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('html, body, body *')].flatMap((element) =>
      [null, '::before', '::after', '::placeholder'].flatMap((part) => {
        const style = getComputedStyle(element, part);
        const place = `${element.localName}#${element.id}${part ?? ''}`;
        return Array.from(style, (name) => `${place} ${name}: ${style.getPropertyValue(name)}`);
      }),
    ),
  );

test('a page with a dark theme for a dark system: the same on every visit, and no second walk', async () => {
  const settings = { ...DEFAULT_SETTINGS, sites: { 'plain.test': { mode: 'off' } } };
  await ext.worker.evaluate((settings) => chrome.storage.local.set({ settings }), settings);
  const page = await ext.context.newPage();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(at('plain.test', 'F13-own-dark-theme/', fixtures));
  // the setting can come a moment after the page
  await expect.poll(() => page.evaluate(() => document.adoptedStyleSheets.length)).toBe(0);
  const wanted = new Set(await everything(page));
  expect(wanted.size).toBeGreaterThan(10_000);
  for (const visit of [1, 2, 3]) {
    await page.goto(at('fern.test', 'F13-own-dark-theme/', fixtures));
    const { status, work } = (await engineSettled(page))!;
    expect(status).toMatchObject({ mode: 'smart', native: true, verdict: 'dark' });
    // nothing is asked of the cache either
    if (visit > 1) expect(work).toMatchObject({ walks: 0, recalls: 0 });
    const now = new Set(await everything(page));
    expect([...wanted.symmetricDifference(now)]).toEqual([]);
  }
  // the same site on a light system
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(ground(page)).toBe(DARK);
  await page.goto(at('fern.test', 'F13-own-dark-theme/', fixtures));
  expect((await engineSettled(page))!.status).toMatchObject({ native: false, verdict: 'light' });
  await expect.poll(ground(page)).toBe(DARK);
  await page.close();
});

test('a light page whose colours change slowly is light, and turns dark in one step', async () => {
  const save = (sites: object) =>
    ext.worker.evaluate((settings) => chrome.storage.local.set({ settings }), {
      ...DEFAULT_SETTINGS,
      sites,
    });
  // right after the installation the worker writes the settings itself
  const scripts = () => ext.worker.evaluate(() => chrome.scripting.getRegisteredContentScripts());
  await expect.poll(async () => (await scripts()).length).toBe(2);
  await save({ 'inbox.test': { mode: 'off' } });
  const page = await ext.context.newPage();
  await page.goto(at('inbox.test', 'F25-keyframes/', fixtures));
  // before the first paint no transition starts
  await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length);
  await page.evaluate(record);
  await save({});
  await expect.poll(ground(page)).toBe(darkOf('#f6f7f9'));
  await page.waitForTimeout(500);
  const seen = await page.evaluate(() => window.shown.map(({ ground }) => ground));
  // it can be covered in between
  const changes = seen.filter(
    (ground, i) => ground !== seen[i - 1] && ground !== 'rgb(18, 18, 18)',
  );
  expect(changes).toEqual(['rgb(246, 247, 249)', darkOf('#f6f7f9')]);
  expect((await engineSettled(page))!.status).toMatchObject({ native: false, verdict: 'light' });
  await page.close();
});

test('a page that switches its own theme: the state follows within a second', async () => {
  const page = await ext.context.newPage();
  await page.goto(at('board.test', 'F53-theme-toggle/', fixtures));
  // it has pressed its own switch, and is dark
  await page.waitForFunction(() => (window as { __ready?: boolean }).__ready);
  await page.evaluate(record);
  const [NIGHT_LINE, DAY_LINE] = ['rgb(44, 55, 67)', literalOut('#dde3ea', 'bd', PRESETS.default)];
  for (const isDay of [true, false, true, false]) {
    const pressed = await page.evaluate(() => {
      window.shown.length = 0;
      document.getElementById('switch')!.click();
      return performance.now();
    });
    await page.waitForTimeout(1000);
    const frames = await page.evaluate(() => window.shown);
    expect(lights(frames)).toEqual([]);
    const [ground, line] = isDay ? [darkOf('#fafbfc'), DAY_LINE] : ['rgb(16, 22, 29)', NIGHT_LINE];
    const reached = frames.find((frame) => frame.ground === ground && frame.line === line);
    expect(reached!.at - pressed).toBeLessThan(1000);
    const { status } = (await engineSettled(page))!;
    expect(status).toMatchObject({ native: !isDay, verdict: isDay ? 'light' : 'dark' });
    expect(frames.at(-1)!.ground).toBe(ground);
  }
  await page.close();
});

declare global {
  interface Window {
    /** What was painted, frame by frame. */
    shown: Frame[];
  }
}
