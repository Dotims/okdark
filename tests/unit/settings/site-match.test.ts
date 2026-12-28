import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type Settings } from '../../../src/core/settings/schema.ts';
import { isOn, modeFor, ruleFor, withRule } from '../../../src/core/settings/site-match.ts';

const settings = (over: Partial<Settings>): Settings => ({ ...DEFAULT_SETTINGS, ...over });

describe('ruleFor', () => {
  const sites = {
    'example.com': { mode: 'off' },
    'b.example.com': { mode: 'invert' },
    localhost: { mode: 'off' },
  } as const;

  it.each([
    ['example.com', 'example.com'],
    ['a.example.com', 'example.com'],
    ['b.example.com', 'b.example.com'],
    ['a.b.example.com', 'b.example.com'],
    ['localhost', 'localhost'],
    ['app.localhost', 'localhost'],
    // The same host for Chrome, whose match patterns ignore a dot at the end.
    ['example.com.', 'example.com'],
  ])('%s has the rule of %s', (host, owner) => {
    expect(ruleFor(sites, host)?.host).toBe(owner);
  });

  it.each([['notexample.com'], ['com'], ['example.org'], [''], ['.'], ['constructor']])(
    '"%s" has none',
    (host) => {
      expect(ruleFor(sites, host)).toBeNull();
    },
  );
});

describe('modeFor', () => {
  it('takes the rule when there is one', () => {
    expect(modeFor(settings({ sites: { 'a.com': { mode: 'invert' } } }), 'x.a.com')).toBe('invert');
  });

  it('without a rule follows the list mode', () => {
    expect(modeFor(settings({ listMode: 'off-list' }), 'a.com')).toBe('smart');
    expect(modeFor(settings({ listMode: 'on-list' }), 'a.com')).toBe('off');
  });
});

describe('isOn', () => {
  it('is false for a site that is off and for every site when okdark is', () => {
    const sites = { 'a.com': { mode: 'off' }, 'b.com': { mode: 'invert' } } as const;
    expect(isOn(settings({ sites }), 'a.com')).toBe(false);
    expect(isOn(settings({ sites }), 'b.com')).toBe(true);
    expect(isOn(settings({ sites, enabled: false }), 'b.com')).toBe(false);
    expect(isOn(settings({ onlyWhenSystemDark: true }), 'b.com')).toBe(true);
  });
});

describe('withRule', () => {
  const off = settings({ sites: { 'example.com': { mode: 'off' } } });

  it('sets, replaces and removes the rule of one host', () => {
    expect(withRule(off, 'a.com', { mode: 'invert' }).sites).toEqual({
      'example.com': { mode: 'off' },
      'a.com': { mode: 'invert' },
    });
    expect(withRule(off, 'example.com', { mode: 'invert' }).sites).toEqual({
      'example.com': { mode: 'invert' },
    });
    expect(withRule(off, 'example.com', null).sites).toEqual({});
  });

  it('leaves its input alone', () => {
    const before = structuredClone(off);
    withRule(off, 'example.com', null);
    expect(off).toEqual(before);
  });

  it('drops a rule that says nothing where every site is on', () => {
    expect(withRule(off, 'example.com', { mode: 'smart' }).sites).toEqual({});
    expect(withRule(off, 'example.com', { mode: 'smart', params: {} }).sites).toEqual({});
    expect(withRule(off, 'a.com', { mode: 'smart', leaveNative: false }).sites).toEqual(off.sites);
  });

  it.each([
    { mode: 'off' },
    { mode: 'smart', leaveNative: true },
    { mode: 'smart', forceSmart: true },
    { mode: 'smart', params: { A: 0 } },
  ] as const)('keeps %j', (rule) => {
    expect(withRule(off, 'a.com', rule).sites['a.com']).toEqual(rule);
  });

  it('keeps "smart" where it overrules a parent domain', () => {
    expect(withRule(off, 'a.example.com', { mode: 'smart' }).sites['a.example.com']).toEqual({
      mode: 'smart',
    });
  });

  it('keeps "smart" where it is what puts the host on the list', () => {
    const onList = settings({ listMode: 'on-list' });
    expect(withRule(onList, 'a.com', { mode: 'smart' }).sites).toEqual({
      'a.com': { mode: 'smart' },
    });
  });
});
