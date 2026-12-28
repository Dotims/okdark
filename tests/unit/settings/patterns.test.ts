import { describe, expect, it } from 'vitest';
import { patternsFor } from '../../../src/core/settings/patterns.ts';
import { DEFAULT_SETTINGS, type Mode, type Settings } from '../../../src/core/settings/schema.ts';
import { modeFor } from '../../../src/core/settings/site-match.ts';

const settings = (modes: Record<string, Mode>, over: Partial<Settings> = {}): Settings => ({
  ...DEFAULT_SETTINGS,
  sites: Object.fromEntries(Object.entries(modes).map(([host, mode]) => [host, { mode }])),
  ...over,
});
const onList = { listMode: 'on-list' } as const;

describe('patternsFor', () => {
  it('matches every site when nothing is listed', () => {
    expect(patternsFor(settings({}))).toEqual({ matches: ['<all_urls>'], excludeMatches: [] });
  });

  it('matches nothing when the global switch is off', () => {
    const none = { matches: [], excludeMatches: [] };
    expect(patternsFor(settings({ 'a.com': 'off' }, { enabled: false }))).toEqual(none);
    expect(patternsFor(settings({ 'a.com': 'smart' }, { enabled: false, ...onList }))).toEqual(
      none,
    );
  });

  it('off-list: excludes the sites that are off, with their subdomains', () => {
    expect(patternsFor(settings({ 'a.com': 'off', 'b.com': 'invert', 'c.com': 'smart' }))).toEqual({
      matches: ['<all_urls>'],
      excludeMatches: ['*://*.a.com/*'],
    });
  });

  it('on-list: matches the sites that are on and excludes the ones that are off', () => {
    const given = settings({ 'a.com': 'smart', 'x.a.com': 'off', 'b.com': 'invert' }, onList);
    expect(patternsFor(given)).toEqual({
      matches: ['*://*.a.com/*', '*://*.b.com/*'],
      excludeMatches: ['*://*.x.a.com/*'],
    });
    expect(patternsFor(settings({ 'a.com': 'off' }, onList)).matches).toEqual([]);
    expect(patternsFor(settings({}, onList)).matches).toEqual([]);
  });

  it('excludes a host alone when a subdomain of it is on', () => {
    const modes: Record<string, Mode> = {
      'a.com': 'off',
      'x.a.com': 'off',
      'y.x.a.com': 'smart',
      'z.a.com': 'off',
      'nota.com': 'off',
    };
    const expected = ['*://a.com/*', '*://x.a.com/*', '*://*.z.a.com/*', '*://*.nota.com/*'];
    expect(patternsFor(settings(modes)).excludeMatches).toEqual(expected);
    expect(patternsFor(settings(modes, onList))).toEqual({
      matches: ['*://*.y.x.a.com/*'],
      excludeMatches: expected,
    });
  });

  it('never puts "*." before an IPv6 address: Chrome refuses that pattern', () => {
    expect(patternsFor(settings({ '[::1]': 'off', '127.0.0.1': 'off' })).excludeMatches).toEqual([
      '*://[::1]/*',
      '*://*.127.0.0.1/*',
    ]);
    expect(patternsFor(settings({ '[::1]': 'smart' }, onList)).matches).toEqual(['*://[::1]/*']);
  });
});

describe('registration against the rules', () => {
  // How Chrome reads the two forms (tests/e2e/worker.spec.ts proves the same on real pages).
  const hits = (pattern: string, host: string) => {
    if (pattern === '<all_urls>') return true;
    const name = pattern.slice('*://'.length, -'/*'.length);
    return name.startsWith('*.') ? `.${host}`.endsWith(name.slice(1)) : name === host;
  };

  it('is never finer than the rules, and coarser only under a host that is excluded alone', () => {
    let seed = 11;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const hosts = ['com', 'a.com', 'b.com', 'x.a.com', 'y.a.com', 'z.x.a.com', 'q.z.x.a.com'];
    const modes: Mode[] = ['smart', 'invert', 'off', 'off'];
    let coarser = 0;
    for (let i = 0; i < 5_000; i++) {
      const listed = hosts.filter(() => next(3) === 0);
      const given = settings(
        Object.fromEntries(listed.map((host) => [host, modes[next(4)]!])),
        next(2) ? onList : {},
      );
      const { matches, excludeMatches } = patternsFor(given);
      const isOff = (host: string) => given.sites[host]?.mode === 'off';
      for (const host of [...hosts, 'other.org', 'nota.com']) {
        const runs =
          matches.some((p) => hits(p, host)) && !excludeMatches.some((p) => hits(p, host));
        const wanted = modeFor(given, host) !== 'off';
        if (wanted) expect(runs, `${host} in ${JSON.stringify(given.sites)}`).toBe(true);
        if (!runs || wanted) continue;
        coarser++;
        const alone = listed.some(
          (up) =>
            isOff(up) &&
            host.endsWith(`.${up}`) &&
            listed.some((on) => !isOff(on) && on.endsWith(`.${up}`)),
        );
        expect(alone, `${host} in ${JSON.stringify(given.sites)}`).toBe(true);
      }
    }
    expect(coarser).toBeGreaterThan(100);
  });
});
