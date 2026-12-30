import fs from 'node:fs';
import { AxeBuilder } from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';
import type { browser } from 'wxt/browser';
import { PRESETS, literalOut } from '../../src/core/color/roles.ts';
import { DEFAULT_SETTINGS } from '../../src/core/settings/schema.ts';
import type { Settings } from '../../src/core/settings/schema.ts';
import { DIALS } from '../../src/ui/look.ts';
import { SIGNS } from '../../src/ui/words/pen.ts';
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
  ground = '',
) {
  const { page: site, tab } = await on.site(url, ground);
  if (answers) await on.engine(tab, answers);
  return { site, popup: await on.popup(tab), tab };
}

async function reload(page: Page) {
  await page.reload();
  await page.locator('main').waitFor();
}

/** One of the two large words. */
const word = (page: Page, name: 'dark' | 'light' | 'as is') =>
  page.locator('.words').getByRole('radio', { name, exact: true });
const power = (popup: Page, name: 'on' | 'off') =>
  popup
    .getByRole('radiogroup', { name: 'okdark on every site' })
    .getByRole('radio', { name, exact: true });
/** A name on the band of darkness. */
const named = (popup: Page, name: string) =>
  popup.locator('.band').getByText(name, { exact: true });
const slider = (page: Page) => page.getByRole('slider', { name: 'Background darkness' });
const act = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const row = (page: Page, host: string) => page.locator(`li[data-host="${host}"]`);
/** What a section of the options page says about the button that was pressed in it. */
const told = (page: Page, section: string) =>
  page
    .locator('section', { has: page.getByRole('heading', { name: section }) })
    .getByRole('status');

/** The colour that a page of ours is printed on. */
const paper = (page: Page) => () =>
  page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);

/** What the pen has written beside the words, or nothing. */
const sign = (page: Page) => async () => {
  const strokes = await page
    .locator('.words .pen path')
    .evaluateAll((paths) => paths.map((path) => path.getAttribute('d')));
  return Object.entries(SIGNS).find(([, sign]) => sign.join() === strokes.join())?.[0] ?? null;
};

/** A point on the band, from 0 where it is lightest to 1 where it is black. */
async function onBand(page: Page, place: number): Promise<[x: number, y: number]> {
  const box = (await page.locator('.band').boundingBox())!;
  return [box.x + box.width * place, box.y + box.height / 2];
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
        // the two large words stand closer than their font is high, as a headline does
        const isHeadline = element.closest('.words');
        if (!isHeadline && (text.top < box.top - 2 || text.bottom > box.bottom + 2)) {
          bad.push(`too tall ${name}`);
        }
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
      const seen = ((globalThis as { stops?: Set<Element> }).stops ??= new Set());
      if (!at || at === document.body || seen.has(at)) return null;
      seen.add(at);
      const ring = (element: Element | null, pseudo?: string) => {
        const style = element && getComputedStyle(element, pseudo);
        const drawn = style?.outlineStyle === 'solid' && parseFloat(style.outlineWidth) >= 2;
        // a field has its caret, and the line that it is written on gets strong
        const lined =
          style?.borderBottomColor === style?.color && style?.borderBottomWidth === '2px';
        return (drawn || lined) && style?.opacity !== '0';
      };
      let ringed = ring(at);
      for (let up = at.parentElement; up && !ringed; up = up.parentElement) ringed = ring(up);
      const text = (at.labels?.[0] ?? at).cloneNode(true) as HTMLElement;
      for (const hidden of text.querySelectorAll('[aria-hidden=true]')) hidden.remove();
      const name = at.ariaLabel || text.textContent || at.tagName;
      return `${ringed ? '' : 'NO RING '}${name}`;
    });
    if (stop === null) break;
    stops.push(stop);
  }
  return stops;
}

test.describe('popup', () => {
  test('turns the site dark and light, and the pen says what is so', async () => {
    const { popup } = await openPopup('https://github.com/');
    await expect(popup.getByRole('heading', { level: 1 })).toHaveText('github.com');
    await expect(word(popup, 'dark')).toBeChecked();
    await expect(popup.getByRole('status')).toHaveText('12 style sheets, all fine');
    await expect.poll(sign(popup)).toBe('ok');

    await word(popup, 'light').click();
    await willStore('sites', off('github.com'));
    await expect(word(popup, 'light')).toBeChecked();
    await expect(popup.getByRole('status')).toHaveText('The page keeps its own colours');
    await expect.poll(sign(popup)).toBe('ok');
    await word(popup, 'dark').click();
    await willStore('sites', {});
    await expect(popup.getByRole('status')).toHaveText('12 style sheets, all fine');
  });

  test('inverts a page that came out wrong, and takes that back', async () => {
    const { popup } = await openPopup('https://github.com/');
    const invert = act(popup, 'invert');
    await invert.click();
    await willStore('sites', { 'github.com': { mode: 'invert' } });
    await expect(invert).toHaveAttribute('aria-pressed', 'true');
    await expect(word(popup, 'dark')).toBeChecked();
    await expect(popup.getByRole('status')).toHaveText('The whole page is inverted');
    await invert.click();
    await willStore('sites', {});
    await expect(invert).toHaveAttribute('aria-pressed', 'false');

    // from an inverted page the light one is one press away too
    await invert.click();
    await word(popup, 'light').click();
    await willStore('sites', off('github.com'));
    await expect(invert).toBeHidden();
  });

  test('is printed on the colour of the page, from the first moment', async () => {
    /** Runs before the popup: notes every colour that it was ever printed on. */
    const watch = () => {
      const papers: string[] = [];
      Object.assign(globalThis, { papers });
      new MutationObserver(() => {
        papers.push(document.documentElement.style.getPropertyValue('--ground'));
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ['style'] });
    };
    const papers = async (popup: Page) => {
      // longer than the last look at the page
      await popup.waitForTimeout(1000);
      return popup.evaluate(() => [
        ...new Set((globalThis as unknown as { papers: string[] }).papers),
      ]);
    };
    const beige = 'rgb(246, 246, 239)';
    const night = 'rgb(15, 20, 36)';

    const { tab } = await kit.site('https://news.ycombinator.com/', beige);
    await kit.engine(tab, { status: STATUS });
    const first = await kit.popup(tab, watch);
    expect(await papers(first)).toEqual(['#121212']);
    await word(first, 'light').click();
    await expect.poll(paper(first)).toBe(beige);
    await expect(first.locator(':root')).toHaveCSS('color-scheme', 'light');
    const second = await kit.popup(tab, watch);
    expect(await papers(second)).toEqual([beige]);
    await word(second, 'dark').click();
    await expect.poll(paper(second)).toBe('rgb(18, 18, 18)');

    const dark = await kit.site('https://linear.app/', night);
    await kit.engine(dark.tab, { status: { ...STATUS, native: true, verdict: 'dark' } });
    const third = await kit.popup(dark.tab, watch);
    expect(await papers(third)).toEqual([night]);
    await expect(third.locator(':root')).toHaveCSS('color-scheme', 'dark');
  });

  test('has the words in their colours as soon as the new paper is there', async () => {
    const { popup } = await openPopup('https://paper.test/');
    for (const word of ['light', 'dark']) {
      const fading = await popup.evaluate(async (name) => {
        document.querySelector<HTMLInputElement>(`.words input[aria-label=${name}]`)!.click();
        const names = () =>
          document
            .getAnimations()
            .map((a) => (a instanceof CSSTransition ? a.transitionProperty : 'a keyframe'));
        const blind = () =>
          document.getAnimations().some(({ effect }) => (effect as KeyframeEffect).pseudoElement);
        while (!blind()) await new Promise(requestAnimationFrame);
        const running = names();
        while (blind()) await new Promise(requestAnimationFrame);
        return running;
      }, word);
      expect(fading, word).toContain('a keyframe');
      expect(fading, word).not.toContain('color');
    }
  });

  test('sets the global switch, and dark is a way back from it', async () => {
    const { popup } = await openPopup('https://github.com/');
    await power(popup, 'off').click();
    await willStore('enabled', false);
    await expect(popup.getByRole('status')).toHaveText('Off on every site');
    await expect(word(popup, 'light')).toBeChecked();
    await expect.poll(paper(popup)).toBe('rgb(255, 255, 255)');
    await power(popup, 'on').click();
    await willStore('enabled', true);
    await expect(word(popup, 'dark')).toBeChecked();
    await expect(popup.getByRole('status')).toHaveText('12 style sheets, all fine');

    for (const sites of [{}, { 'github.com': { mode: 'invert' } }]) {
      await set({ sites, enabled: false });
      await expect(word(popup, 'light')).toBeChecked();
      await word(popup, 'dark').click();
      await willStore('enabled', true);
      await expect(power(popup, 'on')).toBeChecked();
      expect(await stored('sites')).toEqual(sites);
    }
  });

  test('says that only chosen sites go dark where that is so', async () => {
    await set({ listMode: 'on-list' });
    const { popup } = await openPopup('https://github.com/');
    await expect(popup.getByRole('radiogroup', { name: 'okdark on chosen sites' })).toBeVisible();
    await expect(word(popup, 'light')).toBeChecked();
    await word(popup, 'dark').click();
    await willStore('sites', { 'github.com': { mode: 'smart' } });
    await word(popup, 'light').click();
    await willStore('sites', off('github.com'));
  });

  test('sets the preset, and its own ground goes with it', async () => {
    const { popup } = await openPopup('https://github.com/');
    await slider(popup).press('ArrowRight');
    await willStore('params', { A: 0.177 });
    await named(popup, 'black').click();
    await willStore('preset', 'oled');
    await willStore('params', {});
    await expect.poll(paper(popup)).toBe('rgb(0, 0, 0)');
    await expect(slider(popup)).toHaveAttribute('aria-valuetext', '#000000, black');
  });

  test('takes a darkness back when the current preset is picked again', async () => {
    await set({ params: { A: 0.05, T: 0.9 } });
    const { popup } = await openPopup('https://github.com/');
    await named(popup, 'dark').click();
    await willStore('params', { T: 0.9 });
  });

  test('has contrast in the place of dark for who has set it', async () => {
    await set({ preset: 'contrast', params: { A: 0.1 } });
    const { popup } = await openPopup('https://github.com/');
    await expect(named(popup, 'dark')).toHaveCount(0);
    await named(popup, 'contrast').click();
    await willStore('params', {});
    expect(await stored('preset')).toBe('contrast');
    await expect(slider(popup)).toHaveAttribute('aria-valuetext', '#121212, contrast');
  });

  test('takes a name by a press and any dark between them by a pull', async () => {
    const { popup } = await openPopup('https://github.com/');
    // every place of the band belongs to a name
    await popup.mouse.click(...(await onBand(popup, 0.3)));
    await willStore('preset', 'soft');
    await popup.mouse.click(...(await onBand(popup, 0.98)));
    await willStore('preset', 'oled');
    // a hand that trembles has not pulled
    const [x, y] = await onBand(popup, 0.6);
    await popup.mouse.move(x, y);
    await popup.mouse.down();
    await popup.mouse.move(x + 2, y);
    await popup.mouse.up();
    await willStore('preset', 'default');
    expect(await stored('params')).toEqual({});

    await popup.mouse.down();
    await popup.mouse.move(...(await onBand(popup, 0.65)), { steps: 8 });
    await expect(slider(popup)).toHaveAttribute('aria-valuetext', '#0a0a0a');
    // the popup shows what the page gets, while the hand is still on it
    await expect.poll(paper(popup)).toBe('rgb(10, 10, 10)');
    // it catches on a name, and stops at the ends however far the hand goes
    await popup.mouse.move(...(await onBand(popup, 0.515)), { steps: 4 });
    await expect(slider(popup)).toHaveAttribute('aria-valuetext', '#121212, dark');
    await popup.mouse.move(...(await onBand(popup, 3)), { steps: 4 });
    await expect(slider(popup)).toHaveAttribute('aria-valuetext', '#000000, black');
    await popup.mouse.move(...(await onBand(popup, -2)), { steps: 4 });
    await popup.mouse.up();
    await willStore('params', { A: 0.25 });
    // it was let go: nothing follows the hand any more
    await popup.mouse.move(...(await onBand(popup, 0.8)), { steps: 4 });
    await expect(slider(popup)).toHaveAttribute('aria-valuetext', '#222222');

    // the keys go on where the hand has stopped
    expect(await hasRing(popup)).toBe(false);
    await popup.keyboard.press('End');
    await willStore('params', { A: 0 });
    expect(await hasRing(popup)).toBe(true);
  });

  test('goes from name to name with the big steps of the keyboard', async () => {
    const { popup } = await openPopup('https://github.com/');
    for (const [key, words] of [
      ['PageUp', '#000000, black'],
      ['PageDown', '#121212, dark'],
      ['PageDown', '#1b1b1b, soft'],
      ['Home', '#222222'],
      ['PageUp', '#1b1b1b, soft'],
      ['ArrowRight', '#1a1a1a'],
    ] as const) {
      await slider(popup).press(key);
      await expect(slider(popup)).toHaveAttribute('aria-valuetext', words);
    }
  });

  test('writes a pulled darkness at most every 100 ms and ends on the last value', async () => {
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
    await popup.mouse.move(...(await onBand(popup, 0.02)));
    await popup.mouse.down();
    for (let i = 0; i <= 60; i++) {
      await popup.mouse.move(...(await onBand(popup, 0.02 + (i / 60) * 0.96)));
      await popup.waitForTimeout(8);
    }
    await popup.mouse.up();
    await expect(slider(popup)).toHaveAttribute('aria-valuetext', '#000000, black');
    // the last write is on its way for as long as the disk takes
    await willStore('params', { A: 0 });
    await popup.waitForTimeout(400);
    const times = await popup.evaluate(() => (globalThis as unknown as { times: number[] }).times);
    const gaps = times.slice(1).map((time, i) => time - times[i]!);
    expect(gaps.length).toBeGreaterThan(2);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(99);
  });

  test('names the parent domain a rule belongs to and can set one host apart', async () => {
    await set({ sites: off('google.com') });
    const { popup } = await openPopup('https://docs.google.com/');
    await expect(popup.getByText('Set for all of google.com')).toBeVisible();
    await expect(popup.locator('h1 [data-sub]')).toHaveText('docs.');
    await act(popup, 'only here').click();
    await willStore('sites', off('google.com', 'docs.google.com'));
    await expect(popup.locator('h1 [data-sub]')).toHaveCount(0);
    await word(popup, 'dark').click();
    await willStore('sites', { ...off('google.com'), 'docs.google.com': { mode: 'smart' } });
    await expect(popup.getByText('Set for this host only')).toBeVisible();
    await act(popup, 'like google.com').click();
    await willStore('sites', off('google.com'));
    await expect(word(popup, 'light')).toBeChecked();
    // Without setting it apart the change is one for the whole domain.
    await word(popup, 'dark').click();
    await willStore('sites', {});
  });

  test('has the page as it is for the other word where it is dark by itself', async () => {
    const native = { ...STATUS, native: true, verdict: 'dark' };
    const { popup } = await openPopup('https://linear.app/', { status: native }, kit, '#0f1424');
    const height = () => popup.locator('.popup').evaluate((element) => element.clientHeight);
    await expect(popup.getByRole('status')).toHaveText('This page is dark by itself');
    // without okdark this page is not a light one
    await expect(word(popup, 'light')).toHaveCount(0);
    await expect(word(popup, 'as is')).toBeChecked();
    await expect(act(popup, 'check')).toBeHidden();
    const before = await height();
    await word(popup, 'dark').click();
    await willStore('sites', { 'linear.app': { mode: 'smart', forceSmart: true } });
    await expect(word(popup, 'dark')).toBeChecked();
    await expect(act(popup, 'check')).toBeVisible();
    expect(await height()).toBe(before);
    await word(popup, 'as is').click();
    await willStore('sites', { 'linear.app': { mode: 'smart', leaveNative: true } });
    await expect(word(popup, 'as is')).toBeChecked();
  });

  test('knows that dark sites are darkened when detection is off', async () => {
    await set({ detectNativeDark: false });
    const { popup } = await openPopup('https://linear.app/', {
      status: { ...STATUS, verdict: 'dark' },
    });
    await expect(word(popup, 'dark')).toBeChecked();
    await word(popup, 'as is').click();
    await willStore('sites', { 'linear.app': { mode: 'smart', leaveNative: true } });
  });

  test('darkens a dark page also when it was switched off here or everywhere', async () => {
    for (const change of [{ sites: off('linear.app') }, { enabled: false }]) {
      await set(change);
      const { popup } = await openPopup('https://linear.app/', null, kit, '#0f1424');
      await expect(word(popup, 'as is')).toBeChecked();
      await word(popup, 'dark').click();
      await willStore('sites', { 'linear.app': { mode: 'smart', forceSmart: true } });
      await willStore('enabled', true);
      await expect(word(popup, 'dark')).toBeChecked();
    }
  });

  test('lets go of a site that was left as it is and has turned light', async () => {
    await set({ sites: { 'linear.app': { mode: 'smart', leaveNative: true } } });
    const status = { ...STATUS, native: true };
    const { popup } = await openPopup('https://linear.app/', { status }, kit, '#ffffff');
    await expect(word(popup, 'light')).toBeChecked();
    await word(popup, 'dark').click();
    await willStore('sites', {});
    await expect(word(popup, 'as is')).toHaveCount(0);
  });

  test('has a clear state for a page where no extension runs', async () => {
    const { popup } = await openPopup('chrome://version/', null);
    await expect(popup.getByRole('heading', { level: 1 })).toHaveText('not here');
    await expect(popup.getByRole('status')).toHaveText('Chrome runs no extensions on this page');
    for (const name of ['dark', 'light'] as const) await expect(word(popup, name)).toBeDisabled();
    expect(await sign(popup)()).toBeNull();
    await expect(act(popup, 'check')).toBeHidden();
  });

  test('says why a page stays light while the system is light, and can change it', async () => {
    await set({ onlyWhenSystemDark: true });
    const { popup } = await openPopup('https://github.com/');
    await expect(popup.getByRole('status')).toHaveText('Off while the system is light');
    await expect(word(popup, 'dark')).toBeDisabled();
    await act(popup, 'dark anyway').click();
    await willStore('onlyWhenSystemDark', false);
    await expect(word(popup, 'dark')).toBeChecked();
  });

  test('offers a reload when nothing in the tab answers', async () => {
    const { popup, site } = await openPopup('https://github.com/', null);
    await expect(popup.getByRole('status')).toHaveText('Not running in this tab yet');
    await expect.poll(sign(popup)).toBe('doubt');
    const loaded = site.waitForEvent('load');
    await act(popup, 'reload the page').click();
    await loaded;
  });

  test('offers a reload when the page does not follow a change', async () => {
    const { popup } = await openPopup('https://github.com/', { status: STATUS, stays: 'smart' });
    await act(popup, 'invert').click();
    await expect(popup.getByRole('status')).toHaveText('The page has not changed');
    await expect(act(popup, 'reload the page')).toBeVisible();
    await act(popup, 'invert').click();
    await expect(popup.getByRole('status')).toHaveText('12 style sheets, all fine');
  });

  test('hears an engine that starts while it is open', async () => {
    await set({ sites: off('github.com') });
    const { popup, tab } = await openPopup('https://github.com/', null);
    await expect(popup.getByRole('status')).toHaveText('The page keeps its own colours');
    await kit.engine(tab, { status: STATUS });
    await word(popup, 'dark').click();
    await expect(popup.getByRole('status')).toHaveText('12 style sheets, all fine');
  });

  test('warns about a degraded page and about the dark mode of Chrome', async () => {
    const degraded = { ...STATUS, degraded: true, counts: { ...COUNTS, failed: 2 } };
    const first = await openPopup('https://github.com/', { status: degraded });
    await expect(first.popup.getByText('2 of 14 style sheets could not be read')).toBeVisible();
    await expect.poll(sign(first.popup)).toBe('doubt');
    const second = await openPopup('https://github.com/', {
      status: { ...STATUS, chromeFlag: true },
    });
    await expect(second.popup.getByRole('status')).toContainText('Chrome darkens this page');
    const opened = kit.context.waitForEvent('page');
    await act(second.popup, 'open the flag').click();
    await expect.poll(async () => (await opened).url()).toContain('#enable-force-dark');
  });

  test('leaves a page to Dark Reader where that is on too', async () => {
    const status = { ...STATUS, rival: true, native: true, verdict: 'dark' };
    const { popup } = await openPopup('https://github.com/', { status });
    await expect(popup.getByRole('status')).toHaveText('Dark Reader is on too, use only one');
    await expect.poll(sign(popup)).toBe('doubt');
    await expect(word(popup, 'as is')).toBeChecked();
    await expect(word(popup, 'dark')).toBeDisabled();
  });

  test('checks the page on demand and shows both numbers', async () => {
    const { popup } = await openPopup('https://github.com/', { status: STATUS, audit: AUDIT });
    await expect(popup.getByText('hard to read')).toHaveCount(0);
    await act(popup, 'check').click();
    await expect(popup.getByText('4 of 212 texts hard to read, 1 worse than before')).toBeVisible();
    // In another mode the page looks different, so these numbers say nothing about it.
    await act(popup, 'invert').click();
    await expect(popup.getByRole('status')).toHaveText('The whole page is inverted');
    await expect(popup.getByText('hard to read')).toHaveCount(0);
    await expect(act(popup, 'check')).toBeDisabled();
  });

  test('copies a report without the address of the page', async () => {
    const { popup } = await openPopup('https://github.com/acme/secret-plan?token=1');
    await act(popup, 'copy report').click();
    await expect(act(popup, 'copied')).toBeVisible();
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
    await expect(word(popup, 'light')).toBeChecked();
    await expect(slider(popup)).toHaveAttribute('aria-valuetext', '#1b1b1b, soft');
  });

  test('fits with a long host, every line there is and a minimum font of 14 px', async () => {
    await set({ sites: { 'example.com': { mode: 'smart', forceSmart: true } } });
    const { popup } = await openPopup(`https://${LONG}/`, {
      status: { ...STATUS, degraded: true, counts: { ...COUNTS, failed: 2, lost: 1200 } },
      audit: AUDIT,
    });
    await act(popup, 'check').click();
    await expect(popup.getByText('hard to read')).toBeVisible();
    await expect(act(popup, 'only here')).toBeVisible();
    await popup.waitForTimeout(350);
    expect(await badTexts(popup)).toEqual([]);
    const { width, height } = await popup
      .locator('.popup')
      .evaluate((element) => element.getBoundingClientRect().toJSON());
    expect(width).toBe(340);
    // Chrome gives a popup no more than 600 px
    expect(height).toBeLessThanOrEqual(560);
    expect(await popup.locator('.popup').evaluate((e) => e.scrollHeight)).toBe(height);
  });

  test('has the same height for a page that is dark and one that is not', async () => {
    const { popup } = await openPopup('https://github.com/');
    const height = () =>
      popup.locator('.popup').evaluate((element) => element.getBoundingClientRect().height);
    const dark = await height();
    await word(popup, 'light').click();
    await expect(word(popup, 'light')).toBeChecked();
    expect(await height()).toBe(dark);
    await power(popup, 'off').click();
    await willStore('enabled', false);
    expect(await height()).toBe(dark);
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
      'options',
      'dark',
      'invert',
      'check',
      'copy report',
      'on',
      'Background darkness',
    ]);
    await reload(popup);
    for (const key of ['Tab', 'Tab', 'ArrowDown']) await popup.keyboard.press(key);
    await willStore('sites', off('github.com'));
    await expect(word(popup, 'light')).toBeFocused();
    // what helps with a page that came out wrong is not there for one that was left alone
    await popup.keyboard.press('Tab');
    await expect(power(popup, 'on')).toBeFocused();
    await popup.keyboard.press('ArrowRight');
    await willStore('enabled', false);
    await popup.keyboard.press('ArrowLeft');
    await willStore('enabled', true);
    await popup.keyboard.press('Tab');
    await popup.keyboard.press('End');
    await willStore('params', { A: 0 });
    for (let i = 0; i < 2; i++) await popup.keyboard.press('Shift+Tab');
    await popup.keyboard.press('ArrowUp');
    await willStore('sites', {});
    await popup.keyboard.press('Tab');
    await popup.keyboard.press('Space');
    await willStore('sites', { 'github.com': { mode: 'invert' } });
    for (let i = 0; i < 2; i++) await popup.keyboard.press('Shift+Tab');
    const opened = kit.context.waitForEvent('page');
    await popup.keyboard.press('Enter');
    await expect.poll(async () => (await opened).url()).toContain('/options.html');
  });

  test('asks for no frame, and rests once a change is done', async () => {
    const { tab } = await kit.site('https://github.com/');
    await kit.engine(tab, { status: STATUS });
    const popup = await kit.popup(tab, () => {
      const count = { frames: 0 };
      globalThis.requestAnimationFrame = () => ++count.frames;
      Object.assign(globalThis, { count });
    });
    const moving = () =>
      popup.evaluate(() => document.getAnimations().map((animation) => String(animation)));
    expect(await moving()).toEqual([]);
    for (const change of [
      () => named(popup, 'black').click(),
      () => word(popup, 'light').click(),
      () => power(popup, 'off').click(),
      () => word(popup, 'dark').click(),
      () => act(popup, 'invert').click(),
    ]) {
      await change();
      await popup.waitForTimeout(900);
      expect(await moving()).toEqual([]);
    }
    const { frames } = await popup.evaluate(
      () => (globalThis as unknown as { count: { frames: number } }).count,
    );
    expect(frames).toBe(0);
  });

  test('has no serious accessibility finding in any state', async () => {
    test.slow();
    for (const [url, settings, answers, ground] of [
      ['https://github.com/', {}, { status: STATUS }],
      ['https://github.com/', { sites: off('github.com') }, { status: STATUS }],
      ['https://github.com/', { sites: off('github.com') }, { status: STATUS }, '#f6f6ef'],
      ['https://github.com/', { sites: off('github.com') }, { status: STATUS }, '#c0392b'],
      ['https://github.com/', { sites: { 'github.com': { mode: 'invert' } } }, { status: STATUS }],
      ['https://github.com/', {}, { status: { ...STATUS, chromeFlag: true } }],
      ['https://github.com/', { preset: 'oled' }, { status: STATUS }],
      ['https://github.com/', { params: { A: 0.25 } }, { status: STATUS }],
      ['https://docs.google.com/', { sites: off('google.com') }, { status: STATUS }],
      [
        'https://linear.app/',
        {},
        { status: { ...STATUS, native: true, verdict: 'dark' } },
        '#0f1424',
      ],
      ['https://github.com/', { enabled: false }, null],
      ['https://github.com/', { onlyWhenSystemDark: true }, null],
      ['chrome://version/', {}, null],
    ] as const) {
      await set(settings);
      const { popup } = await openPopup(url, answers, kit, ground);
      await popup.waitForTimeout(300);
      await expectAccessible(popup);
    }
  });
});

/** The links in the navigation that the pen has underlined. */
const underlined = (page: Page) => () =>
  page
    .locator('nav a')
    .evaluateAll((links) =>
      links
        .filter((link) => getComputedStyle(link, '::after').clipPath === 'inset(0px)')
        .map((link) => link.textContent),
    );

test.describe('options', () => {
  test('underlines the open view and no other, at every width', async () => {
    for (const width of [1280, 900, 640, 320]) {
      const page = await kit.options('#sites', { width, height: 760 });
      for (const name of ['look', 'general', 'sites']) {
        await page.getByRole('link', { name }).click();
        await expect(page.getByRole('heading', { level: 1 })).toContainText(name);
        await expect.poll(underlined(page), `${name} at ${width} px`).toEqual([name]);
      }
      await page.close();
    }
  });

  test('is the first page to follow the words', async () => {
    const page = await kit.options('#sites');
    await expect(word(page, 'dark')).toBeChecked();
    expect(await paper(page)()).toBe('rgb(18, 18, 18)');
    await word(page, 'light').click();
    await willStore('enabled', false);
    await expect.poll(paper(page)).toBe('rgb(255, 255, 255)');
    await word(page, 'dark').click();
    await willStore('enabled', true);
    await expect.poll(paper(page)).toBe('rgb(18, 18, 18)');
  });

  test('sets the list mode and keeps every rule', async () => {
    await set({ sites: off('a.com', 'b.com') });
    const page = await kit.options('#sites');
    await page.getByRole('radio', { name: 'dark only on the sites I turn on' }).check();
    await willStore('listMode', 'on-list');
    await willStore('sites', off('a.com', 'b.com'));
    await page.getByRole('radio', { name: 'dark everywhere, except the sites I turn off' }).check();
    await willStore('listMode', 'off-list');
  });

  test('adds the host of a pasted address, finds sites and shows when none match', async () => {
    const page = await kit.options('#sites');
    const find = page.getByRole('searchbox', { name: 'Find or add a site' });
    const add = act(page, 'add');
    await expect(page.getByText('No sites turned off yet')).toBeVisible();
    await expect(add).toBeHidden();

    await find.fill('https://Calendar.google.com/week?a=1');
    await expect(page.getByText('calendar.google.com is not on the list')).toBeVisible();
    await find.press('Enter');
    await willStore('sites', off('calendar.google.com'));
    await expect(row(page, 'calendar.google.com')).toBeVisible();
    await expect(find).toHaveValue('');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('sites 1');

    await find.fill('calendar');
    await expect(page.locator('li')).toHaveCount(1);
    await find.fill('calendar.google.com');
    await expect(add).toBeHidden();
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
    await row(page, 'github.com').getByRole('radio', { name: 'inverted' }).check();
    await willStore('sites', { 'github.com': { mode: 'invert' } });
    await row(page, 'github.com').getByRole('radio', { name: 'dark' }).check();
    await willStore('sites', {});
    await expect(row(page, 'github.com').getByRole('radio', { name: 'dark' })).toBeChecked();
    await row(page, 'github.com').getByRole('radio', { name: 'off' }).check();
    await willStore('sites', off('github.com'));
  });

  test('says at rest only how a site is, and offers the rest to a hand and to the keys', async () => {
    await set({ sites: off('a.com') });
    const page = await kit.options('#sites');
    const shown = () =>
      row(page, 'a.com')
        .locator('label, .remove')
        .evaluateAll((all) =>
          all.filter((one) => getComputedStyle(one).opacity === '1').map((one) => one.textContent),
        );
    const all = ['dark', 'inverted', 'off', 'remove'];
    await expect.poll(shown).toEqual(['off']);
    await row(page, 'a.com').hover();
    await expect.poll(shown).toEqual(all);
    await page.mouse.move(2, 2);
    await expect.poll(shown).toEqual(['off']);
    await row(page, 'a.com').getByRole('radio', { name: 'off' }).focus();
    await expect.poll(shown).toEqual(all);
    // where there is little room a finger may be all there is
    await page.setViewportSize({ width: 600, height: 700 });
    await page.getByRole('searchbox').focus();
    await expect.poll(shown).toEqual(all);
  });

  test('tells what is dark by itself from what is darkened all the same', async () => {
    const [left, forced] = [{ leaveNative: true }, { forceSmart: true }];
    await set({
      sites: { 'a.com': { mode: 'smart', ...left }, 'b.com': { mode: 'smart', ...forced } },
    });
    const page = await kit.options('#sites');
    await expect(row(page, 'a.com')).toContainText('dark by itself');
    await expect(row(page, 'b.com')).toContainText('darkened anyway');
  });

  test('removes a site and brings it back as it was, by keyboard', async () => {
    const mail = { mode: 'smart', forceSmart: true };
    await set({ sites: { ...off('a.com', 'z.com'), 'mail.com': mail } });
    const page = await kit.options('#sites');
    await expect(row(page, 'mail.com')).toContainText('darkened anyway');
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
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('sites 500');
    const last = row(page, 'shop-99.example.com');
    await last.getByRole('radio', { name: 'inverted' }).check();
    await expect
      .poll(async () => (await stored('sites'))['shop-99.example.com']?.mode)
      .toBe('invert');
    await expect(page.locator('.find')).toBeInViewport();
    await page.getByRole('searchbox').fill('shop-49');
    await expect(page.locator('li')).toHaveCount(11);
    await page.getByRole('searchbox').fill('new.example.com');
    await page.keyboard.press('Enter');
    await expect(page.locator('li')).toHaveCount(501);
    await expect(row(page, 'new.example.com')).toBeInViewport();
  });

  test('breaks the name of a site only between its parts', async () => {
    const hosts = [
      '[2001:db8:85a3::8a2e:370:7334]',
      'accounts.eu1.my-long-company-name.example.co.uk',
      LONG,
    ];
    await set({ sites: off(...hosts) });
    // so narrow that every one of them has to break
    const page = await kit.options('#sites', { width: 260, height: 300 });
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
    await page.getByRole('link', { name: 'look' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'look' })).toBeInViewport();
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  test('follows a change that is made elsewhere', async () => {
    await set({ sites: off('a.com') });
    const page = await kit.options('#sites');
    await expect(page.locator('li')).toHaveCount(1);
    await set({ sites: { ...off('a.com'), 'b.com': { mode: 'invert' } }, listMode: 'on-list' });
    await expect(row(page, 'b.com').getByRole('radio', { name: 'inverted' })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'dark only on' })).toBeChecked();
    await set({ sites: {} });
    await expect(page.locator('li')).toHaveCount(0);
  });

  const preset = (page: Page, name: string) =>
    page.getByRole('radiogroup', { name: 'How dark' }).getByRole('radio', { name, exact: true });

  test('sets every parameter, and gives each one back to the preset', async () => {
    const page = await kit.options('#look');
    await preset(page, 'contrast').check();
    await willStore('preset', 'contrast');
    await slider(page).press('ArrowLeft');
    await willStore('params', { A: 0.187 });
    await expect(preset(page, 'contrast')).not.toBeChecked();
    await preset(page, 'contrast').check();
    await willStore('params', {});

    await act(page, 'fine tuning').click();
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

  test('takes the dark that a press meets, and shows its number', async () => {
    const page = await kit.options('#look');
    const number = page.locator('.band .value');
    await expect(number).toHaveText('#121212');
    await page.mouse.click(...(await onBand(page, 0.65)));
    await expect(number).toHaveText('#0a0a0a');
    await expect.poll(paper(page)).toBe('rgb(10, 10, 10)');
    await page.mouse.click(...(await onBand(page, 0.99)));
    await willStore('params', { A: 0 });
    await expect(number).toHaveText('#000000');
    // the wheel belongs to the page
    await page.setViewportSize({ width: 1280, height: 420 });
    await page.mouse.move(...(await onBand(page, 0.2)));
    await page.mouse.wheel(0, 100);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(50);
    await expect(number).toHaveText('#000000');
  });

  test('catches a fader on the value of the preset while a hand moves it', async () => {
    await set({ params: { S: 0.1 } });
    const page = await kit.options('#look');
    await act(page, 'fine tuning').click();
    const fader = page.getByRole('slider', { name: 'grey text dimmer S' });
    const box = (await fader.boundingBox())!;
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
    await fader.hover({ position: at(0.1) });
    await page.mouse.down();
    await pull(at(own + 0.03));
    await willStore('params', { S: 0.33 });
    await pull(at(own + 0.01));
    await willStore('params', {});
    await page.mouse.up();
    await expect(fader).toHaveValue(String(own));
    // the keys take every step, this one too
    await fader.press('ArrowRight');
    await expect.poll(async () => Number((await stored('params')).S)).toBeGreaterThan(own);
    // also after a touch that became a scroll of the page
    await fader.dispatchEvent('pointerdown');
    await fader.dispatchEvent('pointercancel');
    await fader.press('ArrowLeft');
    await fader.press('ArrowLeft');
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
    await preset(page, 'black').check();
    await expect.poll(() => paint('.sample', 'background-color')).toBe('rgb(0, 0, 0)');
    const before = page.locator('.shot:not(.after) .sample');
    await expect(before).toHaveCSS('background-color', 'rgb(255, 255, 255)');

    // the page around it has the same ground
    await slider(page).press('ArrowLeft');
    await expect.poll(() => paint('.sample', 'background-color')).toBe('rgb(1, 1, 1)');
    expect(await paper(page)()).toBe('rgb(1, 1, 1)');

    const cut = page.getByRole('slider', { name: 'Part of the sample page shown before okdark' });
    await cut.press('Home');
    await expect(page.locator('.after')).toHaveCSS('clip-path', 'inset(0px 0px 0px 0%)');
  });

  test('sets the switches', async () => {
    const page = await kit.options('#general');
    for (const [label, name] of [
      ['leave sites that are dark by themselves', 'detectNativeDark'],
      ['pictures, icons and charts too', 'processImages'],
      ['only when the system is dark', 'onlyWhenSystemDark'],
    ] as const) {
      const before = await stored(name);
      const choice = page.getByRole('radiogroup', { name: label });
      await choice.getByRole('radio', { name: before ? 'off' : 'on', exact: true }).check();
      await willStore(name, !before);
      await choice.getByRole('radio', { name: before ? 'on' : 'off', exact: true }).check();
      await willStore(name, before);
    }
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
    await expect(page.getByText('Switch okdark on or off')).toContainText('not set');
    const opened = kit.context.waitForEvent('page');
    await act(page, 'change in Chrome').click();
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
    await act(page, 'export').click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('okdark-settings.json');
    const text = fs.readFileSync(await file.path(), 'utf8');
    expect(JSON.parse(text)).toEqual(mine);

    const ask = page.getByRole('group', { name: 'Reset' });
    const reset = act(page, 'reset');
    await reset.click();
    await ask.getByRole('button', { name: 'keep them' }).click();
    await expect(reset).toBeFocused();
    expect(await kit.stored()).toEqual(mine);
    await reset.click();
    await ask.getByRole('button', { name: 'yes, reset' }).click();
    await expect.poll(() => kit.stored()).toEqual(DEFAULT_SETTINGS);
    await expect(reset).toBeFocused();

    await choose(page, 'okdark-settings.json', text);
    await expect.poll(() => kit.stored()).toEqual(mine);
    await expect(told(page, 'settings')).toContainText('Settings with 2 sites');
    await act(page, 'undo').click();
    await expect.poll(() => kit.stored()).toEqual(DEFAULT_SETTINGS);
  });

  test('imports a Dark Reader file, lists what it skipped and takes it back', async () => {
    await set({ sites: { 'old.com': { mode: 'invert' } } });
    const page = await kit.options('#general');
    const json = { enabledByDefault: true, enabledFor: [], disabledFor: ['github.com', '/^x.*/'] };
    const chooser = page.waitForEvent('filechooser');
    await act(page, 'import from Dark Reader').click();
    await (
      await chooser
    ).setFiles({
      name: 'Dark-Reader-Settings.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(json)),
    });
    await willStore('sites', { 'old.com': { mode: 'invert' }, 'github.com': { mode: 'off' } });
    await expect(told(page, 'settings')).toContainText('1 site from Dark Reader, 1 skipped');
    await expect(told(page, 'settings').locator('li')).toContainText('/^x.*/');
    await act(page, 'undo').click();
    await willStore('sites', { 'old.com': { mode: 'invert' } });
  });

  test('changes nothing for a file it cannot read', async () => {
    await set({ sites: off('a.com') });
    const page = await kit.options('#general');
    await choose(page, 'a.json', '{ not json');
    await expect(told(page, 'settings')).toHaveText('That file is not JSON');
    await expect(told(page, 'settings').locator('[data-bad]')).toBeVisible();
    await choose(page, 'b.json', '{"v":7}');
    await expect(told(page, 'settings')).toHaveText('That file holds no settings');
    await willStore('sites', off('a.com'));
  });

  test('says each time that what is kept was deleted, and when it was not', async () => {
    await set({ sites: off('a.com') });
    const page = await kit.options('#general');
    const key = act(page, 'delete what is kept');
    const says = told(page, 'your data');
    await key.click();
    await expect(says).toHaveText(/^Deleted, your settings are as before\. Pages that are open/);
    await says.locator('.told').evaluate((notice) => notice.toggleAttribute('data-old'));
    await key.click();
    await expect(says.locator('.told:not([data-old])')).toHaveText(/^Deleted/);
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
    const frame = ['dark', 'sites', 'look', 'general'];
    expect(await tabStops(page)).toEqual([
      ...frame,
      'dark everywhere, except the sites I turn off',
      'Find or add a site',
      'off',
      'Remove a.com',
    ]);
    await page.getByRole('link', { name: 'look' }).press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('look');
    await reload(page);
    expect(await tabStops(page)).toEqual([
      ...frame,
      'dark',
      'Background darkness',
      'Part of the sample page shown before okdark',
      'fine tuning',
    ]);
    await page.getByRole('link', { name: 'general' }).press('Enter');
    await reload(page);
    expect(await tabStops(page)).toEqual([
      ...frame,
      'on',
      'on',
      'off',
      'change in Chrome',
      'export',
      'import',
      'import from Dark Reader',
      'reset',
      'delete what is kept',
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
        if (view === '#look') await act(page, 'fine tuning').click();
        if (view === '#general') await act(page, 'reset').click();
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
    await act(pages[2]!, 'fine tuning').click();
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
  // the change is there at once: no blind comes down, and the pen does not write
  for (const page of [popup, options[0]!]) {
    const dark = await word(page, 'dark').isChecked();
    await word(page, dark ? 'light' : 'dark').click();
    await expect(word(page, dark ? 'light' : 'dark')).toBeChecked();
    const others = () =>
      document.getAnimations().filter((animation) => !(animation instanceof CSSTransition)).length;
    expect(await page.evaluate(others)).toBe(0);
  }
});
