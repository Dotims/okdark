import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { engineSettled } from '../../harness/capture.mjs';
import { launchWithExtension } from '../../harness/extension.mjs';
import { startServers } from '../../harness/server.mjs';
import { literalOut, PRESETS } from '../../src/core/color/roles.ts';
import { DEFAULT_SETTINGS, type Settings } from '../../src/core/settings/schema.ts';
import type { Status } from '../../src/engine/messages.ts';

// Pages that hide, bend or break what the engine reads.

declare const chrome: typeof import('wxt/browser').browser;

const STYLE = `<style>
  body { background: #fff; color: #222 } .card { background: #f5f5f5; color: #333 }
  .night { background: #111; padding: 9px } .light { background: #fff; color: #111; padding: 5px 12px }
  .dark { background: #111; color: #fff; padding: 6px 14px }
</style>`;

/** Script that gives every name that a class of the browser has something under. */
const NAMES = `const namesOf = (type) => {
  const names = new Set();
  for (let p = type.prototype; p; p = Object.getPrototypeOf(p))
    for (const name of Object.getOwnPropertyNames(p)) names.add(name);
  return [...names];
};`;

const form = (
  id: string,
  fields = '',
) => `<form id="${id}" style="background: #fff; color: #222">${fields}
  <p class="card" style="color: #444">Text</p>
  <div class="night"><button type="button" class="light">Light</button> <a href="#" class="light">Link</a></div>
  <button type="button" class="dark">Dark</button>
  <svg width="24" height="24" viewBox="0 0 24 24"><rect width="24" height="24" fill="#fff"/><path fill="#111" d="M4 4h9v9H4z"/></svg>
  <x-box></x-box><style>.in { background: #eee }</style><p class="in">Text</p>
</form>`;

const PAGES = {
  'named.html': `${STYLE}<p class="card" style="color: #444">Text</p><div id="box" hidden></div>
<script>${NAMES}
  box.innerHTML = namesOf(Document)
    .map((name) => \`<img name="\${name}" alt=""><form name="\${name}"></form><a id="\${name}"></a>\`)
    .join('');
</script>`,
  // written by script, so that the browser itself says which names there are
  'form.html': `${STYLE}<script>${NAMES}
  customElements.define('x-box', class extends HTMLElement {
    connectedCallback() {
      this.attachShadow({ mode: 'open' }).innerHTML = '<style>b { background: #fff }</style><b>Text</b>';
    }
  });
  const fields = [...namesOf(HTMLFormElement), 'sheet']
    .map((name) => \`<input type="hidden" name="\${name}">\`)
    .join('');
  document.write(\`${form('plain')}${form('odd', '${fields}')}\`);
</script>`,
  'broken.html': `${STYLE}<p class="card" style="color: #444">Text</p><p class="broken" style="color: #555">Text</p>`,
  'media.html': `${STYLE}<p class="card">Text</p>
<style media='(min-width: 1px) or (x "y)'>.card { border: 1px solid #ddd }</style>`,
  'base.html': `${STYLE}<p id="early" style="background: #eee url(a.png)">Text</p>`,
  'fading.html': `<style>
  body { background: #fff } @keyframes fade { from { fill: #000 } to { fill: #f00 } }
  path { animation: fade 1s linear paused infinite }
</style>
<svg width="24" height="24" viewBox="0 0 24 24"><path d="M4 4h16v16H4z"/></svg>
<svg width="24" height="24" viewBox="0 0 24 24"><rect width="24" height="24" fill="#0a0a0a"/><path fill="#fff" d="M4 4h16v16H4z"/></svg>`,
};

let root: string;
let servers: Awaited<ReturnType<typeof startServers>>;
let ext: Awaited<ReturnType<typeof launchWithExtension>>;
let uncaught: string[] = [];

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-odd-'));
  for (const [name, text] of Object.entries(PAGES)) {
    fs.writeFileSync(path.join(root, name), `<!doctype html><title>t</title>${text}`);
  }
  servers = await startServers({ root, ports: [0, 0] });
  const args = ['--host-resolver-rules=MAP *.test 127.0.0.1'];
  ext = await launchWithExtension({ args: args as never[] });
});

test.afterAll(async () => {
  await ext?.close();
  await servers?.close();
  fs.rmSync(root, { recursive: true, force: true });
});

const save = (over: Partial<Settings> = {}) =>
  ext.worker.evaluate((settings) => chrome.storage.local.set({ settings }), {
    ...DEFAULT_SETTINGS,
    ...over,
  } as unknown as Record<string, unknown>);

test.beforeEach(() => save());
test.afterEach(async () => {
  for (const page of ext.context.pages().slice(1)) await page.close();
  expect(uncaught).toEqual([]);
  uncaught = [];
});

async function visit(host: string, file: string) {
  const page = await ext.context.newPage();
  page.on('pageerror', (error) => uncaught.push(String(error)));
  await page.goto(`http://${host}.test:${new URL(servers.a!).port}/${file}`);
  return page;
}

const status = async (page: Page) => (await engineSettled(page))!.status as unknown as Status;

/** Computed colours. The page may have hidden the members of its document. */
const colors = (page: Page, ...queries: [selector: string, property?: string][]) =>
  page.evaluate((list) => {
    const { querySelector } = Document.prototype;
    return list.map(([selector, property = 'background-color']) =>
      getComputedStyle(querySelector.call(document, selector)!).getPropertyValue(property),
    );
  }, queries);

const DARK = literalOut('#fff', 'bg', PRESETS.default)!;
const CARD = literalOut('#f5f5f5', 'bg', PRESETS.default)!;
const INK = literalOut('#444', 'fg', PRESETS.default)!;

test('elements that are named like the members of the document', async () => {
  const page = await visit('named', 'named.html');
  expect(await page.evaluate(() => (document.body as unknown) instanceof HTMLBodyElement)).toBe(
    false,
  );
  expect(await status(page)).toMatchObject({ mode: 'smart', degraded: false });
  expect(await colors(page, ['body'], ['.card'], ['.card', 'color'])).toEqual([DARK, CARD, INK]);
});

test('a form that hides its members behind its inputs is like any other form', async () => {
  const page = await visit('form', 'form.html');
  const look = () =>
    page.evaluate(() =>
      ['#plain', '#odd'].map((id) => {
        const all = [...document.querySelectorAll(`${id}, ${id} :is(p, a, button, rect, path)`)];
        all.push(document.querySelector(`${id} x-box`)!.shadowRoot!.querySelector('b')!);
        return all.map((element) => {
          const { backgroundColor, color, fill } = getComputedStyle(element);
          return `${backgroundColor} ${color} ${fill}`;
        });
      }),
    );
  expect(await status(page)).toMatchObject({ mode: 'smart', degraded: false });
  const [plain, odd] = await look();
  expect(plain![0]).toContain(DARK);
  expect(odd).toEqual(plain);

  await page.evaluate(() => {
    for (const id of ['plain', 'odd']) {
      const form = document.getElementById(id)!;
      Element.prototype.setAttribute.call(form, 'style', 'background: #fafafa; color: #111');
      const more = document.createElement('p');
      more.innerHTML =
        '<a class="light" href="#">Link</a><svg><path fill="#000" d="M0 0h9v9z"/></svg>';
      Element.prototype.append.call(form, more);
      for (const type of ['okdark:sheet', 'okdark:root']) {
        EventTarget.prototype.dispatchEvent.call(form, new Event(type, { bubbles: true }));
      }
    }
  });
  // so many colours that the rules of the old ones are thrown away
  await page.evaluate(() => {
    const box = document.body.appendChild(document.createElement('div'));
    for (let i = 0; i < 2600; i++) {
      const dot = box.appendChild(document.createElement('i'));
      dot.style.color = `rgb(${i >> 8}, ${i & 255}, 1)`;
    }
  });
  expect(await status(page)).toMatchObject({ mode: 'smart', degraded: false });
  const [later, oddLater] = await look();
  expect(later![0]).toContain(literalOut('#fafafa', 'bg', PRESETS.default));
  expect(oddLater).toEqual(later);
});

/** A page where our scripts cannot read the style of what is "broken", and then they come to it. */
async function visitBroken(host: string) {
  await save({ sites: { [`${host}.test`]: { mode: 'off' } } });
  const leftOut = () =>
    ext.worker.evaluate(async () => {
      const [script] = await chrome.scripting.getRegisteredContentScripts();
      return script?.excludeMatches;
    });
  await expect.poll(leftOut).toEqual([`*://*.${host}.test/*`]);
  const page = await visit(host, 'broken.html');
  const tab = await ext.worker.evaluate(async (url) => {
    const [found] = await chrome.tabs.query({ url });
    await chrome.scripting.executeScript({
      target: { tabId: found!.id! },
      func: () => {
        const { get } = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'style')!;
        Object.defineProperty(HTMLElement.prototype, 'style', {
          get() {
            if (this.matches('.broken')) throw new Error('cannot be read');
            return get!.call(this);
          },
        });
      },
    });
    return found!.id!;
  }, `*://${host}.test/*`);
  await save();
  await expect.poll(async () => !!(await engineSettled(page))).toBe(true);
  return { page, tab };
}

const badge = (tabId: number) =>
  ext.worker.evaluate((id) => chrome.action.getBadgeText({ tabId: id }), tabId);

test('what cannot be read is counted, and the rest of the page is dark', async () => {
  const { page, tab } = await visitBroken('one');
  expect(await status(page)).toMatchObject({
    mode: 'smart',
    degraded: true,
    gaveUp: false,
    counts: { errors: 1 },
  });
  expect(await colors(page, ['body'], ['.card'])).toEqual([DARK, CARD]);
  await expect.poll(() => badge(tab)).toBe('!');
});

test('an engine that fails 3 times takes everything back and stays away', async () => {
  const { page, tab } = await visitBroken('three');
  const add = () =>
    page.evaluate(() => {
      const one = Object.assign(document.createElement('p'), { className: 'broken card' });
      one.style.color = '#666';
      document.body.append(one);
    });
  await add();
  expect(await colors(page, ['body'])).toEqual([DARK]);
  await add();
  const own = ['rgb(255, 255, 255)', 'rgb(245, 245, 245)', 'rgb(68, 68, 68)'];
  expect(await colors(page, ['body'], ['.card'], ['.card', 'color'])).toEqual(own);
  expect(await page.evaluate(() => document.adoptedStyleSheets.length)).toBe(0);
  expect(await status(page)).toMatchObject({ gaveUp: true, counts: { errors: 3 } });
  await expect.poll(() => badge(tab)).toBe('!');
  const popup = await ext.context.newPage();
  await popup.goto(`chrome-extension://${ext.id}/popup.html?tab=${tab}`);
  await expect(popup.getByRole('status')).toHaveText(
    'Stopped after errors, the page has its own colours back',
  );

  // nothing brings it back, and nothing more goes wrong
  await add();
  await save({ params: PRESETS.oled });
  await page.evaluate(() => document.head.append(document.createElement('style')));
  expect((await status(page)).counts.errors).toBe(3);
  expect(await colors(page, ['body'], ['.card'], ['.card', 'color'])).toEqual(own);
});

test('an engine that cannot even start says so', async () => {
  // only a file that somebody has changed by hand looks like this
  await save({ sites: null as never });
  const page = await visit('start', 'broken.html');
  expect(await status(page)).toMatchObject({ gaveUp: true, counts: { errors: 1 } });
  expect(await colors(page, ['body'])).toEqual(['rgb(255, 255, 255)']);
});

test('a storm of events that look like ours breaks nothing', async () => {
  const page = await visit('storm', 'media.html');
  await status(page);
  await page.evaluate(() => {
    const types = ['sheet', 'group', 'root', 'load', 'error', 'start', 'style'];
    const style = document.querySelector('style')!;
    const targets = [document, window, style, style.firstChild!, document.createElement('div')];
    for (let i = 0; i < 3000; i++) {
      const type = `okdark:${types[i % types.length]}`;
      const event = i % 2 ? new Event(type) : new CustomEvent(type, { detail: { i } });
      targets[i % targets.length]!.dispatchEvent(event);
    }
  });
  expect((await status(page)).counts.errors).toBe(0);
  expect(await colors(page, ['body'], ['.card'])).toEqual([DARK, CARD]);
});

test('a sheet for media that nobody can write down is counted', async () => {
  const page = await visit('media', 'media.html');
  expect(await status(page)).toMatchObject({
    degraded: true,
    counts: { ok: 1, failed: 1, empty: 0 },
  });
  // the page uses it, and its other sheet has a mirror
  const seen = await colors(page, ['.card', 'border-top-color'], ['.card']);
  expect(seen).toEqual(['rgb(221, 221, 221)', CARD]);
});

test('an address in an inline style follows a <base> that comes later', async () => {
  const page = await visit('base', 'base.html');
  await status(page);
  await page.evaluate(() => {
    document.head.append(Object.assign(document.createElement('base'), { href: '/other/' }));
    const late = Object.assign(document.createElement('p'), { id: 'late' });
    late.style.background = '#ddd url(a.png)';
    document.body.append(late);
  });
  const [early, late, ground] = await colors(
    page,
    ['#early', 'background-image'],
    ['#late', 'background-image'],
    ['#late'],
  );
  expect(early).toMatch(/:\d+\/a\.png"\)$/);
  expect(late).toMatch(/:\d+\/other\/a\.png"\)$/);
  expect(ground).toBe(literalOut('#ddd', 'bg', PRESETS.default));
});

test('a paint that fades in a drawing does not jump', async () => {
  const page = await visit('fading', 'fading.html');
  await status(page);
  const at = (share: number) =>
    page.evaluate((time) => {
      for (const animation of document.getAnimations()) animation.currentTime = time;
      return [...document.querySelectorAll('path')].map((path) => {
        const [red] = getComputedStyle(path).fill.match(/\d+/g)!;
        return Number(red);
      });
    }, share * 1000);
  const [before, after] = [await at(0.49), await at(0.51)];
  // the ink of the first drawing goes from light to red, the second one keeps the colours of the page
  expect(before[1]).toBeCloseTo(125, -1);
  for (const i of [0, 1]) expect(Math.abs(after[i]! - before[i]!), `drawing ${i}`).toBeLessThan(12);
});
