import { describe, expect, it } from 'vitest';
import { PRESETS, type Params } from '../../../src/core/color/roles.ts';
import { migrate, PARAM_RANGES, toRule } from '../../../src/core/settings/migrate.ts';
import { DEFAULT_SETTINGS, type Settings } from '../../../src/core/settings/schema.ts';

const FULL: Settings = {
  v: 1,
  enabled: false,
  listMode: 'on-list',
  sites: {
    'example.com': { mode: 'invert', leaveNative: true, forceSmart: true, params: { A: 0.1 } },
    'a.example.com': { mode: 'smart' },
    '[::1]': { mode: 'off' },
  },
  preset: 'oled',
  params: { M: 0.4, S: 0.2 },
  detectNativeDark: false,
  processImages: false,
  onlyWhenSystemDark: true,
};

describe('migrate', () => {
  it('keeps valid settings as they are, and a second run changes nothing', () => {
    expect(migrate(FULL)).toEqual(FULL);
    expect(migrate(migrate(FULL))).toEqual(FULL);
    expect(migrate(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
  });

  it.each([undefined, null, 0, 'x', true, [], [FULL], {}, () => 1])(
    'gives the defaults for %j',
    (raw) => {
      expect(migrate(raw)).toEqual(DEFAULT_SETTINGS);
    },
  );

  it('does not hand out the defaults object itself', () => {
    const settings = migrate(undefined);
    settings.sites['a.com'] = { mode: 'off' };
    settings.params.A = 0;
    expect(DEFAULT_SETTINGS.sites).toEqual({});
    expect(DEFAULT_SETTINGS.params).toEqual({});
  });

  it.each([0, 2, 99, '1', null, undefined])('repairs field by field in version %j', (v) => {
    expect(migrate({ ...FULL, v })).toEqual(FULL);
  });

  it('drops what it does not know', () => {
    expect(migrate({ ...FULL, extra: 1 })).toEqual(FULL);
  });

  it.each(['enabled', 'detectNativeDark', 'processImages', 'onlyWhenSystemDark'] as const)(
    'gives %s its default when it is no boolean',
    (name) => {
      for (const wrong of ['false', 0, 1, null, {}]) {
        expect(migrate({ [name]: wrong })[name]).toBe(DEFAULT_SETTINGS[name]);
      }
      expect(migrate({ [name]: !DEFAULT_SETTINGS[name] })[name]).toBe(!DEFAULT_SETTINGS[name]);
    },
  );

  it.each(['oled!', 'toString', '__proto__', 1, null, ['oled']])(
    'refuses the preset %j',
    (preset) => {
      expect(migrate({ preset }).preset).toBe('default');
    },
  );

  it('knows every preset', () => {
    for (const preset of Object.keys(PRESETS)) expect(migrate({ preset }).preset).toBe(preset);
  });

  it.each(['ON-LIST', '', 1, null])('refuses the list mode %j', (listMode) => {
    expect(migrate({ listMode }).listMode).toBe('off-list');
  });
});

describe('parameters', () => {
  it('are clamped into their range', () => {
    for (const [name, [min, max]] of Object.entries(PARAM_RANGES)) {
      const key = name as keyof Params;
      expect(migrate({ params: { [name]: min - 1 } }).params[key]).toBe(min);
      expect(migrate({ params: { [name]: max + 1 } }).params[key]).toBe(max);
      expect(migrate({ params: { [name]: (min + max) / 2 } }).params[key]).toBe((min + max) / 2);
    }
  });

  it('that are no finite number or not known are dropped', () => {
    const params = {
      A: '0.1',
      K: NaN,
      M: Infinity,
      S: null,
      B0: [0.5],
      X: 1,
    };
    expect(migrate({ params }).params).toEqual({});
    for (const wrong of [[0.1], 'A', 3, null])
      expect(migrate({ params: wrong }).params).toEqual({});
  });

  it('of every preset are inside their range', () => {
    for (const preset of Object.values(PRESETS))
      expect(migrate({ params: preset }).params).toEqual(preset);
  });
});

describe('sites', () => {
  const sites = (raw: unknown) => migrate({ sites: raw }).sites;

  it('get a clean hostname', () => {
    expect(sites({ ' Example.COM. ': { mode: 'off' } })).toEqual({
      'example.com': { mode: 'off' },
    });
  });

  it('with a name that cannot be a host are dropped', () => {
    const junk = JSON.parse('{ "__proto__": { "mode": "off" }, "a b": { "mode": "off" }, "": {} }');
    expect(sites(junk)).toEqual({});
  });

  it('keep the rule that was stored under the clean name', () => {
    const clean = { 'a.com': { mode: 'invert' } };
    expect(sites({ 'A.com': { mode: 'off' }, ...clean })).toEqual(clean);
    expect(sites({ ...clean, 'A.com': { mode: 'off' } })).toEqual(clean);
  });

  it.each([null, 'off', 1, true, [], [{ mode: 'off' }]])('drop the rule %j', (rule) => {
    expect(sites({ 'a.com': rule })).toEqual({});
  });

  it.each([null, 'a.com', ['a.com'], 5])('are empty when they are %j', (raw) => {
    expect(sites(raw)).toEqual({});
  });

  it('keep a rule that says nothing: it is on the list for the other list mode', () => {
    expect(sites({ 'a.com': { mode: 'smart' } })).toEqual({ 'a.com': { mode: 'smart' } });
  });
});

describe('toRule', () => {
  it('repairs a rule', () => {
    expect(toRule({ mode: 'dark', leaveNative: 1, forceSmart: 'yes', params: {}, x: 1 })).toEqual({
      mode: 'smart',
    });
    expect(toRule({})).toEqual({ mode: 'smart' });
    expect(toRule({ mode: 'off', params: { A: 9, Z: 1 } })).toEqual({
      mode: 'off',
      params: { A: PARAM_RANGES.A[1] },
    });
  });

  it('leaves flags out that are not set', () => {
    expect(toRule({ mode: 'off', leaveNative: false, forceSmart: false })).toEqual({ mode: 'off' });
  });
});
