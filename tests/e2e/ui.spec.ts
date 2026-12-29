import fs from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';
import type { browser } from 'wxt/browser';
import { PRESETS, literalOut } from '../../src/core/color/roles.ts';
import { DEFAULT_SETTINGS } from '../../src/core/settings/schema.ts';
import type { Settings } from '../../src/core/settings/schema.ts';
import { DIALS } from '../../src/ui/look.ts';
import { COUNTS, STATUS, launchUi } from './ui-kit.mjs';

declare const chrome: typeof browser;

const LONG = 'release-candidate-4711.customer-portal.eu-west-1.compute.internal.example.com';
const AUDIT = { samples: 212, below3: 4, worse: 1 };
const off = (...hosts: string[]) => Object.fromEntries(hosts.map((h) => [h, { mode: 'off' }]));

let kit: Awaited<ReturnType<typeof launchUi>>;
let errors: string[] = [];

// The owner's Chrome draws no text below 14 px, so everything here runs like that.
test.beforeAll(async () => {
  kit = await launchUi({ minimumFont: 14, colorScheme: 'light' });
  kit.context.on('weberror', (error) => errors.push(String(error.error())));
  kit.context.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
});
test.afterAll(() => kit.close());

test.beforeEach(async () => {
  errors = [];
  await kit.settings(DEFAULT_SETTINGS);
});
test.afterEach(async () => {
  for (const page of kit.context.pages().slice(1)) await page.close();
  expect(errors).toEqual([]);
});

const set = (change: Partial<Settings> | Record<string, unknown>) =>
  kit.settings({ ...DEFAULT_SETTINGS, ...change });
const stored = async <K extends keyof Settings>(name: K): Promise<Settings[K]> =>
  ((await kit.stored()) as Settings)[name];
const willStore = <K extends keyof Settings>(name: K, value: unknown) =>
  expect.poll(() => stored(name)).toEqual(value);

async function openPopup(
  url: string,
  answers: Record<string, unknown> | null = { status: STATUS },
  on = kit,
) {
  const { page: site, tab } = await on.site(url);
  if (answers) await on.engine(tab, answers);
  return { site, popup: await on.popup(tab), tab };
}

async function reload(page: Page) {
  await page.reload();
  await page.locator('main').waitFor();
}

const mode = (page: Page, name: string) =>
  page.getByRole('radiogroup', { name: /^Mode for/ }).getByRole('radio', { name });
const row = (page: Page, host: string) => page.locator(`li[data-host="${host}"]`);
/** What a section of the options page says about the key that was pressed in it. */
const told = (page: Page, section: string) =>
  page
    .locator('section', { has: page.getByRole('heading', { name: section }) })
    .getByRole('status');

/** The grey on the dial of the popup. Two faceplates are there while one runs over the other. */
const readout = (popup: Page) => popup.locator('.skin:last-child .value');

/** The ground of the page that the display of the popup shows. */
const ground = (popup: Page) =>
  popup.locator('.words').evaluate((words) => getComputedStyle(words).backgroundColor);

/** A point on the dial, as an angle from the top and a distance from the axis. */
async function onDial(popup: Page, angle: number, far = 80): Promise<[x: number, y: number]> {
  const box = (await popup.locator('.grip').boundingBox())!;
  const turn = (angle * Math.PI) / 180;
  return [
    box.x + box.width / 2 + far * Math.sin(turn),
    box.y + box.height / 2 - far * Math.cos(turn),
  ];
}

/** Whether what has the keys shows it, as a native control does: not after a press, but after a key. */
const hasRing = (page: Page) =>
  page.evaluate(() => document.activeElement!.matches('input:focus-visible'));

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serious = violations.filter(({ impact }) => impact === 'serious' || impact === 'critical');
  expect(serious.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([]);
}

/** Texts below 14 px, and texts that stick out of the box around them without an ellipsis. */
const badTexts = (page: Page) =>
  page.evaluate(() => {
    const bad: string[] = [];
    const range = document.createRange();
    for (const element of document.querySelectorAll<HTMLElement>('body *')) {
      if (element.closest('.hidden, [inert]')) continue;
      let block = element;
      while (getComputedStyle(block).display === 'inline') block = block.parentElement!;
      const { textOverflow } = getComputedStyle(block);
      const box = block.getBoundingClientRect();
      for (const node of element.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue;
        range.selectNodeContents(node);
        const text = range.getBoundingClientRect();
        const name = `${element.className}: ${node.textContent}`;
        if (parseFloat(getComputedStyle(element).fontSize) < 14) bad.push(`small ${name}`);
        if (text.top < box.top - 2 || text.bottom > box.bottom + 2) bad.push(`too tall ${name}`);
        if (
          (text.left < box.left - 1 || text.right > box.right + 1) &&
          textOverflow !== 'ellipsis'
        ) {
          bad.push(`too wide ${name}`);
        }
      }
    }
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) bad.push('the page scrolls sideways');
    return bad;
  });

/** Presses Tab until the focus comes back and gives the name of every stop with a visible ring. */
async function tabStops(page: Page) {
  const stops: string[] = [];
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const at = document.activeElement as HTMLInputElement | null;
      if (!at || at === document.body) return null;
      const ring = (element: Element | null, pseudo?: string) => {
        const style = element && getComputedStyle(element, pseudo);
        const drawn = style?.outlineStyle === 'solid' && parseFloat(style.outlineWidth) >= 2;
        return drawn && style.opacity !== '0';
      };
      let seen = ring(at);
      for (let up = at.parentElement; up && !seen; up = up.parentElement) seen = ring(up);
      const text = (at.labels?.[0] ?? at).cloneNode(true) as HTMLElement;
      for (const hidden of text.querySelectorAll('[aria-hidden=true]')) hidden.remove();
      const name = at.ariaLabel || text.textContent || at.tagName;
      return `${seen ? '' : 'NO RING '}${name}`;
    });
    if (stop === null || stops[0] === stop) break;
    stops.push(stop);
  }
  return stops;
}

test.describe('popup', () => {
  test('sets the mode of the site, and the page status follows', async () => {
    const { popup } = await openPopup('https://github.com/');
    await expect(popup.getByRole('heading', { level: 1 })).toHaveText('github.com');
    await expect(mode(popup, 'Smart')).toBeChecked();
    await expect(popup.getByRole('status')).toHaveText('12 style sheets, all fine');

    await mode(popup, 'Invert').check();
    await willStore('sites', { 'github.com': { mode: 'invert' } });
    await expect(popup.getByRole('status')).toHaveText('The whole page is inverted');
    await mode(popup, 'Off').check();
    await willStore('sites', { 'github.com': { mode: 'off' } });
    await expect(popup.getByRole('status')).toHaveText('The page keeps its own colours');
    await mode(popup, 'Smart').check();
    await willStore('sites', {});
    await expect(popup.getByRole('status')).toHaveText('12 style sheets, all fine');
  });

  test('sets the global switch', async () => {
    const { popup } = await openPopup('https://github.com/');
    const power = popup.getByRole('switch', { name: 'okdark on every site' });
    await power.uncheck();
    await willStore('enabled', false);
    await expect(popup.getByRole('status')).toHaveText('Off on every site');
    await expect(popup.locator('main')).toHaveAttribute('inert');
    await power.check();
    await willStore('enabled', true);
    await expect(popup.locator('main')).not.toHaveAttribute('inert');
    await expect(popup.getByRole('status')).toHaveText('12 style sheets, all fine');
  });

  test('sets the preset, and its own ground goes with it', async () => {
    const { popup } = await openPopup('https://github.com/');
    await popup.getByRole('slider').press('ArrowRight');
    await willStore('params', { A: 0.177 });
    await popup.getByRole('radio', { name: 'OLED' }).check();
    await willStore('preset', 'oled');
    await willStore('params', {});
    await expect.poll(() => ground(popup)).toBe('rgb(0, 0, 0)');
    await expect(readout(popup)).toHaveText('#000000');
  });

  test('takes a darkness back when the current preset is picked again', async () => {
    await set({ params: { A: 0.05, T: 0.9 } });
    const { popup } = await openPopup('https://github.com/');
    await popup.getByRole('radio', { name: 'Default' }).click();
    await willStore('params', { T: 0.9 });
  });

  test('writes a dragged darkness at most every 100 ms and ends on the last value', async () => {
    const { tab } = await kit.site('https://github.com/');
    await kit.engine(tab, { status: STATUS });
    const popup = await kit.popup(tab, () => {
      const area = chrome.storage.local;
      const write = area.set.bind(area) as (items: object) => Promise<void>;
      const times: number[] = [];
      Object.assign(globalThis, { times });
      Object.assign(area, {
        set(items: object) {
          times.push(performance.now());
          return write(items);
        },
      });
    });
    await popup.mouse.move(...(await onDial(popup, 0)));
    await popup.mouse.down();
    for (let i = 0; i <= 60; i++) {
      await popup.mouse.move(...(await onDial(popup, (i / 60) * 128)));
      await popup.waitForTimeout(8);
    }
    // on a busy machine the dial is behind the hand for longer
    await expect(readout(popup)).toHaveText('#000000');
    await popup.mouse.up();
    await popup.waitForTimeout(400);
    const times = await popup.evaluate(() => (globalThis as unknown as { times: number[] }).times);
    const gaps = times.slice(1).map((time, i) => time - times[i]!);
    expect(gaps.length).toBeGreaterThan(2);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(99);
    expect(await readout(popup).textContent()).toBe('#000000');
    // the last write is on its way for as long as the disk takes
    const storedGrey = async () => {
      const { A } = await stored('params');
      const [grey] = literalOut('#fff', 'bg', { ...PRESETS.default, A: A! })!.match(/\d+/)!;
      return `#${Number(grey).toString(16).padStart(2, '0').repeat(3)}`;
    };
    await expect.poll(storedGrey).toBe('#000000');
  });

  test('names the parent domain a rule belongs to and can set one host apart', async () => {
    await set({ sites: off('google.com') });
    const { popup } = await openPopup('https://docs.google.com/');
    await expect(popup.locator('.words .scope')).toHaveText('Rule of google.com');
    await expect(popup.locator('h1 [data-sub]')).toHaveText('docs.');
    await popup.getByRole('button', { name: 'Only this host' }).click();
    await willStore('sites', off('google.com', 'docs.google.com'));
    await expect(popup.locator('h1 [data-sub]')).toHaveCount(0);
    await mode(popup, 'Smart').check();
    await willStore('sites', { ...off('google.com'), 'docs.google.com': { mode: 'smart' } });
    await expect(popup.locator('.words .scope')).toHaveText('Own rule instead of google.com');
    await popup.getByRole('button', { name: 'Remove' }).click();
    await willStore('sites', off('google.com'));
    await expect(mode(popup, 'Off')).toBeChecked();
    // Without setting it apart the change is one for the whole domain.
    await mode(popup, 'Invert').check();
    await willStore('sites', { 'google.com': { mode: 'invert' } });
  });

  test('offers to darken a site that is dark by itself, and to leave it', async () => {
    const native = { ...STATUS, native: true, verdict: 'dark' };
    const { popup } = await openPopup('https://linear.app/', { status: native });
    const leave = popup.getByRole('button', { name: 'Leave as it is' });
    await expect(popup.getByRole('status')).toHaveText('Dark by itself, left as it is');
    await expect(leave).toHaveCount(0);
    await popup.getByRole('button', { name: 'Darken anyway' }).click();
    await willStore('sites', { 'linear.app': { mode: 'smart', forceSmart: true } });
    await leave.click();
    await willStore('sites', { 'linear.app': { mode: 'smart', leaveNative: true } });
    await expect(popup.getByRole('button', { name: 'Darken anyway' })).toBeVisible();
  });

  test('knows that dark sites are darkened when detection is off', async () => {
    await set({ detectNativeDark: false });
    const { popup } = await openPopup('https://linear.app/', {
      status: { ...STATUS, verdict: 'dark' },
    });
    await expect(popup.getByRole('button', { name: 'Leave as it is' })).toBeVisible();
    await expect(popup.getByRole('button', { name: 'Darken anyway' })).toHaveCount(0);
  });

  test('has a clear state for a page where no extension runs', async () => {
    const { popup } = await openPopup('chrome://version/', null);
    await expect(popup.getByRole('heading', { level: 1 })).toHaveText('Not on this page');
    await expect(popup.getByRole('status')).toHaveText('Chrome runs no extensions on this page');
    await expect(popup.getByRole('radiogroup', { name: /^Mode for/ })).toHaveCount(0);
    await expect(popup.getByRole('button', { name: 'Check this page' })).toBeDisabled();
  });

  test('offers a reload when nothing in the tab answers', async () => {
    const { popup, site } = await openPopup('https://github.com/', null);
    await expect(popup.getByRole('status')).toContainText('Not running in this tab yet');
    const loaded = site.waitForEvent('load');
    await popup.getByRole('button', { name: 'Reload' }).click();
    await loaded;
  });

  test('offers a reload when the page does not follow a change', async () => {
    const { popup } = await openPopup('https://github.com/', { status: STATUS, stays: 'smart' });
    await mode(popup, 'Invert').check();
    await expect(popup.getByRole('status')).toContainText('The page has not changed');
    await expect(popup.getByRole('button', { name: 'Reload' })).toBeVisible();
    await mode(popup, 'Smart').check();
    await expect(popup.getByRole('status')).toHaveText('12 style sheets, all fine');
  });

  test('hears an engine that starts while it is open', async () => {
    await set({ sites: off('github.com') });
    const { popup, tab } = await openPopup('https://github.com/', null);
    await expect(popup.getByRole('status')).toHaveText('The page keeps its own colours');
    await kit.engine(tab, { status: STATUS });
    await mode(popup, 'Smart').check();
    await expect(popup.getByRole('status')).toHaveText('12 style sheets, all fine');
  });

  test('warns about a degraded page and about the dark mode of Chrome', async () => {
    const degraded = { ...STATUS, degraded: true, counts: { ...COUNTS, failed: 2 } };
    const first = await openPopup('https://github.com/', { status: degraded });
    await expect(first.popup.getByRole('status')).toHaveText(
      '2 of 14 style sheets could not be read',
    );
    await expect(first.popup.locator('.words .status')).toHaveAttribute('data-tone', 'alert');
    const second = await openPopup('https://github.com/', {
      status: { ...STATUS, chromeFlag: true },
    });
    await expect(second.popup.getByRole('status')).toContainText('Chrome darkens this page');
    const opened = kit.context.waitForEvent('page');
    await second.popup.getByRole('button', { name: 'Open flag' }).click();
    await expect.poll(async () => (await opened).url()).toContain('#enable-force-dark');
  });

  test('checks the page on demand and shows both numbers', async () => {
    const { popup } = await openPopup('https://github.com/', { status: STATUS, audit: AUDIT });
    await expect(popup.getByText('hard to read')).toBeHidden();
    await popup.getByRole('button', { name: 'Check this page' }).click();
    await expect(popup.getByRole('status')).toContainText(
      '4 of 212 texts hard to read, 1 worse than before',
    );
    // In another mode the page looks different, so these numbers say nothing about it.
    await mode(popup, 'Invert').check();
    await expect(popup.getByText('The whole page is inverted')).toBeVisible();
    await expect(popup.getByText('hard to read')).toHaveCount(0);
  });

  test('copies a report without the address of the page', async () => {
    const { popup } = await openPopup('https://github.com/acme/secret-plan?token=1');
    await popup.getByRole('button', { name: 'Copy report' }).click();
    await expect(popup.getByRole('button', { name: 'Copied' })).toBeVisible();
    const options = await kit.options('#sites');
    await options.getByRole('searchbox').focus();
    await options.keyboard.press('Control+V');
    const report = await options.getByRole('searchbox').inputValue();
    expect(report).toContain('Site: github.com');
    expect(report).toContain('Verdict: light');
    expect(report).toContain('mirrorChars: 48210');
    expect(report).toMatch(/okdark: \d+\.\d+\.\d+/);
    expect(report).toMatch(/Chrome: \d+\.\d+\.\d+\.\d+/);
    expect(report).not.toMatch(/secret|token/);
  });

  test('works on the active tab when no tab is named', async () => {
    const { page } = await kit.site('https://news.example.org/');
    const opened = kit.context.waitForEvent('page');
    await kit.worker.evaluate(
      (url) => chrome.tabs.create({ url, active: false }),
      `${kit.origin}/popup.html`,
    );
    await expect((await opened).getByRole('heading', { level: 1 })).toHaveText('news.example.org');
    await page.close();
  });

  test('follows a change that is made elsewhere', async () => {
    const { popup } = await openPopup('https://github.com/');
    await set({ sites: off('github.com'), preset: 'soft' });
    await expect(mode(popup, 'Off')).toBeChecked();
    await expect(popup.getByRole('radio', { name: 'Soft' })).toBeChecked();
    await expect(readout(popup)).toHaveText('#1b1b1b');
  });

  test('fits with a long host, every row open and a minimum font of 14 px', async () => {
    await set({ sites: { 'example.com': { mode: 'smart', leaveNative: true } } });
    const { popup } = await openPopup(`https://${LONG}/`, {
      status: { ...STATUS, degraded: true, counts: { ...COUNTS, failed: 2, lost: 1200 } },
      audit: AUDIT,
    });
    await popup.getByRole('button', { name: 'Check this page' }).click();
    await expect(popup.getByText('hard to read')).toBeVisible();
    await expect(popup.getByRole('button', { name: 'Darken anyway' })).toBeVisible();
    await expect(popup.getByRole('button', { name: 'Only this host' })).toBeVisible();
    await popup.waitForTimeout(350);
    expect(await badTexts(popup)).toEqual([]);
    const at = (part: string) =>
      popup.locator(part).evaluate((element) => element.getBoundingClientRect().toJSON());
    const [head, foot] = [await at('.words .head'), await at('.words .foot')];
    const [display, keys] = [await at('.display'), await at('.strip:has-text("Darken")')];
    expect(head.top).toBeGreaterThanOrEqual(display.top);
    expect(head.bottom).toBeLessThanOrEqual(foot.top);
    expect(foot.bottom).toBeLessThanOrEqual(keys.top);
    const { width, height } = await at('.popup');
    expect([width, height]).toEqual([360, expect.any(Number)]);
    expect(height).toBeLessThanOrEqual(560);
    expect(await popup.locator('.popup').evaluate((e) => e.scrollHeight)).toBe(height);
  });

  for (const [what, host] of [
    ['an address', '[2001:db8:85a3::8a2e:370:7334]'],
    ['a name without a place to break', `${'a'.repeat(63)}.example.com`],
  ]) {
    test(`shows ${what} up to its end`, async () => {
      const { popup } = await openPopup(`https://${host}/`);
      await expect(popup.getByRole('heading')).toBeVisible();
      expect(await badTexts(popup)).toEqual([]);
    });
  }

  test('is operable by keyboard alone, with a visible focus', async () => {
    const { popup } = await openPopup('https://github.com/');
    expect(await tabStops(popup)).toEqual([
      'Smart',
      'Default',
      'Background darkness',
      'okdark on every site',
      'Check this page',
      'Copy report',
      'Options',
    ]);
    await reload(popup);
    await popup.keyboard.press('Tab');
    await popup.keyboard.press('ArrowRight');
    await willStore('sites', { 'github.com': { mode: 'invert' } });
    await popup.keyboard.press('Tab');
    await popup.keyboard.press('ArrowLeft');
    await willStore('preset', 'soft');
    await popup.keyboard.press('Tab');
    await popup.keyboard.press('End');
    await willStore('params', { A: 0 });
    await popup.keyboard.press('Tab');
    await popup.keyboard.press('Space');
    await willStore('enabled', false);
    await popup.keyboard.press('Space');
    await willStore('enabled', true);
    // no check of the page in invert mode: that button is left out
    for (let i = 0; i < 2; i++) await popup.keyboard.press('Tab');
    await expect(popup.getByRole('button', { name: 'Options' })).toBeFocused();
    const opened = kit.context.waitForEvent('page');
    await popup.keyboard.press('Enter');
    await expect.poll(async () => (await opened).url()).toContain('/options.html');
  });

  test('turns the dial by the wheel, by the marks and by the big steps of the keyboard', async () => {
    const { popup } = await openPopup('https://github.com/');
    const value = readout(popup);
    await popup.mouse.move(...(await onDial(popup, 40)));
    for (let i = 0; i < 3; i++) await popup.mouse.wheel(0, 100);
    await willStore('params', { A: 0.168 });
    await expect(value).toHaveText('#0f0f0f');
    // two fingers on a touchpad send small steps: 32 px are one mark
    for (let i = 0; i < 8; i++) await popup.mouse.wheel(0, -8);
    await willStore('params', { A: 0.177 });
    await expect(value).toHaveText('#111111');
    // a mark of the scale, here the last but one
    await popup.mouse.click(...(await onDial(popup, 127.5, 127)));
    await expect(value).toHaveText('#010101');
    const dial = popup.getByRole('slider', { name: 'Background darkness' });
    for (const [key, hex, words] of [
      ['PageUp', '#000000', '#000000, OLED'],
      ['PageDown', '#121212', '#121212, Default'],
      ['PageDown', '#1b1b1b', '#1b1b1b, Soft'],
      ['Home', '#222222', '#222222'],
    ] as const) {
      await dial.press(key);
      await expect(value).toHaveText(hex);
      await expect(dial).toHaveAttribute('aria-valuetext', words);
    }
    await willStore('params', { A: 0.25 });
  });

  test('turns the dial by hand, which stops at the ends and rolls on after a swing', async () => {
    const { popup } = await openPopup('https://github.com/');
    const value = readout(popup);
    const turn = async (from: number, to: number, steps: number, pause: number) => {
      await popup.mouse.move(...(await onDial(popup, from)));
      await popup.mouse.down();
      for (let i = 1; i <= steps; i++) {
        await popup.mouse.move(...(await onDial(popup, from + ((to - from) * i) / steps)));
        await popup.waitForTimeout(pause);
      }
    };
    // it does not matter where the dial is taken: only the way counts
    await turn(200, 215, 8, 10);
    await popup.waitForTimeout(150);
    await expect(value).toHaveText('#101010');
    await popup.mouse.up();
    await willStore('params', { A: 0.173 });
    // far past the lighter end, and back by 3 marks: it comes along at once
    await turn(0, -170, 30, 5);
    await expect(value).toHaveText('#222222');
    await popup.mouse.move(...(await onDial(popup, -170 + 45)));
    await popup.waitForTimeout(150);
    await popup.mouse.up();
    await expect(value).toHaveText('#1f1f1f');
    await turn(0, 60, 4, 8);
    const left = Number((await stored('params')).A);
    await popup.mouse.up();
    await expect.poll(async () => Number((await stored('params')).A)).toBeLessThan(left);
    // the keys go on where the hand has stopped
    expect(await hasRing(popup)).toBe(false);
    await popup.keyboard.press('Home');
    await willStore('params', { A: 0.25 });
    expect(await hasRing(popup)).toBe(true);
  });

  test('moves the lever by hand and by a press beside it', async () => {
    const { popup } = await openPopup('https://github.com/');
    const box = (await popup.locator('.stick').boundingBox())!;
    const [x, top] = [box.x + box.width / 2, box.y + box.height / 6];
    const throwing = box.height / 3;
    await popup.mouse.move(x, top);
    await popup.mouse.down();
    await popup.mouse.move(x, top + throwing, { steps: 6 });
    // on the way nothing is set: the page would flash
    await popup.waitForTimeout(200);
    expect(await stored('sites')).toEqual({});
    await popup.mouse.move(x, top + 2 * throwing, { steps: 6 });
    await popup.mouse.up();
    await willStore('sites', off('github.com'));
    await expect(mode(popup, 'Off')).toBeChecked();
    // the keys go on where the hand has stopped
    expect(await hasRing(popup)).toBe(false);
    await popup.keyboard.press('ArrowUp');
    await willStore('sites', { 'github.com': { mode: 'invert' } });
    expect(await hasRing(popup)).toBe(true);
    await popup.mouse.click(x, top + 2 * throwing);
    await willStore('sites', off('github.com'));
    await popup.mouse.click(x, top);
    await willStore('sites', {});
  });

  test('asks for no frame once everything rests', async () => {
    const { tab } = await kit.site('https://github.com/');
    await kit.engine(tab, { status: STATUS });
    const popup = await kit.popup(tab, () => {
      const next = globalThis.requestAnimationFrame.bind(globalThis);
      const count = { frames: 0 };
      globalThis.requestAnimationFrame = (run) => {
        count.frames++;
        return next(run);
      };
      Object.assign(globalThis, { count });
    });
    const frames = () =>
      popup.evaluate(() => (globalThis as unknown as { count: { frames: number } }).count.frames);
    const expectRest = async () => {
      await popup.waitForTimeout(1500);
      const before = await frames();
      await popup.waitForTimeout(400);
      expect(await frames()).toBe(before);
      const moving = () => document.getAnimations().map((animation) => String(animation));
      expect(await popup.evaluate(moving)).toEqual([]);
      return before;
    };
    const opened = await expectRest();
    expect(opened).toBeGreaterThan(5);
    await popup.getByRole('radio', { name: 'OLED' }).check();
    await mode(popup, 'Off').check();
    const moved = await expectRest();
    expect(moved).toBeGreaterThan(opened + 5);
    // also while a hand holds the dial and does not move
    await popup.mouse.move(...(await onDial(popup, 0)));
    await popup.mouse.down();
    await popup.mouse.move(...(await onDial(popup, -20)));
    await expectRest();
    await popup.mouse.up();
    await expectRest();
    // and with less motion there is no frame at all
    await popup.emulateMedia({ reducedMotion: 'reduce' });
    const calm = await frames();
    await popup.getByRole('radio', { name: 'Soft' }).check();
    await mode(popup, 'Smart').check();
    await expect(readout(popup)).toHaveText('#1b1b1b');
    expect(await frames()).toBe(calm);
  });

  test('has no serious accessibility finding in any state', async () => {
    test.slow();
    for (const [url, settings, answers] of [
      ['https://github.com/', {}, { status: STATUS }],
      ['https://github.com/', { sites: off('github.com') }, { status: STATUS }],
      ['https://github.com/', { sites: { 'github.com': { mode: 'invert' } } }, { status: STATUS }],
      ['https://github.com/', {}, { status: { ...STATUS, chromeFlag: true } }],
      ['https://github.com/', { preset: 'oled' }, { status: STATUS }],
      ['https://github.com/', { params: { A: 0.25 } }, { status: STATUS }],
      ['https://docs.google.com/', { sites: off('google.com') }, { status: STATUS }],
      ['https://linear.app/', {}, { status: { ...STATUS, native: true, verdict: 'dark' } }],
      ['https://github.com/', { enabled: false }, null],
      ['chrome://version/', {}, null],
    ] as const) {
      await set(settings);
      const { popup } = await openPopup(url, answers);
      await popup.waitForTimeout(300);
      await expectAccessible(popup);
    }
  });
});

/** The names of the keys in the navigation that do not look like the others. */
const pressedKeys = (page: Page) =>
  page.locator('nav .key').evaluateAll((keys) => {
    const grounds = keys.map((key) => getComputedStyle(key.firstElementChild!).backgroundColor);
    return keys
      .filter((_, i) => grounds.filter((ground) => ground === grounds[i]).length === 1)
      .map((key) => key.textContent);
  });

test.describe('options', () => {
  test('holds down the key of the open view and no other, at every width', async () => {
    for (const width of [1280, 900, 640, 320]) {
      const page = await kit.options('#sites', { width, height: 760 });
      for (const name of ['Look', 'General', 'Sites']) {
        await page.getByRole('link', { name }).click();
        await expect(page.getByRole('heading', { level: 1 })).toContainText(name);
        await expect.poll(() => pressedKeys(page), `${name} at ${width} px`).toEqual([name]);
      }
      await page.close();
    }
  });

  test('sets the list mode and keeps every rule', async () => {
    await set({ sites: off('a.com', 'b.com') });
    const page = await kit.options('#sites');
    await page.getByRole('radio', { name: 'Dark only on the sites I turn on' }).check();
    await willStore('listMode', 'on-list');
    await willStore('sites', off('a.com', 'b.com'));
    await page.getByRole('radio', { name: 'Dark everywhere except the sites I turn off' }).check();
    await willStore('listMode', 'off-list');
  });

  test('adds the host of a pasted address, finds sites and shows when none match', async () => {
    const page = await kit.options('#sites');
    const find = page.getByRole('searchbox', { name: 'Find or add a site' });
    const add = page.getByRole('button', { name: 'Add' });
    await expect(page.getByText('No sites turned off yet')).toBeVisible();
    await expect(add).toBeDisabled();

    await find.fill('https://Calendar.google.com/week?a=1');
    await expect(page.getByText('calendar.google.com is not on the list')).toBeVisible();
    await find.press('Enter');
    await willStore('sites', off('calendar.google.com'));
    await expect(row(page, 'calendar.google.com')).toBeVisible();
    await expect(find).toHaveValue('');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sites 1');

    await find.fill('calendar');
    await expect(page.locator('li')).toHaveCount(1);
    await find.fill('calendar.google.com');
    await expect(add).toBeDisabled();
    await find.fill('zzz');
    await expect(page.getByText('No site matches')).toBeVisible();

    await set({ listMode: 'on-list' });
    await find.fill('wiki.example.org');
    await add.click();
    await willStore('sites', { 'wiki.example.org': { mode: 'smart' } });
  });

  test('sets the mode of a site, and the row does not vanish under the pointer', async () => {
    await set({ sites: off('github.com') });
    const page = await kit.options('#sites');
    await row(page, 'github.com').getByRole('radio', { name: 'Invert' }).check();
    await willStore('sites', { 'github.com': { mode: 'invert' } });
    await row(page, 'github.com').getByRole('radio', { name: 'Smart' }).check();
    await willStore('sites', {});
    await expect(row(page, 'github.com').getByRole('radio', { name: 'Smart' })).toBeChecked();
    await row(page, 'github.com').getByRole('radio', { name: 'Off' }).check();
    await willStore('sites', off('github.com'));
  });

  test('removes a site and brings it back as it was, by keyboard', async () => {
    const mail = { mode: 'smart', forceSmart: true };
    await set({ sites: { ...off('a.com', 'z.com'), 'mail.com': mail } });
    const page = await kit.options('#sites');
    await expect(row(page, 'mail.com')).toContainText('Darkened anyway');
    await page.getByRole('button', { name: 'Remove mail.com' }).focus();
    await page.keyboard.press('Enter');
    await willStore('sites', off('a.com', 'z.com'));
    await expect(page.getByRole('button', { name: 'Undo removing mail.com' })).toBeFocused();
    await page.keyboard.press('Enter');
    await willStore('sites', { ...off('a.com', 'z.com'), 'mail.com': mail });
    await expect(page.getByRole('button', { name: 'Remove mail.com' })).toBeFocused();
  });

  test('stays usable with 500 sites', async () => {
    const hosts = Array.from({ length: 500 }, (_, i) => `shop-${i}.example.com`);
    await set({ sites: off(...hosts) });
    const page = await kit.options('#sites');
    await expect(page.locator('li')).toHaveCount(500);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sites 500');
    const last = row(page, 'shop-99.example.com');
    await last.getByRole('radio', { name: 'Invert' }).check();
    await expect
      .poll(async () => (await stored('sites'))['shop-99.example.com']?.mode)
      .toBe('invert');
    await expect(page.locator('.head')).toBeInViewport();
    await page.getByRole('searchbox').fill('shop-49');
    await expect(page.locator('li')).toHaveCount(11);
    await page.getByRole('searchbox').fill('new.example.com');
    await page.keyboard.press('Enter');
    await expect(page.locator('li')).toHaveCount(501);
    await expect(row(page, 'new.example.com')).toBeInViewport();
  });

  test('breaks the name of a site only between its parts', async () => {
    const hosts = ['news.ycombinator.com', LONG, '[2001:db8:85a3::8a2e:370:7334]'];
    await set({ sites: off(...hosts) });
    // so low that it scrolls, because the scrollbar takes some of the room of the names
    const page = await kit.options('#sites', { width: 400, height: 300 });
    const lines = await page.locator('.host').evaluateAll((all) =>
      all.map((host) => {
        const range = document.createRange();
        const linesOf = (node: Node) => {
          range.selectNodeContents(node);
          return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
        };
        const parts = [...host.childNodes].filter(({ nodeType }) => nodeType === Node.TEXT_NODE);
        return { wraps: linesOf(host) > 1, linesOfAPart: Math.max(...parts.map(linesOf)) };
      }),
    );
    expect(lines).toEqual(hosts.map(() => ({ wraps: true, linesOfAPart: 1 })));
  });

  test('starts a view at its top, however far the one before was scrolled', async () => {
    await set({ sites: off(...Array.from({ length: 60 }, (_, i) => `shop-${i}.example.com`)) });
    const page = await kit.options('#sites', { width: 1280, height: 420 });
    await page.mouse.move(900, 300);
    await page.mouse.wheel(0, 1200);
    await expect(page.getByRole('heading', { level: 1 })).not.toBeInViewport();
    await page.getByRole('link', { name: 'Look' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Look' })).toBeInViewport();
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  test('follows a change that is made elsewhere', async () => {
    await set({ sites: off('a.com') });
    const page = await kit.options('#sites');
    await expect(page.locator('li')).toHaveCount(1);
    await set({ sites: { ...off('a.com'), 'b.com': { mode: 'invert' } }, listMode: 'on-list' });
    await expect(row(page, 'b.com').getByRole('radio', { name: 'Invert' })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Dark only on' })).toBeChecked();
    await set({ sites: {} });
    await expect(page.locator('li')).toHaveCount(0);
  });

  test('sets every parameter, and gives each one back to the preset', async () => {
    const page = await kit.options('#look');
    await page.getByRole('radio', { name: 'Contrast' }).check();
    await willStore('preset', 'contrast');
    await page.getByRole('slider', { name: 'Background darkness' }).press('ArrowLeft');
    await willStore('params', { A: 0.187 });
    await page.getByRole('radio', { name: 'Contrast' }).click();
    await willStore('params', {});

    await page.getByRole('button', { name: 'Advanced' }).click();
    for (const { name, step } of DIALS.flatMap(({ dials }) => dials)) {
      const fader = page.locator('.fader').filter({ has: page.getByText(name, { exact: true }) });
      const value = Number((PRESETS.contrast[name] - step).toFixed(3));
      await fader.getByRole('slider').press('ArrowLeft');
      await willStore('params', { [name]: value });
      await expect(fader.locator('.value')).toHaveText(String(value));
      await fader.getByRole('button', { name: /back to/ }).click();
      await willStore('params', {});
      await expect(fader.getByRole('slider')).toBeFocused();
    }
  });

  test('leaves the wheel to a page that scrolls until the dial has been taken', async () => {
    const page = await kit.options('#look', { width: 1280, height: 420 });
    await page.mouse.move(...(await onDial(page, 40)));
    await page.mouse.wheel(0, 100);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(50);
    expect(await stored('params')).toEqual({});
    await page.mouse.click(...(await onDial(page, 40)));
    const before = await page.evaluate(() => scrollY);
    await page.mouse.wheel(0, 100);
    await willStore('params', { A: 0.177 });
    expect(await page.evaluate(() => scrollY)).toBe(before);
  });

  test('catches a fader on the value of the preset while a hand moves it', async () => {
    await set({ params: { S: 0.1 } });
    const page = await kit.options('#look');
    await page.getByRole('button', { name: 'Advanced' }).click();
    const slider = page.getByRole('slider', { name: 'Grey text dimmer S' });
    const box = (await slider.boundingBox())!;
    const { min, max } = DIALS.flatMap(({ dials }) => dials).find(({ name }) => name === 'S')!;
    // the middle of a thumb of 16 px goes from 8 px after the left end to 8 px before the right one
    const at = (value: number) => ({
      x: 8 + ((value - min) / (max - min)) * (box.width - 16),
      y: box.height / 2,
    });
    const own = PRESETS.default.S;
    const pull = ({ x, y }: { x: number; y: number }) =>
      page.mouse.move(box.x + x, box.y + y, { steps: 8 });
    // hover waits until the faders have come out
    await slider.hover({ position: at(0.1) });
    await page.mouse.down();
    await pull(at(own + 0.03));
    await willStore('params', { S: 0.33 });
    await pull(at(own + 0.01));
    await willStore('params', {});
    await page.mouse.up();
    await expect(slider).toHaveValue(String(own));
    // the keys take every step, this one too
    await slider.press('ArrowRight');
    await expect.poll(async () => Number((await stored('params')).S)).toBeGreaterThan(own);
    // also after a touch that became a scroll of the page
    await slider.dispatchEvent('pointerdown');
    await slider.dispatchEvent('pointercancel');
    await slider.press('ArrowLeft');
    await slider.press('ArrowLeft');
    await expect.poll(async () => Number((await stored('params')).S)).toBeLessThan(own);
  });

  test('paints the sample page with the maths of the engine', async () => {
    await set({ preset: 'soft' });
    const page = await kit.options('#look');
    const paint = (part: string, property: string) =>
      page
        .locator(`.after ${part}`)
        .evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);
    const soft = PRESETS.soft;
    await expect
      .poll(() => paint('.sample', 'background-color'))
      .toBe(literalOut('#fff', 'bg', soft));
    expect(await paint('.sample', 'color')).toBe(literalOut('#212529', 'fg', soft));
    expect(await paint('[data-kind=danger]', 'background-color')).toBe(
      literalOut('#dc3545', 'bg', soft),
    );
    await page.getByRole('radio', { name: 'OLED' }).check();
    await expect.poll(() => paint('.sample', 'background-color')).toBe('rgb(0, 0, 0)');
    const before = page.locator('.shot:not(.after) .sample');
    await expect(before).toHaveCSS('background-color', 'rgb(255, 255, 255)');

    // the page around it is the same display: it takes the ground that the dial is turned to
    await page.mouse.move(...(await onDial(page, 0)));
    await page.mouse.wheel(0, -100);
    await expect.poll(() => paint('.sample', 'background-color')).toBe('rgb(1, 1, 1)');
    expect(
      await page
        .locator('.options')
        .evaluate((e) => getComputedStyle(e).getPropertyValue('--page')),
    ).toBe('#010101');

    const cut = page.getByRole('slider', { name: 'Part of the sample page shown before okdark' });
    await cut.press('Home');
    await expect(page.locator('.after')).toHaveCSS('clip-path', 'inset(0px 0px 0px 0%)');
  });

  test('sets the switches', async () => {
    const page = await kit.options('#general');
    for (const [label, name] of [
      ['Leave sites that are already dark', 'detectNativeDark'],
      ['Images', 'processImages'],
      ['Only when the system is dark', 'onlyWhenSystemDark'],
    ] as const) {
      const before = await stored(name);
      await page.getByText(label, { exact: true }).click();
      await willStore(name, !before);
      await expect(page.getByRole('switch', { name: label })).toBeChecked({ checked: !before });
    }
    await page.getByRole('switch', { name: 'okdark on every site' }).uncheck();
    await willStore('enabled', false);
  });

  test('shows the current shortcuts and opens the page that changes them', async () => {
    const page = await kit.options('#general', undefined, () => {
      const real = chrome.commands.getAll.bind(chrome.commands);
      chrome.commands.getAll = async () =>
        (await real()).map((c) =>
          c.name === 'toggle-site' ? { ...c, shortcut: 'Alt+Shift+K' } : c,
        );
    });
    await expect(page.getByText('Switch this site on or off')).toContainText('Alt+Shift+K');
    await expect(page.getByText('Switch okdark on or off')).toContainText('Not set');
    const opened = kit.context.waitForEvent('page');
    await page.getByRole('button', { name: 'Change in Chrome' }).click();
    await expect.poll(async () => (await opened).url()).toBe('chrome://extensions/shortcuts');
  });

  const choose = (page: Page, name: string, text: string) =>
    page
      .locator('input[type=file]')
      .setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });

  test('gives equal settings after export, reset and import', async () => {
    const mine: Settings = {
      v: 1,
      enabled: true,
      listMode: 'on-list',
      sites: { 'a.com': { mode: 'smart', forceSmart: true }, 'b.com': { mode: 'invert' } },
      preset: 'soft',
      params: { A: 0.1, S: 0.4 },
      detectNativeDark: false,
      processImages: true,
      onlyWhenSystemDark: true,
    };
    await kit.settings(mine);
    const page = await kit.options('#general');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('okdark-settings.json');
    const text = fs.readFileSync(await file.path(), 'utf8');
    expect(JSON.parse(text)).toEqual(mine);

    const ask = page.getByRole('group', { name: 'Reset' });
    const reset = page.locator('.buttons').getByRole('button', { name: 'Reset' });
    await reset.click();
    await ask.getByRole('button', { name: 'Keep' }).click();
    await expect(reset).toBeFocused();
    expect(await kit.stored()).toEqual(mine);
    await reset.click();
    await ask.getByRole('button', { name: 'Reset' }).click();
    await expect.poll(() => kit.stored()).toEqual(DEFAULT_SETTINGS);
    await expect(reset).toBeFocused();

    await choose(page, 'okdark-settings.json', text);
    await expect.poll(() => kit.stored()).toEqual(mine);
    await expect(told(page, 'Settings')).toContainText('Settings with 2 sites');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => kit.stored()).toEqual(DEFAULT_SETTINGS);
  });

  test('imports a Dark Reader file, lists what it skipped and takes it back', async () => {
    await set({ sites: { 'old.com': { mode: 'invert' } } });
    const page = await kit.options('#general');
    const json = { enabledByDefault: true, enabledFor: [], disabledFor: ['github.com', '/^x.*/'] };
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Import from Dark Reader' }).click();
    await (
      await chooser
    ).setFiles({
      name: 'Dark-Reader-Settings.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(json)),
    });
    await willStore('sites', { 'old.com': { mode: 'invert' }, 'github.com': { mode: 'off' } });
    await expect(told(page, 'Settings')).toContainText('1 site from Dark Reader, 1 skipped');
    await expect(told(page, 'Settings').locator('li')).toContainText('/^x.*/');
    await page.getByRole('button', { name: 'Undo' }).click();
    await willStore('sites', { 'old.com': { mode: 'invert' } });
  });

  test('changes nothing for a file it cannot read', async () => {
    await set({ sites: off('a.com') });
    const page = await kit.options('#general');
    await choose(page, 'a.json', '{ not json');
    await expect(told(page, 'Settings')).toHaveText('That file is not JSON');
    await expect(told(page, 'Settings').locator('[data-bad]')).toBeVisible();
    await choose(page, 'b.json', '{"v":7}');
    await expect(told(page, 'Settings')).toHaveText('That file holds no settings');
    await willStore('sites', off('a.com'));
  });

  test('says each time that what is kept was deleted, and when it was not', async () => {
    await set({ sites: off('a.com') });
    const page = await kit.options('#general');
    const key = page.getByRole('button', { name: 'Delete what is kept' });
    const says = told(page, 'Your data');
    await key.click();
    await expect(says).toHaveText(/^Deleted, your settings are as before\. Pages that are open/);
    await says.locator('.notice').evaluate((notice) => notice.toggleAttribute('data-old'));
    await key.click();
    await expect(says.locator('.notice:not([data-old])')).toHaveText(/^Deleted/);
    expect(await kit.stored()).toEqual({ ...DEFAULT_SETTINGS, sites: off('a.com') });

    await page.evaluate(() => {
      Object.assign(chrome.runtime, { sendMessage: () => Promise.reject(new Error('no worker')) });
    });
    await key.click();
    await expect(says).toHaveText('It could not be deleted');
  });

  test('is operable by keyboard alone, with a visible focus', async () => {
    await set({ sites: off('a.com') });
    const page = await kit.options('#sites');
    const frame = ['Sites', 'Look', 'General', 'okdark on every site'];
    expect(await tabStops(page)).toEqual([
      ...frame,
      'Dark everywhere except the sites I turn off',
      'Find or add a site',
      'Off',
      'Remove a.com',
    ]);
    await page.getByRole('link', { name: 'Look' }).press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Look');
    await reload(page);
    expect(await tabStops(page)).toEqual([
      ...frame,
      'Default',
      'Background darkness',
      'Advanced',
      'Part of the sample page shown before okdark',
    ]);
    await page.getByRole('link', { name: 'General' }).press('Enter');
    await reload(page);
    expect(await tabStops(page)).toEqual([
      ...frame,
      'Leave sites that are already dark',
      'Images',
      'Only when the system is dark',
      'Change in Chrome',
      'Export',
      'Import',
      'Import from Dark Reader',
      'Reset',
      'Delete what is kept',
    ]);
  });

  test('cuts no text and has no serious accessibility finding, wide and narrow', async () => {
    test.slow();
    test.slow();
    await set({
      sites: { ...off('a.com', LONG), 'mail.com': { mode: 'smart', forceSmart: true } },
    });
    for (const size of [
      { width: 1600, height: 900 },
      { width: 1280, height: 860 },
      { width: 760, height: 860 },
      { width: 400, height: 800 },
    ]) {
      for (const view of ['#sites', '#look', '#general']) {
        const page = await kit.options(view, size);
        if (view === '#look') await page.getByRole('button', { name: 'Advanced' }).click();
        if (view === '#general') {
          await page.locator('.buttons').getByRole('button', { name: 'Reset' }).click();
        }
        await page.waitForTimeout(300);
        expect(await badTexts(page), `${view} at ${size.width}`).toEqual([]);
        await expectAccessible(page);
        await page.close();
      }
    }
  });
});

test('has no text below 14 px where Chrome sets no minimum', async () => {
  const plain = await launchUi();
  try {
    await plain.settings({ ...DEFAULT_SETTINGS, sites: off('google.com') });
    const { popup } = await openPopup('https://docs.google.com/', { status: STATUS }, plain);
    const pages = [popup];
    for (const view of ['#sites', '#look', '#general']) pages.push(await plain.options(view));
    await pages[2]!.getByRole('button', { name: 'Advanced' }).click();
    for (const page of pages) expect(await badTexts(page)).toEqual([]);
  } finally {
    await plain.close();
  }
});

test('moves nothing when the user asked for less motion', async () => {
  const moving = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll('*')].flatMap((element) =>
        [undefined, '::before', '::after'].flatMap((pseudo) => {
          const { transitionProperty, transitionDuration } = getComputedStyle(element, pseudo);
          const durations = transitionDuration.split(', ');
          return transitionProperty
            .split(', ')
            .filter(
              (name, i) => parseFloat(durations[i % durations.length]!) > 0 && name !== 'opacity',
            )
            .filter((name) => !name.endsWith('color'))
            .map((name) => `${element.className} ${name}`);
        }),
      ),
    );
  await set({ sites: off('a.com') });
  const { popup } = await openPopup('https://github.com/');
  const options = [];
  for (const view of ['#sites', '#look', '#general']) options.push(await kit.options(view));
  for (const page of [popup, ...options]) {
    expect((await moving(page)).length).toBeGreaterThan(0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await moving(page)).toEqual([]);
  }
});
