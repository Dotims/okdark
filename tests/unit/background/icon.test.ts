import { describe, expect, it } from 'vitest';
import { iconRules } from '../../../src/background/icon.ts';
import { DEFAULT_SETTINGS, type Mode, type Settings } from '../../../src/core/settings/schema.ts';
import { isOn } from '../../../src/core/settings/site-match.ts';

const settings = (modes: Record<string, Mode>, over: Partial<Settings> = {}): Settings => ({
  ...DEFAULT_SETTINGS,
  sites: Object.fromEntries(Object.entries(modes).map(([host, mode]) => [host, { mode }])),
  ...over,
});

/** The icon Chrome shows: of the rules that match, the one with the highest priority. */
function shown(given: Settings, host: string): boolean {
  const matching = iconRules(given).filter(
    ({ hosts }) => !hosts.length || hosts.some((name) => `.${host}`.endsWith(`.${name}`)),
  );
  const top = Math.max(0, ...matching.map(({ priority }) => priority));
  const winners = matching.filter(({ priority }) => priority === top);
  expect(winners.length).toBeLessThan(2);
  return winners[0]?.on ?? true;
}

describe('iconRules', () => {
  it('needs no rule while every site is on', () => {
    expect(iconRules(settings({}))).toEqual([]);
    expect(iconRules(settings({ 'a.com': 'invert', 'x.a.com': 'smart' }))).toEqual([]);
  });

  it('is one rule for every page when okdark is off', () => {
    const everywhere = [{ on: false, priority: 1, hosts: [] }];
    expect(iconRules(settings({ 'a.com': 'off', 'b.com': 'smart' }, { enabled: false }))).toEqual(
      everywhere,
    );
    expect(iconRules(settings({}, { listMode: 'on-list' }))).toEqual(everywhere);
  });

  it('puts all sites of one depth into one rule', () => {
    const rules = iconRules(settings({ 'a.com': 'off', 'b.com': 'off', 'c.org': 'off' }));
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({ on: false, hosts: ['a.com', 'b.com', 'c.org'] });
  });

  it('shows what the site list says, on every host', () => {
    let seed = 5;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const hosts = [
      'com',
      'a.com',
      'b.com',
      'x.a.com',
      'y.a.com',
      'z.x.a.com',
      '127.0.0.1',
      '[::1]',
    ];
    const modes: Mode[] = ['smart', 'invert', 'off', 'off'];
    for (let i = 0; i < 3_000; i++) {
      const listed = hosts.filter(() => next(2) === 0);
      const given = settings(Object.fromEntries(listed.map((host) => [host, modes[next(4)]!])), {
        listMode: next(2) ? 'on-list' : 'off-list',
        enabled: next(10) > 0,
      });
      for (const host of [...hosts, 'other.org', 'nota.com', 'q.b.com']) {
        expect(shown(given, host), `${host} in ${JSON.stringify(given)}`).toBe(isOn(given, host));
      }
    }
  });
});
