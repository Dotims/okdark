import { describe, expect, it } from 'vitest';
import { iconRules, type IconRule } from '../../../src/background/icon.ts';
import { DEFAULT_SETTINGS, type Mode, type Settings } from '../../../src/core/settings/schema.ts';
import { isOn } from '../../../src/core/settings/site-match.ts';

const settings = (modes: Record<string, Mode>, over: Partial<Settings> = {}): Settings => ({
  ...DEFAULT_SETTINGS,
  sites: Object.fromEntries(Object.entries(modes).map(([host, mode]) => [host, { mode }])),
  ...over,
});

/** The icon Chrome shows: of the rules that match, the one with the highest priority. */
function shown(rules: IconRule[], host: string): boolean | 'a tie' {
  const [first, second] = rules
    .filter(({ hosts }) => !hosts.length || hosts.some((name) => `.${host}`.endsWith(`.${name}`)))
    .sort((a, b) => b.priority - a.priority);
  return first && first.priority === second?.priority ? 'a tie' : (first?.on ?? true);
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
    const hosts = ['com', 'a.com', 'b.com', 'x.a.com', 'y.a.com', 'z.x.a.com', '1.2.3.4', '[::1]'];
    const visited = [...hosts, 'other.org', 'nota.com', 'q.b.com'];
    const modes: Mode[] = ['smart', 'invert', 'off', 'off'];
    const wrong: string[] = [];
    for (let i = 0; i < 3_000; i++) {
      const listed = hosts.filter(() => next(2) === 0);
      const given = settings(Object.fromEntries(listed.map((host) => [host, modes[next(4)]!])), {
        listMode: next(2) ? 'on-list' : 'off-list',
        enabled: next(10) > 0,
      });
      const rules = iconRules(given);
      for (const host of visited) {
        const icon = shown(rules, host);
        if (icon !== isOn(given, host)) wrong.push(`${host}: ${icon} in ${JSON.stringify(given)}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});
