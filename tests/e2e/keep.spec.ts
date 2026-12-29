import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launchWithExtension } from '../../harness/extension.mjs';
import { startServers } from '../../harness/server.mjs';
import { literalOut, PRESETS, type Role } from '../../src/core/color/roles.ts';

// Buttons on grounds that were dark already, and on ones that were light (docs/RUNTIME.md
// section 16).

const out = (role: Role, color: string) => literalOut(color, role, PRESETS.default) ?? color;
const SURFACE = out('bg', '#ffffff');
const WHITE = 'rgb(255, 255, 255)';
const INK = 'rgb(17, 17, 17)';
const BLUE = 'rgb(11, 87, 208)';
const YELLOW = 'rgb(255, 210, 0)';

const CSS = `body { margin: 0; background: #fff; color: #222; font: 16px sans-serif }
.row { padding: 12px }
.btn { display: inline-block; padding: 8px 14px; border-radius: 6px; text-decoration: none }
.white { background: #fff; color: #111 } .white:hover { background: #eee }
.black { background: #111; color: #fff }
.blue { background: #0b57d0; color: #fff }
.yellow { background: #ffd200; color: #111 }
.dark { background: #1b1f3b; color: #fff }
.black-page { background: #121212; color: #fff }
.vivid { background: #e4002b }
.fade { background: linear-gradient(90deg, #0b1450, #2436a0); color: #fff }
.hero { position: relative; height: 90px; color: #fff }
.shade { position: absolute; inset: 0; background: #0a2a43 }
.hero .row { position: relative }
.top { position: absolute; inset: 0 0 auto; color: #fff }
.under { background: #07304f; height: 90px }`;
const KINDS = ['white', 'black', 'blue', 'yellow'];
const buttons = KINDS.map((kind) => `<a href="#" class="btn ${kind}">${kind}</a>`).join(' ');
const row = (id = '') => `<div class="row" id="${id}">${buttons}</div>`;

let root: string;
let servers: Awaited<ReturnType<typeof startServers>>;
let ext: Awaited<ReturnType<typeof launchWithExtension>>;

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-keep-'));
  for (const name of ['cliff.png', 'anchor.png']) {
    fs.copyFileSync(path.join('tests/fixtures/F63-drawn', name), path.join(root, name));
  }
  servers = await startServers({ root, ports: [0, 0] });
  ext = await launchWithExtension({});
});

test.afterAll(async () => {
  await ext?.close();
  await servers?.close();
  fs.rmSync(root, { recursive: true, force: true });
});

/** What the engine has caught. After 3 of them it would leave the page alone. */
const failures: string[] = [];
test.afterEach(() => expect(failures.splice(0)).toEqual([]));

let count = 0;
async function open(body: string, css = '', before?: () => void): Promise<Page> {
  const name = `page-${++count}.html`;
  const html = `<!doctype html><title>t</title><style>${CSS}\n${css}</style><body>${body}`;
  fs.writeFileSync(path.join(root, name), html);
  const page = await ext.context.newPage();
  await page.setViewportSize({ width: 900, height: 700 });
  if (before) await page.addInitScript(before);
  page.on('console', (message) => {
    if (message.text().startsWith('okdark')) failures.push(message.text());
  });
  await page.goto(new URL(name, servers.a!).href);
  return page;
}

const styleOf = (page: Page, selector: string, name: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), name);
/** Background and text of a button. */
const look = async (page: Page, selector: string) =>
  Promise.all(['background-color', 'color'].map((name) => styleOf(page, selector, name)));
const lineOf = (page: Page, selector: string) => styleOf(page, selector, 'box-shadow');

const GROUNDS = {
  'a dark section': `<section class="dark">${row('it')}</section>`,
  'one as dark as a page of ours': `<section class="black-page">${row('it')}</section>`,
  'a vivid one': `<section class="vivid">${row('it')}</section>`,
  'a gradient': `<section class="fade">${row('it')}</section>`,
  'a part that lies over a dark one': `<header class="top">${row('it')}</header><div class="under"></div>`,
  'a picture beside it': `<section class="hero"><div class="shade"></div>${row('it')}</section>`,
};
for (const [name, body] of Object.entries(GROUNDS)) {
  test(`buttons keep the colours of the page on ${name}`, async () => {
    const page = await open(body);
    await expect.poll(() => look(page, '#it .white')).toEqual([WHITE, INK]);
    expect(await look(page, '#it .blue')).toEqual([BLUE, WHITE]);
    expect(await look(page, '#it .yellow')).toEqual([YELLOW, INK]);
    expect(await look(page, '#it .black')).toEqual([INK, WHITE]);
    await page.close();
  });
}

test('on a page that was light a button gets dark, and a strong light colour stays', async () => {
  const page = await open(row('it'));
  await expect.poll(() => look(page, '#it .yellow')).toEqual([YELLOW, INK]);
  expect(await look(page, '#it .white')).toEqual([SURFACE, out('fg', '#111111')]);
  expect(await look(page, '#it .blue')).toEqual([BLUE, WHITE]);
  await page.close();
});

test('a page that has set no text colour, and has a dark theme with a ground like ours', async () => {
  // its text has the white of our dark scheme
  const page = await open(
    `<header class="bar">${row('it')}</header>`,
    'body { color: initial } .bar { background: #fff } .bar.night { background: #121212 }',
  );
  await expect.poll(() => lineOf(page, '#it .black')).toContain('inset');
  expect(await look(page, '#it .white')).toEqual([SURFACE, out('fg', '#111111')]);
  await page.close();
});

test('a dark button on a page that was light gets a line, but not while it has the focus', async () => {
  const page = await open(
    `${row('it')}<section class="dark">${row('there')}</section>`,
    '.black:focus-visible { box-shadow: 0 0 0 4px #ff0000 }',
  );
  await expect.poll(() => lineOf(page, '#it .black')).toContain('inset');
  for (const kind of ['white', 'blue', 'yellow']) {
    expect(await lineOf(page, `#it .${kind}`)).toBe('none');
  }
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  expect(await lineOf(page, '#it .black')).not.toContain('inset');
  await page.close();
});

test('the states of a kept button are the ones of the page', async () => {
  const page = await open(GROUNDS['a dark section']);
  await expect.poll(() => look(page, '#it .white')).toEqual([WHITE, INK]);
  await page.hover('#it .white');
  await expect
    .poll(() => styleOf(page, '#it .white', 'background-color'))
    .toBe('rgb(238, 238, 238)');
  await page.close();
});

test('a text that has its colour from outside of the button can be read', async () => {
  const page = await open(
    `<section class="vivid"><a href="#" class="btn own" id="it">Buy</a></section>`,
    '.own { background: #fff; color: inherit }',
  );
  await expect.poll(() => look(page, '#it')).toEqual([WHITE, 'rgb(34, 34, 34)']);
  await page.close();
});

test('a bar that gets a ground of its own while the page is scrolled', async () => {
  const page = await open(
    `<header class="top bar">${row('it')}</header><div class="under"></div>${'<p>text</p>'.repeat(80)}`,
    `.bar { position: fixed } .bar.solid { background: #fff; color: #222 }`,
  );
  const bar = (isSolid: boolean) =>
    page.evaluate((isSolid) => {
      document.querySelector('.bar')!.classList.toggle('solid', isSolid);
    }, isSolid);
  await expect.poll(() => look(page, '#it .white')).toEqual([WHITE, INK]);
  await bar(true);
  await expect.poll(() => look(page, '#it .white')).toEqual([SURFACE, out('fg', '#111111')]);
  await bar(false);
  await expect.poll(() => look(page, '#it .white')).toEqual([WHITE, INK]);
  await page.close();
});

test('a bar whose own ground turns light while the page is scrolled', async () => {
  const page = await open(
    `<header class="dark bar">${row('it')}</header>${'<p>text</p>'.repeat(80)}`,
    '.bar { position: sticky; top: 0 } .bar.solid { background: #fff; color: #222 }',
  );
  const bar = (isSolid: boolean) =>
    page.evaluate((isSolid) => {
      document.querySelector('.bar')!.classList.toggle('solid', isSolid);
    }, isSolid);
  for (let i = 0; i < 2; i++) {
    await expect.poll(() => look(page, '#it .white')).toEqual([WHITE, INK]);
    await bar(true);
    await expect.poll(() => look(page, '#it .white')).toEqual([SURFACE, out('fg', '#111111')]);
    await bar(false);
  }
  await page.close();
});

const PHOTOS = `.card { position: relative; float: left; width: 160px; height: 90px; margin: 4px;
  background: #fff } .card img { position: absolute; inset: 0; width: 100%; height: 100% }
  .on { position: absolute; left: 10px; top: 10px }`;
const cards = (count: number, inside: string) =>
  `<div class="card"><img src="cliff.png" alt="">${inside}</div>`.repeat(count);
const fillsOf = (page: Page, selector: string) =>
  page
    .locator(selector)
    .evaluateAll((all) => [...new Set(all.map((one) => getComputedStyle(one).backgroundColor))]);

test('buttons on more pictures than are looked at', async () => {
  const page = await open(cards(100, '<a href="#" class="btn white on">Buy</a>'), PHOTOS);
  await expect.poll(() => fillsOf(page, '.card .white')).toEqual([WHITE]);
  await page.close();
});

test('a theme of the page that comes with a class of the root element', async () => {
  const page = await open(
    `<section class="part">${row('it')}</section>`,
    '.part { background: #f4f4f4 } .night .part { background: #1b1f3b; color: #fff }',
  );
  await expect.poll(() => look(page, '#it .white')).toEqual([SURFACE, out('fg', '#111111')]);
  await page.evaluate(() => document.documentElement.classList.add('night'));
  await expect.poll(() => look(page, '#it .white')).toEqual([WHITE, INK]);
  await page.evaluate(() => document.documentElement.classList.remove('night'));
  await expect.poll(() => look(page, '#it .white')).toEqual([SURFACE, out('fg', '#111111')]);
  await page.close();
});

test('a menu that is opened later', async () => {
  const page = await open(
    `<p>text</p><nav class="dark menu">${row('it')}</nav>`,
    '.menu { display: none } .menu.open { display: block }',
  );
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('.menu')!.classList.add('open'));
  await expect.poll(() => look(page, '#it .white')).toEqual([WHITE, INK]);
  await page.close();
});

test('a menu that is opened after many buttons that the page has removed again', async () => {
  const page = await open(
    '<main></main>',
    '.menu, .shut { display: none } .open { display: block }',
  );
  await page.evaluate(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    for (let i = 0; i < 40; i++) {
      const buttons = Array.from(
        { length: 15 },
        (_, n) => `<a href="#" class="shut v${i}-${n}">x</a>`,
      );
      document.querySelector('main')!.innerHTML = buttons.join('');
      await frame();
    }
  });
  await page.evaluate(
    async (html) => {
      document.querySelector('main')!.innerHTML = html;
      await new Promise((resolve) => setTimeout(resolve, 100));
      document.querySelector('.menu')!.classList.add('open');
    },
    `<section class="dark menu">${row('it')}</section>`,
  );
  await expect.poll(() => look(page, '#it .white')).toEqual([WHITE, INK]);
  await page.close();
});

test('what the page removes while nothing is painted is let go', async () => {
  const name = 'hidden-frame.html';
  fs.writeFileSync(path.join(root, name), `<!doctype html><style>${CSS}</style><ul></ul>`);
  // a frame of another site gets no animation frames while it is not shown
  const source = new URL(name, servers.a!);
  source.hostname = 'localhost';
  const page = await open(`<iframe src="${source.href}" style="display: none"></iframe>`);
  const frame = page.frames()[1]!;
  await expect
    .poll(() => frame.evaluate(() => document.adoptedStyleSheets.length))
    .toBeGreaterThan(0);
  type Rows = { rows: WeakRef<Element>[] };
  await frame.evaluate(async () => {
    const rows = ((window as unknown as Rows).rows = [] as WeakRef<Element>[]);
    for (let i = 0; i < 600; i++) {
      const row = document.createElement('li');
      document.querySelector('ul')!.replaceChildren(row);
      rows.push(new WeakRef(row));
      // every one is reported alone
      await new Promise<void>((resolve) => queueMicrotask(resolve));
    }
  });
  const client = await ext.context.newCDPSession(frame);
  await client.send('HeapProfiler.collectGarbage');
  const left = await frame.evaluate(
    () => (window as unknown as Rows).rows.filter((row) => row.deref()).length,
  );
  expect(left).toBeLessThan(300);
  await page.close();
});

test('a button that comes into view over something that it is not in', async () => {
  const page = await open(`<div style="height:2000px"></div>${GROUNDS['a picture beside it']}`);
  await page.waitForTimeout(300);
  await page.locator('#it').scrollIntoViewIfNeeded();
  await expect.poll(() => look(page, '#it .white')).toEqual([WHITE, INK]);
  await page.close();
});

test('buttons that script adds, also in a shadow root', async () => {
  const page = await open('<div id="host"></div><section class="dark" id="late"></section>');
  await page.waitForTimeout(300);
  await page.evaluate(
    ([css, html]) => {
      document.getElementById('late')!.innerHTML = html!;
      const inside = document.getElementById('host')!.attachShadow({ mode: 'open' });
      inside.innerHTML = `<style>${css}</style><section class="dark">${html}</section>`;
    },
    [CSS, row()],
  );
  for (const place of ['#late', '#host section']) {
    await expect.poll(() => look(page, `${place} .white`)).toEqual([WHITE, INK]);
  }
  await page.close();
});

for (const gap of [0, 3000]) {
  test(`a button that comes into a dark part leaves the one in a light part ${gap}px below alone`, async () => {
    const cta = '<a href="#" class="btn white cta">x</a>';
    const page = await open(
      `<section class="band" style="background: #0b1f3a"></section>
      <div style="height: ${gap}px"></div>
      <section class="band light" style="background: #f4f6fa">${cta}</section>`,
      '.band { padding: 12px }',
    );
    const light = () => look(page, '.light .cta');
    const ours = [SURFACE, out('fg', '#111111')];
    await expect.poll(light).toEqual(ours);
    // after the look at everything
    await page.waitForTimeout(400);
    await page.evaluate((html) => (document.querySelector('.band')!.innerHTML = html), cta);
    await page.waitForTimeout(400);
    expect(await light()).toEqual(ours);
    await page.close();
  });
}

test('components with the same selectors, when the ground in all of them changes', async () => {
  const page = await open(
    '<x-card></x-card><x-card></x-card><x-card></x-card>',
    ':root { --hero: #0b1f3a } [data-theme=day] { --hero: #f4f6fa }',
    () => {
      const css = `.hero { background: var(--hero); padding: 12px } .cta { background: #fff; color: #111 }`;
      const html = `<style>${css}</style><div class="hero"><a href="#" class="cta">x</a></div>`;
      class Card extends HTMLElement {
        constructor() {
          super();
          this.attachShadow({ mode: 'open' }).innerHTML = html;
        }
      }
      customElements.define('x-card', Card);
    },
  );
  const fills = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('x-card')].map(
        (card) => getComputedStyle(card.shadowRoot!.querySelector('.cta')!).backgroundColor,
      ),
    );
  await expect.poll(fills).toEqual([WHITE, WHITE, WHITE]);
  await page.evaluate(() => (document.documentElement.dataset.theme = 'day'));
  await expect.poll(fills).toEqual([SURFACE, SURFACE, SURFACE]);
  await page.close();
});

for (const name of ['grows', 'is cut'] as const) {
  test(`an endless list that ${name}, where every row has a class of its own`, async () => {
    const page = await open('<section class="dark"></section>', 'article { padding: 6px }');
    await page.evaluate(async (isCut) => {
      const list = document.querySelector('section')!;
      for (let i = 0; i < 900; i += 20) {
        const rows = Array.from(
          { length: 20 },
          (_, n) => `<article class="post-${i + n}"><a href="#" class="btn white">x</a></article>`,
        );
        if (isCut) for (const row of [...list.children].slice(20)) row.remove();
        list.insertAdjacentHTML('beforeend', rows.join(''));
        await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
      }
    }, name === 'is cut');
    for (const row of ['.post-0', '.post-899']) {
      await expect.poll(() => look(page, `${row} .btn`)).toEqual([WHITE, INK]);
    }
    const rules = await page.evaluate(
      () =>
        document.adoptedStyleSheets.flatMap((sheet) =>
          [...sheet.cssRules].filter((rule) => /post-\d+.*light/s.test(rule.cssText)),
        ).length,
    );
    if (name === 'is cut') expect(rules).toBeLessThan(600);
    else expect(rules).toBeGreaterThanOrEqual(900);
    await page.close();
  });
}

test('a button or a line that script gives one more class', async () => {
  const page = await open(
    `<a href="#" class="btn yellow">x</a> <a href="#" class="btn black">x</a>
     <section class="dark row"><i class="line"></i></section>`,
    '.line { display: block; border-top: 1px solid #fff } .open { outline-offset: 1px }',
  );
  const seen = async () => [
    ...(await look(page, '.yellow')),
    /inset/.test(await lineOf(page, '.black')),
    await styleOf(page, '.line', 'border-top-color'),
  ];
  const kept = [YELLOW, INK, true, WHITE];
  await expect.poll(seen).toEqual(kept);
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    for (const one of document.querySelectorAll('.btn, .line')) one.classList.add('open');
  });
  await page.waitForTimeout(300);
  expect(await seen()).toEqual(kept);
  await page.close();
});

const NIGHT = '#0b1f3a';
const DAY = '#f4f6fa';
const heroOf = (first: string, then: string) => `:root { --hero: ${first} }
.band { background: var(--hero); padding: 12px } .cta { background: #fff; color: #111 }
[data-theme=other], .other { --hero: ${then} }
.slow { transition: background-color 0.3s }`;
const BAND = '<section class="band"><a href="#" class="cta">x</a></section>';
const COMPONENT = '<section class="band"><div id="host"></div></section>';
const TURNS: Record<string, [body: string, turn: (color: string) => void]> = {
  'the class of something around it': [
    `<div class="theme">${BAND}</div>`,
    () => document.querySelector('.theme')!.classList.add('other'),
  ],
  'data-theme of something around it': [
    `<div class="theme">${BAND}</div>`,
    () => ((document.querySelector('.theme') as HTMLElement).dataset.theme = 'other'),
  ],
  'the class of something around it, slowly': [
    `<div class="theme">${BAND.replace('band', 'band slow')}</div>`,
    () => document.querySelector('.theme')!.classList.add('other'),
  ],
  'the style of something around it': [
    `<div class="theme">${BAND}</div>`,
    (color) => (document.querySelector('.theme') as HTMLElement).style.setProperty('--hero', color),
  ],
  'its own data-theme': [
    BAND,
    () => ((document.querySelector('.band') as HTMLElement).dataset.theme = 'other'),
  ],
  'its own style': [
    BAND,
    (color) => ((document.querySelector('.band') as HTMLElement).style.background = color),
  ],
  'the class of a new body': [
    BAND,
    () => {
      document.body.replaceWith(document.body.cloneNode(true));
      setTimeout(() => document.body.classList.add('other'), 300);
    },
  ],
  'its own class, with the button in a component': [
    COMPONENT,
    () => document.querySelector('.band')!.classList.add('other'),
  ],
};
const HEROES = heroOf(NIGHT, DAY);
const OURS = [SURFACE, out('fg', '#111111')];
const OF_PAGE = [WHITE, INK];
const SIDES = [
  { from: 'dark', to: 'light', first: NIGHT, then: DAY, before: OF_PAGE, after: OURS },
  { from: 'light', to: 'dark', first: DAY, then: NIGHT, before: OURS, after: OF_PAGE },
];
for (const { from, to, first, then, before, after } of SIDES) {
  for (const [name, [body, turn]] of Object.entries(TURNS)) {
    test(`a ${from} part that turns ${to} with ${name}`, async () => {
      const page = await open(body, heroOf(first, then), () => {
        addEventListener('DOMContentLoaded', () => {
          const inside = document.getElementById('host')?.attachShadow({ mode: 'open' });
          if (inside)
            inside.innerHTML =
              '<style>.cta { background: #fff; color: #111 }</style><a href="#" class="cta">x</a>';
        });
      });
      await expect.poll(() => look(page, '.cta')).toEqual(before);
      await page.waitForTimeout(300);
      await page.evaluate(turn, then);
      await expect.poll(() => look(page, '.cta')).toEqual(after);
      await page.close();
    });
  }
}

test('a white button on a dark part that shows its changes slowly', async () => {
  const page = await open(
    `<header class="part"><a href="#" class="cta">Go</a></header><p>White page</p>
     <script>void getComputedStyle(document.querySelector('.part')).color</script>`,
    `:root { --hero: #0b1f3a }
     .part { padding: 30px; color: #fff; background: var(--hero); transition: all 0.3s }
     .cta { display: inline-block; padding: 10px 20px; background: #fff; color: #111 }`,
  );
  // whether something is styled under the cover is a matter of luck, mostly it is when it loads again
  for (let i = 0; i < 4; i++) {
    await page.reload();
    await page.waitForTimeout(700);
    expect(await look(page, '.cta')).toEqual([WHITE, INK]);
  }
  await page.close();
});

test('a fade of the page goes on while everything is looked at', async () => {
  const page = await open(
    `<p class="moving">x</p>${row('it')}`,
    '.moving { background: rgb(0, 0, 0); transition: background-color 1.5s } .moving.on { background: rgb(0, 0, 60) }',
  );
  await expect.poll(() => look(page, '#it .yellow')).toEqual([YELLOW, INK]);
  await page.waitForTimeout(500);
  const before = (await looksOf(page)).all;
  const { blue, took } = await page.evaluate(async () => {
    const moving = document.querySelector('.moving')!;
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const start = performance.now();
    const end = new Promise<number>((resolve) =>
      moving.addEventListener('transitionend', () => resolve(performance.now() - start)),
    );
    moving.classList.add('on');
    await wait(50);
    document.head.insertAdjacentHTML('beforeend', '<style>.new { color: #123 }</style>');
    await wait(400);
    const [, , blue] = getComputedStyle(moving).backgroundColor.match(/\d+/g)!.map(Number);
    return { blue, took: await end };
  });
  expect((await looksOf(page)).all).toBeGreaterThan(before);
  expect(blue).toBeGreaterThan(3);
  expect(blue).toBeLessThan(57);
  expect(took).toBeGreaterThan(1400);
  await page.close();
});

test('a large dark part that gets another colour from script in every frame', async () => {
  const page = await open(
    `<section class="band">${'<p>text <a href="#" class="cta">x</a></p>'.repeat(400)}</section>`,
    HEROES,
  );
  await expect.poll(() => look(page, '.cta')).toEqual(OF_PAGE);
  await page.waitForTimeout(500);
  const before = (await looksOf(page)).ms;
  const took = await page.evaluate(async () => {
    const band = document.querySelector('.band') as HTMLElement;
    const start = performance.now();
    for (let i = 0; i < 60; i++) {
      band.style.background = `rgb(${i}, 20, 50)`;
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return performance.now() - start;
  });
  await page.waitForTimeout(1200);
  // a look rests 20 times as long as it took
  expect((await looksOf(page)).ms - before).toBeLessThan(took / 5);
  expect(await look(page, '.cta')).toEqual(OF_PAGE);
  await page.close();
});

test('a dark part in a component that turns light slowly', async () => {
  const page = await open('<main class="theme"><div id="host"></div></main>', HEROES, () => {
    addEventListener('DOMContentLoaded', () => {
      document.getElementById('host')!.attachShadow({ mode: 'open' }).innerHTML =
        `<style>.band { background: var(--hero); padding: 12px; transition: background-color 0.3s }
         .cta { background: #fff; color: #111 }</style>
         <section class="band"><a href="#" class="cta">x</a></section>`;
    });
  });
  await expect.poll(() => look(page, '.cta')).toEqual(OF_PAGE);
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('.theme')!.classList.add('other'));
  await expect.poll(() => look(page, '.cta')).toEqual(OURS);
  await page.close();
});

test('a black button in a dark part that turns light', async () => {
  const page = await open(
    `<section class="band"><a href="#" class="btn black">x</a></section>`,
    heroOf('#0b3a6f', DAY),
  );
  const button = async () => [
    ...(await look(page, '.black')),
    /inset/.test(await lineOf(page, '.black')),
  ];
  await expect.poll(button).toEqual([INK, WHITE, false]);
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('.band')!.classList.add('other'));
  await expect.poll(button).toEqual([INK, WHITE, true]);
  await page.close();
});

const LOADING: Record<string, string> = {
  'a dark part': `<section class="dark loading" id="it">${buttons}</section>`,
  'a box in a dark part': `<section class="dark"><div class="box loading" id="it">${buttons}</div></section>`,
  'a box in a light part': `<div class="box loading" id="it">${buttons}</div>`,
};
for (const [name, body] of Object.entries(LOADING)) {
  test(`${name} that loses one of its classes`, async () => {
    const page = await open(body, '.loading { cursor: wait }');
    const seen = async () => [
      ...(await look(page, '#it .white')),
      ...(await look(page, '#it .yellow')),
      /inset/.test(await lineOf(page, '#it .black')),
    ];
    const isLight = name.includes('light');
    const kept = [...(isLight ? OURS : OF_PAGE), YELLOW, INK, isLight];
    await expect.poll(seen).toEqual(kept);
    await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector('.loading')!.classList.remove('loading'));
    await page.waitForTimeout(300);
    expect(await seen()).toEqual(kept);
    await page.close();
  });
}

const looksOf = (page: Page) =>
  page.evaluate(() => {
    const text = sessionStorage.getItem(`okdark:probe:${performance.timeOrigin}`)!;
    return JSON.parse(text).looks as { all: number; some: number; ms: number };
  });

/** Changes something in 90 frames, and gives the number of looks that it led to. */
async function looksAt(page: Page, change: (i: number) => void) {
  const looks = async () => {
    const { all, some } = await looksOf(page);
    return all + some;
  };
  await page.waitForTimeout(500);
  const before = await looks();
  await page.evaluate(`(async () => {
    const change = ${change};
    for (let i = 0; i < 90; i++) {
      change(i);
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  })()`);
  await page.waitForTimeout(1200);
  return (await looks()) - before;
}

// the pauses double up to 1 s: 7 of them fit in here, and one look in every frame would be 90
const BUSY: Record<string, (i: number) => void> = {
  'moves something around a dark part': (i) =>
    ((document.querySelector('.theme') as HTMLElement).style.transform = `translateY(${i % 9}px)`),
  'changes a class of html': (i) => document.documentElement.classList.toggle('even', i % 2 === 0),
};
for (const [name, change] of Object.entries(BUSY)) {
  test(`a page that ${name} all the time`, async () => {
    const page = await open(`<div class="theme">${BAND}</div>`, HEROES);
    await expect.poll(() => look(page, '.cta')).toEqual(OF_PAGE);
    expect(await looksAt(page, change)).toBeLessThan(15);
    await page.close();
  });
}

test('the choice stays the same however often the page changes', async () => {
  const page = await open(`${row('it')}<section class="dark">${row('there')}</section>`);
  await expect.poll(() => look(page, '#there .white')).toEqual([WHITE, INK]);
  await expect.poll(() => lineOf(page, '#it .black')).toContain('inset');
  const seen = await page.evaluate(async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const style = document.createElement('style');
      style.textContent = `.x${i} { color: red }`;
      document.head.append(style);
      document.body.append(document.querySelector('#it')!.cloneNode(true));
      await new Promise((resolve) => setTimeout(resolve, 25));
      const all = [...document.querySelectorAll('#it a, #there a')].slice(0, 8);
      seen.add(all.map((one) => getComputedStyle(one).backgroundColor).join());
    }
    return [...seen];
  });
  expect(seen).toHaveLength(1);
  await page.close();
});

const probeOf = (page: Page) =>
  page.evaluate(() => {
    const text = sessionStorage.getItem(`okdark:probe:${performance.timeOrigin}`);
    return text ? (JSON.parse(text) as { work: { walks: number; recalls: number } }).work : null;
  });
const PALE = '<a href="#" class="btn pale">pale</a>';
const TWO = `<div class="row">${PALE}</div><section class="dark">${row('there')}</section>`;
const PALE_CSS = '.pale { background: #dfe3ea; color: #111 }';
type Schemes = { schemes: Set<string> };
const watchPale = () => {
  const schemes = ((window as unknown as Schemes).schemes = new Set<string>());
  const look = () => {
    const pale = document.querySelector('.pale');
    if (pale) schemes.add(getComputedStyle(pale).colorScheme);
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
};
/** A pale button on a page that was light, and a white one on a dark ground. */
const expectBoth = async (page: Page) => {
  const pale = [out('bg', '#dfe3ea'), out('fg', '#111111')];
  await expect.poll(() => look(page, '.pale')).toEqual(pale);
  expect(await look(page, '#there .white')).toEqual([WHITE, INK]);
  // it was never kept, also not while its ground had no colour of ours yet
  const schemes = await page.evaluate(() => [...(window as unknown as Schemes).schemes]);
  expect(schemes).not.toContain('light');
};

test('what an earlier visit has written for a sheet comes after the first look', async () => {
  fs.writeFileSync(path.join(root, 'hidden.css'), CSS + PALE_CSS);
  const link = `<link rel="stylesheet" href="${new URL('hidden.css', servers.b!).href}">`;
  fs.writeFileSync(path.join(root, 'hidden.html'), `<!doctype html><title>t</title>${link}${TWO}`);
  const address = new URL('hidden.html', servers.a!).href;
  const first = await ext.context.newPage();
  await first.goto(address);
  await first.waitForTimeout(2500);
  await first.close();

  // the worker has no time to answer
  const busy = ext.worker.evaluate(() => {
    for (const end = Date.now() + 3000; Date.now() < end;);
  });
  const page = await ext.context.newPage();
  await page.addInitScript(watchPale);
  await page.goto(address);
  await busy;
  await expect.poll(() => probeOf(page)).toMatchObject({ walks: 0, recalls: 1 });
  await expectBoth(page);
  await page.close();
});

test('a sheet that takes long to walk is there after the first look', async () => {
  const more = Array.from({ length: 30_000 }, (_, i) => `.x${i} { color: rgb(${i % 200}, 0, 0) }`);
  fs.writeFileSync(path.join(root, 'long.css'), `${more.join('\n')}\n${CSS}${PALE_CSS}`);
  const page = await open('<p>text</p>', '', watchPale);
  await page.waitForTimeout(300);
  await page.evaluate((html) => {
    document.querySelector('style')!.remove();
    document.body.innerHTML = html;
    const link = document.createElement('link');
    Object.assign(link, { rel: 'stylesheet', href: 'long.css' });
    document.head.append(link);
  }, TWO);
  await expectBoth(page);
  await page.close();
});

type Moves = { moves: string[] };
const countMoves = () => {
  const moves: string[] = ((window as unknown as Moves).moves = []);
  document.addEventListener('transitionrun', ({ target, propertyName }) => {
    moves.push(`${(target as Element).className} ${propertyName}`);
  });
};
const movesOf = (page: Page) => page.evaluate(() => (window as unknown as Moves).moves);

test('a kept button does not fade in, and moves again later', async () => {
  const page = await open(
    GROUNDS['a dark section'],
    '.btn { transition: background-color 0.4s, color 0.4s }',
    countMoves,
  );
  await expect.poll(() => look(page, '#it .white')).toEqual([WHITE, INK]);
  await expect.poll(() => styleOf(page, '#it .white', 'transition-duration')).toBe('0.4s, 0.4s');
  expect(await movesOf(page)).toEqual([]);
  await page.hover('#it .white');
  await expect.poll(() => movesOf(page)).toContain('btn white background-color');
  await page.close();
});

test('a kept button moves again later also on a page that never rests', async () => {
  const page = await open(
    GROUNDS['a dark section'],
    '.btn { transition: background-color 0.4s, color 0.4s }',
    () => {
      const work = () => {
        for (const end = performance.now() + 20; performance.now() < end;);
        requestAnimationFrame(work);
      };
      requestAnimationFrame(work);
    },
  );
  await expect.poll(() => look(page, '#it .white')).toEqual([WHITE, INK]);
  await expect
    .poll(() => styleOf(page, '#it .white', 'transition-duration'), { timeout: 10_000 })
    .toBe('0.4s, 0.4s');
  await page.close();
});

// for people who want less motion many pages have a rule like this one. It gives a transition to
// everything, and each one that starts costs the browser time
test('our colours start no transition on a page where everything has one', async () => {
  const page = await open(
    `${'<p>text</p>'.repeat(300)}`,
    `*, *::before { transition-duration: 0.01ms !important } p { color: #345; background: #fed }`,
    countMoves,
  );
  const surface = out('bg', '#ffeedd');
  await expect.poll(() => styleOf(page, 'p', 'background-color')).toBe(surface);
  await page.waitForTimeout(300);
  expect(await movesOf(page)).toEqual([]);
  await page.evaluate(() => {
    const style = document.createElement('style');
    style.textContent = 'p { border: 1px solid #ccc; background: #def }';
    document.head.append(style);
  });
  await expect.poll(() => styleOf(page, 'p', 'background-color')).toBe(out('bg', '#ddeeff'));
  await page.close();
});

test('nothing of it is left when the extension is switched off', async () => {
  const page = await open(`${row('it')}<section class="dark">${row('there')}</section>`);
  await expect.poll(() => lineOf(page, '#it .black')).toContain('inset');
  await ext.worker.evaluate(() => chrome.storage.local.set({ settings: { enabled: false } }));
  await expect.poll(() => lineOf(page, '#it .black')).toBe('none');
  expect(await page.evaluate(() => document.adoptedStyleSheets.length)).toBe(0);
  await ext.worker.evaluate(() => chrome.storage.local.remove('settings'));
  await page.close();
});

// ---- shapes ----

const DRAWN = `.frame { border: 1px solid var(--line); padding: 8px } .frame p { margin: 0 }
.dots { display: flex; gap: 8px; padding: 8px }
.dot { width: 8px; height: 8px; border: 1px solid var(--line); border-radius: 50% }
.dot.now { background: var(--line) }
.tag { background: var(--line); color: #111; padding: 2px 8px }
:root { --line: #ffffff }`;
const SHAPES = `<div class="frame"><p>text</p></div>
<div class="dots"><i class="dot now"></i><i class="dot"></i><i class="dot"></i></div>
<span class="tag">New</span>`;
const lineIn = (page: Page, place: string) => styleOf(page, `${place} .frame`, 'border-top-color');
const LINE = 'rgb(255, 255, 255)';

test('shapes that script adds, also in a shadow root', async () => {
  const page = await open(
    `${GROUNDS['a dark section']}<div id="host"></div><section class="dark" id="late"></section>`,
    DRAWN,
  );
  await expect.poll(() => look(page, '#it .white')).toEqual([WHITE, INK]);
  await page.evaluate(
    ([css, html]) => {
      document.getElementById('late')!.innerHTML = html!;
      const inside = document.getElementById('host')!.attachShadow({ mode: 'open' });
      inside.innerHTML = `<style>${css}</style><section class="dark">${html}</section>`;
    },
    [CSS + DRAWN, SHAPES],
  );
  for (const place of ['#late', '#host section']) {
    await expect.poll(() => lineIn(page, place)).toBe(LINE);
    expect(await look(page, `${place} .tag`)).toEqual([WHITE, INK]);
    expect(await styleOf(page, `${place} .dot.now`, 'background-color')).toBe(WHITE);
  }
  await page.close();
});

test('a slider that goes on', async () => {
  const page = await open(`<section class="dark" id="it">${SHAPES}</section>`, DRAWN);
  const dots = () =>
    page
      .locator('.dot')
      .evaluateAll((all) => all.map((one) => getComputedStyle(one).backgroundColor));
  const none = 'rgba(0, 0, 0, 0)';
  await expect.poll(dots).toEqual([WHITE, none, none]);
  await page.evaluate(() => {
    const [first, second] = document.querySelectorAll('.dot');
    first!.classList.remove('now');
    second!.classList.add('now');
  });
  await expect.poll(dots).toEqual([none, WHITE, none]);
  await page.close();
});

test('a drawing that the page turns around with a filter', async () => {
  const drawing = '<svg class="turn" width="24" height="24"><path d="M2 2h20v20H2z"/></svg>';
  const page = await open(
    `<section class="dark row" id="it">${drawing}<b class="turn">${drawing.replace('turn', '')}</b>
      <b class="tag white">x</b></section>`,
    `${DRAWN} .turn { filter: invert(100%) }`,
  );
  await expect.poll(() => look(page, '#it .tag')).toEqual([WHITE, INK]);
  // light, and not turned
  for (const path of ['#it > svg path', '#it b path']) {
    expect(await styleOf(page, path, 'fill')).toBe(WHITE);
  }
  for (const part of ['#it > svg', '#it b'])
    expect(await styleOf(page, part, 'filter')).toBe('none');
  await page.close();
});

test('a dark mark on a strong colour that is a little darker with us', async () => {
  const page = await open(
    `<i class="box on"></i><i class="box on light"></i>`,
    `.box { display: block; position: relative; width: 30px; height: 30px; background: #fff }
     .box { border: 2px solid #333 }
     .box::after { content: ''; position: absolute; inset: 8px; border-bottom: 2px solid #333;
       transform: rotate(45deg) }
     .light::after { border-color: #fff }
     .on { background-color: #0d6efd }`,
  );
  const mark = (selector: string) =>
    page.evaluate(
      (selector) =>
        getComputedStyle(document.querySelector(selector)!, '::after').borderBottomColor,
      selector,
    );
  const marks = async () => [await mark('.box'), await mark('.light')];
  const right = [out('fg', '#333333'), WHITE];
  await expect.poll(marks).toEqual(right);
  await page.waitForTimeout(300);
  expect(await marks()).toEqual(right);
  await page.close();
});

for (const [name, css] of [
  ['a transition', '.photo { opacity: 0; transition: opacity 0.2s } .on .photo { opacity: 1 }'],
  [
    'an animation',
    '@keyframes in { from { opacity: 0 } } .photo { opacity: 0 } .on .photo { opacity: 1; animation: in 0.2s }',
  ],
] as const) {
  test(`a label on a photo that comes in with ${name}`, async () => {
    const page = await open(
      `<section class="hero"><div class="photo"></div><b class="tag white">x</b></section>`,
      `${DRAWN} .photo { position: absolute; inset: 0; background: url(cliff.png) 0 0 / cover }
       .tag { position: absolute; left: 20px; top: 20px } ${css}`,
    );
    const tag = () => look(page, '.tag');
    await expect.poll(tag).toEqual([SURFACE, out('fg', '#111111')]);
    await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector('.hero')!.classList.add('on'));
    await expect.poll(tag).toEqual([WHITE, INK]);
    await page.close();
  });
}

test('labels on two photos, and one of these comes in later', async () => {
  const hero = (names: string) =>
    `<section class="hero"><div class="${names}"></div><b class="tag white">x</b></section>`;
  const page = await open(
    hero('photo on') + hero('photo'),
    `${DRAWN} .photo { position: absolute; inset: 0; background: url(cliff.png) 0 0 / cover }
     .photo { opacity: 0; transition: opacity 0.2s } .photo.on { opacity: 1 }
     .tag { position: absolute; left: 20px; top: 20px }`,
  );
  const second = () => look(page, '.hero + .hero .tag');
  await expect.poll(second).toEqual([SURFACE, out('fg', '#111111')]);
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('.photo:not(.on)')!.classList.add('on'));
  await expect.poll(second).toEqual([WHITE, INK]);
  expect(await look(page, '.hero .tag')).toEqual([WHITE, INK]);
  await page.close();
});

test('shapes in a part that is shown later', async () => {
  const page = await open(
    `<p>text</p><nav class="dark menu">${SHAPES}${'<p>text</p>'.repeat(60)}</nav>`,
    `${DRAWN} .menu { display: none } .menu.open { display: block }`,
  );
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('.menu')!.classList.add('open'));
  await expect.poll(() => lineIn(page, '.menu')).toBe(LINE);
  await page.close();
});

// many pages do this with their header
for (const [name, state] of [
  ['its own', '.bar.solid'],
  ['one of the page', '.solid .bar'],
] as const) {
  test(`a clear bar with a line gets a light ground with a class, ${name}`, async () => {
    const page = await open(
      `<header class="top bar"><nav>text</nav></header><div class="under"></div>${'<p>text</p>'.repeat(80)}`,
      `${DRAWN} .bar { position: fixed; padding: 20px; border-bottom: 1px solid var(--line) }
      ${state} { background: #fff; color: #222 }`,
    );
    const line = () => styleOf(page, '.bar', 'border-bottom-color');
    await expect.poll(line).toBe(LINE);
    await page.evaluate((isOwn) => {
      (isOwn ? document.querySelector('.bar')! : document.body).classList.add('solid');
    }, name === 'its own');
    await expect.poll(() => styleOf(page, '.bar', 'background-color')).toBe(SURFACE);
    expect(await styleOf(page, '.bar nav', 'color')).toBe(out('fg', '#222222'));
    await page.close();
  });
}

test('shapes on a ground that turns light get the colours of ours', async () => {
  const page = await open(
    `<section class="dark part" id="it">${SHAPES}</section>`,
    `${DRAWN} .part.day { background: #fff; color: #222 }`,
  );
  await expect.poll(() => lineIn(page, '#it')).toBe(LINE);
  await page.evaluate(() => document.querySelector('.part')!.classList.add('day'));
  await expect.poll(() => lineIn(page, '#it')).toBe(out('bd', '#ffffff'));
  expect(await look(page, '#it .tag')).toEqual([SURFACE, out('fg', '#111111')]);
  await page.evaluate(() => document.querySelector('.part')!.classList.remove('day'));
  await expect.poll(() => lineIn(page, '#it')).toBe(LINE);
  await page.close();
});

test('on a page that was light a shape gets the colours of ours', async () => {
  const page = await open(
    `<div id="it">${SHAPES}</div><section class="dark" id="there">${SHAPES}</section>`,
    DRAWN,
  );
  await expect.poll(() => lineIn(page, '#there')).toBe(LINE);
  expect(await lineIn(page, '#it')).toBe(out('bd', '#ffffff'));
  expect(await look(page, '#it .tag')).toEqual([SURFACE, out('fg', '#111111')]);
  await page.close();
});

test('labels on more pictures than are looked at', async () => {
  const page = await open(cards(100, '<b class="tag on">New</b>'), PHOTOS + DRAWN);
  await expect.poll(() => fillsOf(page, '.card .tag')).toEqual([WHITE]);
  await page.close();
});

// ---- pictures ----

const SIGNS = `.sign, .seal { display: inline-block; width: 48px; height: 48px }
.sign { background: url(anchor.png?sign) center / contain }`;
const signs = (name: string) => `<i class="sign"></i><img class="seal" src="anchor.png?${name}">`;
const picturesOf = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((all) =>
    all.map((one) => {
      const { backgroundImage, content, filter } = getComputedStyle(one);
      return /data:|blob:|invert/.test(backgroundImage + content + filter) ? 'ours' : 'own';
    }),
  );
/** Waits until everything was looked at once more. */
async function lookAgain(page: Page) {
  const looks = () =>
    page.evaluate(() => {
      const text = sessionStorage.getItem(`okdark:probe:${performance.timeOrigin}`);
      return text ? (JSON.parse(text) as { looks: { all: number } }).looks.all : 0;
    });
  await expect.poll(looks).toBeGreaterThan(0);
  const before = await looks();
  await page.evaluate((count) => {
    const style = document.createElement('style');
    style.textContent = `.y${count} { color: red }`;
    document.head.append(style);
  }, before);
  await expect.poll(looks).toBeGreaterThan(before);
}

test('pictures on a ground that stays are the ones of the page, also when they come later', async () => {
  const page = await open(
    `<section class="vivid" id="it">${signs('a')}</section><p id="there">${signs('b')}</p>`,
    SIGNS,
  );
  await expect.poll(() => picturesOf(page, '#there > *')).toEqual(['ours', 'ours']);
  await expect.poll(() => picturesOf(page, '#it > *')).toEqual(['own', 'own']);
  await page.evaluate((html) => {
    document.querySelector('#it')!.insertAdjacentHTML('beforeend', html);
    document.querySelector('#there')!.insertAdjacentHTML('beforeend', html);
  }, signs('c'));
  await expect.poll(() => picturesOf(page, '#there > *')).toEqual(Array(4).fill('ours'));
  await lookAgain(page);
  expect(await picturesOf(page, '#it > *')).toEqual(Array(4).fill('own'));
  expect(await picturesOf(page, '#there > *')).toEqual(Array(4).fill('ours'));
  await page.close();
});

test('pictures in a shadow root, and one from outside of it', async () => {
  const page = await open(
    '<div id="host"><img slot="logo" class="seal" src="anchor.png?slot"></div><img class="seal" src="anchor.png">',
    SIGNS,
  );
  await page.evaluate(() => {
    const inside = document.getElementById('host')!.attachShadow({ mode: 'open' });
    inside.innerHTML = `<style>div { background: #e4002b }
      a { display: block; height: 60px; background: no-repeat right / contain }</style>
      <div><a style="background-image: url(anchor.png?wide)"><slot name="logo"></slot></a></div>`;
  });
  await expect.poll(() => picturesOf(page, 'body > img')).toEqual(['ours']);
  await expect.poll(() => picturesOf(page, '#host a, #host img')).toEqual(['own', 'own']);
  await lookAgain(page);
  expect(await picturesOf(page, '#host a, #host img')).toEqual(['own', 'own']);
  await page.close();
});

test('the picture in a kept button is the one of the page at every look', async () => {
  const page = await open(
    `<section class="dark"><a href="#" class="btn white" id="it"><i class="sign"></i></a></section>${signs('b')}`,
    SIGNS,
  );
  await expect.poll(() => picturesOf(page, 'body > *:is(i, img)')).toEqual(['ours', 'ours']);
  await expect.poll(() => picturesOf(page, '#it i')).toEqual(['own']);
  for (let i = 0; i < 3; i++) {
    await lookAgain(page);
    expect(await picturesOf(page, '#it i')).toEqual(['own']);
  }
  await page.close();
});
