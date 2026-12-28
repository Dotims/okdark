import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../../src/core/settings/schema.ts';
import type { Settings } from '../../../src/core/settings/schema.ts';
import { withRule } from '../../../src/core/settings/site-match.ts';
import { withParam } from '../../../src/ui/look.ts';
import { createStore } from '../../../src/ui/store.ts';

const WRITE = 7;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The storage as the browser gives it: slow, and every write comes back as an event. */
function fakePort() {
  let stored: Settings = DEFAULT_SETTINGS;
  const listeners = new Set<(settings: Settings) => void>();
  const writes: { at: number; settings: Settings }[] = [];
  const put = (settings: Settings) => {
    stored = settings;
    for (const listener of listeners) listener(settings);
  };
  return {
    writes,
    put,
    stored: () => stored,
    setSite: vi.fn(async (host: string, rule: Settings['sites'][string] | null) => {
      await sleep(WRITE);
      put(withRule(stored, host, rule));
    }),
    // The read before every second write is slow: that must not bring two writes closer together.
    async readSettings() {
      await sleep(writes.length % 2 ? 1 : 30);
      return stored;
    },
    writeSettings: vi.fn(async (settings: Settings) => {
      writes.push({ at: performance.now(), settings });
      await sleep(WRITE);
      put(settings);
    }),
    watchSettings(listener: (settings: Settings) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('store', () => {
  it('shows a change at once and stores it', async () => {
    const port = fakePort();
    const store = createStore(port, DEFAULT_SETTINGS);
    store.update((s) => ({ ...s, enabled: false }));
    expect(store.get().enabled).toBe(false);
    expect(port.stored().enabled).toBe(true);
    await vi.runAllTimersAsync();
    expect(port.stored().enabled).toBe(false);
  });

  it('writes at most once per 100 ms during a drag, ends on the last value, never goes back', async () => {
    const port = fakePort();
    const store = createStore(port, DEFAULT_SETTINGS);
    const shown: number[] = [];
    store.subscribe(() => shown.push(store.get().params.A!));
    for (let i = 1; i <= 60; i++) {
      store.update((s) => withParam(s, 'A', i / 1000), 'param:A');
      await vi.advanceTimersByTimeAsync(16);
    }
    await vi.runAllTimersAsync();
    expect(port.stored().params).toEqual({ A: 0.06 });
    expect(shown).toEqual([...shown].sort((a, b) => a - b));
    const gaps = port.writes.slice(1).map(({ at }, i) => at - port.writes[i]!.at);
    expect(gaps.length).toBeGreaterThan(5);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(100);
  });

  it('keeps what another page writes in the meantime', async () => {
    const port = fakePort();
    const store = createStore(port, DEFAULT_SETTINGS);
    store.update((s) => withParam(s, 'A', 0.1), 'param:A');
    await vi.advanceTimersByTimeAsync(WRITE + 1);
    store.update((s) => withParam(s, 'A', 0.05), 'param:A');
    port.put({ ...port.stored(), sites: { 'a.com': { mode: 'off' } } });
    expect(store.get()).toMatchObject({ params: { A: 0.05 }, sites: { 'a.com': { mode: 'off' } } });
    await vi.runAllTimersAsync();
    expect(port.stored()).toMatchObject({
      params: { A: 0.05 },
      sites: { 'a.com': { mode: 'off' } },
    });
  });

  it('sends a site to the worker, in order with the other changes', async () => {
    const port = fakePort();
    const store = createStore(port, DEFAULT_SETTINGS);
    store.setSite('a.com', { mode: 'off' });
    store.setSite('a.com', { mode: 'invert' });
    store.update((s) => ({ ...s, listMode: 'on-list' }));
    expect(store.get().sites).toEqual({ 'a.com': { mode: 'invert' } });
    await vi.runAllTimersAsync();
    expect(port.setSite.mock.calls.map(([, rule]) => rule?.mode)).toEqual(['off', 'invert']);
    expect(port.stored()).toMatchObject({
      listMode: 'on-list',
      sites: { 'a.com': { mode: 'invert' } },
    });
  });

  it('keeps showing a change while it is being written', async () => {
    const store = createStore(fakePort(), DEFAULT_SETTINGS);
    store.setSite('a.com', { mode: 'off' });
    await vi.advanceTimersByTimeAsync(1);
    store.update((s) => ({ ...s, enabled: false }));
    expect(store.get()).toMatchObject({ enabled: false, sites: { 'a.com': { mode: 'off' } } });
  });

  it('goes back to the stored value when a write fails, and carries on', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const port = fakePort();
    const store = createStore(port, DEFAULT_SETTINGS);
    port.writeSettings.mockRejectedValueOnce(new Error('disk full'));
    store.update((s) => ({ ...s, enabled: false }));
    store.update((s) => ({ ...s, processImages: false }));
    await vi.runAllTimersAsync();
    expect(store.get()).toEqual({ ...DEFAULT_SETTINGS, processImages: false });
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });

  it('tells its listeners about a change from outside until they leave', () => {
    const port = fakePort();
    const store = createStore(port, DEFAULT_SETTINGS);
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    port.put({ ...DEFAULT_SETTINGS, preset: 'oled' });
    expect(store.get().preset).toBe('oled');
    stop();
    port.put(DEFAULT_SETTINGS);
    expect(listener).toHaveBeenCalledOnce();
  });
});
