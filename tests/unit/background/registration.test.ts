import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type Settings } from '../../../src/core/settings/schema.ts';
import { fakeChrome } from './fake-chrome.ts';

let chrome: ReturnType<typeof fakeChrome>;
let sync: () => Promise<void>;
const showIcons = vi.fn(async (_settings: Settings) => {});

beforeEach(async () => {
  chrome = fakeChrome();
  showIcons.mockReset();
  vi.resetModules();
  vi.doMock('wxt/browser', () => ({ browser: chrome }));
  vi.doMock('../../../src/background/icon.ts', () => ({ showIcons }));
  ({ sync } = await import('../../../src/background/sync.ts'));
});

const save = (over: Partial<Settings>) =>
  chrome.storage.local.set({ settings: { ...DEFAULT_SETTINGS, ...over } });
const patterns = () =>
  [...chrome.scripting.scripts.values()].map(({ matches, excludeMatches }) => [
    matches,
    excludeMatches,
  ]);
const twice = (matches: string[], excludeMatches: string[]) =>
  Array(2).fill([matches, excludeMatches]);

describe('sync', () => {
  it('registers both scripts, complete, also without stored settings', async () => {
    await sync();
    const common = {
      matches: ['<all_urls>'],
      excludeMatches: [],
      runAt: 'document_start',
      allFrames: true,
      matchOriginAsFallback: true,
      persistAcrossSessions: true,
    };
    expect([...chrome.scripting.scripts.values()]).toEqual([
      { id: 'hook', js: ['hook.js'], world: 'MAIN', ...common },
      { id: 'engine', js: ['engine.js'], world: 'ISOLATED', ...common },
    ]);
  });

  it('updates what exists, always with the complete script', async () => {
    await sync();
    await save({ sites: { 'a.com': { mode: 'off' } } });
    await sync();
    expect(patterns()).toEqual(twice(['<all_urls>'], ['*://*.a.com/*']));
    expect(chrome.scripting.registerContentScripts).toHaveBeenCalledTimes(1);
    const [scripts] = chrome.scripting.updateContentScripts.mock.calls[0]!;
    for (const script of scripts) expect(script).toHaveProperty('persistAcrossSessions', true);
  });

  it('sees that only the sites of the "on" list have changed', async () => {
    const smart = { mode: 'smart' } as const;
    await save({ listMode: 'on-list', sites: { 'a.com': smart } });
    await sync();
    await save({ listMode: 'on-list', sites: { 'a.com': smart, 'b.com': smart } });
    await sync();
    expect(patterns()).toEqual(twice(['*://*.a.com/*', '*://*.b.com/*'], []));
  });

  it('changes nothing when Chrome has it already, in whatever order', async () => {
    await save({ sites: { 'a.com': { mode: 'off' }, 'b.com': { mode: 'off' } } });
    await sync();
    for (const script of chrome.scripting.scripts.values()) script.excludeMatches?.reverse();
    await sync();
    await save({
      params: { A: 0.1 },
      sites: { 'b.com': { mode: 'off' }, 'a.com': { mode: 'off' } },
    });
    await sync();
    expect(chrome.scripting.registerContentScripts).toHaveBeenCalledTimes(1);
    expect(chrome.scripting.updateContentScripts).not.toHaveBeenCalled();
  });

  it('repairs a half registered state and an option of an older version', async () => {
    await sync();
    const engine = chrome.scripting.scripts.get('engine')!;
    chrome.scripting.scripts.delete('hook');
    engine.persistAcrossSessions = false;
    await sync();
    expect([...chrome.scripting.scripts.keys()].sort()).toEqual(['engine', 'hook']);
    expect(chrome.scripting.scripts.get('engine')).toHaveProperty('persistAcrossSessions', true);
  });

  it('unregisters when there is nowhere to run', async () => {
    await save({ enabled: false });
    await sync();
    expect(chrome.scripting.unregisterContentScripts).not.toHaveBeenCalled();
    await save({ enabled: true });
    await sync();
    expect(chrome.scripting.scripts.size).toBe(2);
    await save({ listMode: 'on-list' });
    await sync();
    expect(chrome.scripting.scripts.size).toBe(0);
  });

  it('runs everywhere, and says so, when Chrome refuses the patterns', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await save({ sites: { 'a.com': { mode: 'off' } } });
    await sync();
    await save({ sites: { 'a.com': { mode: 'off' }, 'bad.com': { mode: 'off' } } });
    await sync();
    expect(patterns()).toEqual(twice(['<all_urls>'], []));
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it('is one run for calls that wait, and never two at a time', async () => {
    let running = 0;
    showIcons.mockImplementation(async () => {
      expect(++running).toBe(1);
      await new Promise((resolve) => setTimeout(resolve, 2));
      running--;
    });
    const first = sync();
    // Started, so a later call has to look at the settings again.
    await vi.waitFor(() => expect(chrome.scripting.scripts.size).toBe(2));
    await save({ sites: { 'a.com': { mode: 'off' } } });
    const rest = [sync(), sync(), sync()];
    expect(new Set([first, ...rest]).size).toBe(2);
    await Promise.all(rest);
    expect(showIcons).toHaveBeenCalledTimes(2);
    expect(patterns()).toEqual(twice(['<all_urls>'], ['*://*.a.com/*']));
  });

  it('is done although the icons fail', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    showIcons.mockRejectedValue(new Error('no icons'));
    await sync();
    expect(chrome.scripting.scripts.size).toBe(2);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it('goes on after a run that failed', async () => {
    chrome.scripting.getRegisteredContentScripts
      .mockRejectedValueOnce(new Error('once'))
      .mockRejectedValueOnce(new Error('and in the fallback'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(sync()).rejects.toThrow('fallback');
    log.mockRestore();
    await sync();
    expect(chrome.scripting.scripts.size).toBe(2);
  });
});
