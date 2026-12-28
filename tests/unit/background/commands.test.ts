import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  type Settings,
  type SiteRule,
} from '../../../src/core/settings/schema.ts';
import { fakeChrome } from './fake-chrome.ts';

let chrome: ReturnType<typeof fakeChrome>;
let run: (command: string, tab?: { url?: string }) => Promise<void>;

beforeEach(async () => {
  chrome = fakeChrome();
  vi.resetModules();
  vi.doMock('wxt/browser', () => ({ browser: chrome }));
  const { runCommand } = await import('../../../src/background/commands.ts');
  run = runCommand as typeof run;
});

const save = (over: Partial<Settings>) =>
  chrome.storage.local.set({ settings: { ...DEFAULT_SETTINGS, ...over } });
const stored = () => chrome.storage.local.data.settings as Settings | undefined;
const site = (host: string) => ({ url: `https://${host}/path?q#h` });

describe('toggle-global', () => {
  it('flips the switch and nothing else', async () => {
    await save({ sites: { 'a.com': { mode: 'off' } }, preset: 'oled' });
    const before = stored();
    await run('toggle-global');
    expect(stored()).toEqual({ ...before, enabled: false });
    await run('toggle-global');
    expect(stored()).toEqual(before);
  });

  it('works before anything was stored, and two at once are two', async () => {
    await Promise.all([run('toggle-global'), run('toggle-global'), run('toggle-global')]);
    expect(stored()?.enabled).toBe(false);
  });
});

describe('toggle-site', () => {
  it.each<[string, SiteRule | undefined, SiteRule]>([
    ['a site without a rule', undefined, { mode: 'off' }],
    ['a site in invert mode', { mode: 'invert' }, { mode: 'off' }],
    [
      'a site with settings of its own',
      { mode: 'smart', forceSmart: true, params: { A: 0.1 } },
      { mode: 'off', forceSmart: true, params: { A: 0.1 } },
    ],
  ])('%s goes off and comes back as it was', async (_name, rule, off) => {
    await save({ sites: rule ? { 'a.com': rule } : {} });
    const before = stored();
    await run('toggle-site', site('a.com'));
    expect(stored()?.sites).toEqual({ 'a.com': off });
    await run('toggle-site', site('a.com'));
    expect(stored()).toEqual(before);
  });

  it('switches a site on that was off before the browser started', async () => {
    await save({ sites: { 'a.com': { mode: 'off' } } });
    await run('toggle-site', site('a.com'));
    expect(stored()?.sites).toEqual({});
  });

  it('puts a site on the list in on-list mode', async () => {
    await save({ listMode: 'on-list' });
    await run('toggle-site', site('a.com'));
    expect(stored()?.sites).toEqual({ 'a.com': { mode: 'smart' } });
    await run('toggle-site', site('a.com'));
    expect(stored()?.sites).toEqual({ 'a.com': { mode: 'off' } });
  });

  it('gives a subdomain a rule of its own', async () => {
    await save({ sites: { 'a.com': { mode: 'off' } } });
    await run('toggle-site', site('x.a.com'));
    expect(stored()?.sites).toEqual({ 'a.com': { mode: 'off' }, 'x.a.com': { mode: 'smart' } });
  });

  it('two at once are two', async () => {
    await save({ sites: { 'a.com': { mode: 'invert' } } });
    await Promise.all([run('toggle-site', site('a.com')), run('toggle-site', site('a.com'))]);
    expect(stored()?.sites).toEqual({ 'a.com': { mode: 'invert' } });
  });

  it('without a tab takes the active one of the last focused window', async () => {
    chrome.tabs.query.mockResolvedValue([site('a.com')]);
    await run('toggle-site');
    expect(chrome.tabs.query).toHaveBeenCalledWith({ active: true, lastFocusedWindow: true });
    expect(stored()?.sites).toEqual({ 'a.com': { mode: 'off' } });
  });

  it.each([
    [{ url: 'chrome://settings/' }],
    [{ url: 'file:///home/page.html' }],
    [{ url: 'chrome-extension://abc/popup.html' }],
    [{ url: 'http://__proto__/' }],
    [{ url: '' }],
    [{}],
  ])('does nothing on %j', async (tab) => {
    await run('toggle-site', tab);
    expect(stored()).toBeUndefined();
  });

  it('does nothing without any tab, and for an unknown command', async () => {
    await run('toggle-site');
    await run('toggle-everything', site('a.com'));
    expect(stored()).toBeUndefined();
  });
});
