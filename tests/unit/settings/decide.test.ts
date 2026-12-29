import { describe, expect, it } from 'vitest';
import { DEFAULTS, PRESETS } from '../../../src/core/color/roles.ts';
import { decide, paramsFor } from '../../../src/core/settings/decide.ts';
import {
  DEFAULT_SETTINGS,
  type Settings,
  type SiteRule,
  type Verdicts,
} from '../../../src/core/settings/schema.ts';

const settings = (over: Partial<Settings> = {}): Settings => ({ ...DEFAULT_SETTINGS, ...over });
const withSite = (rule: SiteRule, over: Partial<Settings> = {}) =>
  settings({ sites: { 'example.com': rule }, ...over });
const dark: Verdicts = { 'example.com': { v: 'dark', at: 1 } };

describe('mode', () => {
  it.each<[string, Settings, boolean, string]>([
    ['a site without a rule', settings(), false, 'smart'],
    ['a site without a rule in on-list mode', settings({ listMode: 'on-list' }), false, 'off'],
    ['a site that is off', withSite({ mode: 'off' }), false, 'off'],
    ['a site in invert mode', withSite({ mode: 'invert' }), false, 'invert'],
    [
      'a site on the list in on-list mode',
      withSite({ mode: 'smart' }, { listMode: 'on-list' }),
      false,
      'smart',
    ],
    ['the global switch', withSite({ mode: 'invert' }, { enabled: false }), true, 'off'],
    ['a light system', withSite({ mode: 'invert' }, { onlyWhenSystemDark: true }), false, 'off'],
    ['a dark system', withSite({ mode: 'invert' }, { onlyWhenSystemDark: true }), true, 'invert'],
  ])('%s', (_name, given, systemDark, mode) => {
    expect(decide(given, {}, 'example.com', systemDark).mode).toBe(mode);
  });

  it('uses the rule of the parent domain', () => {
    expect(decide(withSite({ mode: 'off' }), {}, 'a.example.com', false).mode).toBe('off');
  });
});

describe('native', () => {
  const native = (given: Settings, verdicts: Verdicts, host = 'example.com') =>
    decide(given, verdicts, host, false).native;

  it('follows the stored verdict of that very host', () => {
    expect(native(settings(), dark)).toBe(true);
    expect(native(settings(), dark, 'a.example.com')).toBe(false);
    expect(native(settings(), { 'example.com': { v: 'light', at: 1 } })).toBe(false);
    expect(native(settings(), {})).toBe(false);
  });

  it('does not take a name of Object.prototype for a verdict', () => {
    expect(native(settings(), {}, 'constructor')).toBe(false);
    expect(native(settings(), {}, '__proto__')).toBe(false);
  });

  it('ignores verdicts when detection is off, but not the word of the user', () => {
    const off = { detectNativeDark: false };
    expect(native(settings(off), dark)).toBe(false);
    expect(native(withSite({ mode: 'smart', leaveNative: true }, off), {})).toBe(true);
  });

  it('gives forceSmart the last word', () => {
    expect(native(withSite({ mode: 'smart', forceSmart: true }), dark)).toBe(false);
    expect(native(withSite({ mode: 'smart', forceSmart: true, leaveNative: true }), dark)).toBe(
      false,
    );
  });

  it('is a state of smart mode only', () => {
    expect(native(withSite({ mode: 'invert', leaveNative: true }), dark)).toBe(false);
    expect(native(withSite({ mode: 'off' }), dark)).toBe(false);
    expect(native(settings({ enabled: false }), dark)).toBe(false);
  });
});

describe('parameters', () => {
  it('stack: preset, then the user, then the site', () => {
    const given = withSite(
      { mode: 'smart', params: { A: 0.1 } },
      { preset: 'contrast', params: { A: 0.2, S: 0.4 } },
    );
    expect(decide(given, {}, 'example.com', false).params).toEqual({
      ...PRESETS.contrast,
      A: 0.1,
      S: 0.4,
    });
    expect(decide(given, {}, 'other.com', false).params.A).toBe(0.2);
  });

  // the engine reads what is stored as it is, and writes these numbers into style sheets
  it('are numbers in their range, whatever is stored', () => {
    const bad = { A: '0); } body { color: red', S: 7, T: Number.NaN, own: 1 };
    const params = bad as unknown as SiteRule['params'];
    const expected = { ...DEFAULTS, S: 0.5 };
    expect(paramsFor(settings({ params: params! }))).toEqual(expected);
    expect(paramsFor(settings(), { mode: 'smart', params })).toEqual(expected);
    expect(paramsFor(settings({ params: null as unknown as Settings['params'] }))).toEqual(
      DEFAULTS,
    );
  });

  it('are complete even when the stored preset is unknown', () => {
    for (const preset of ['gone', 'toString']) {
      expect(paramsFor(settings({ preset: preset as Settings['preset'] }))).toEqual(DEFAULTS);
    }
  });
});
