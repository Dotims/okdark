import { describe, expect, it } from 'vitest';
import { DEFAULTS, PRESETS } from '../../../src/core/color/roles.ts';
import { PARAM_RANGES } from '../../../src/core/settings/migrate.ts';
import { DEFAULT_SETTINGS } from '../../../src/core/settings/schema.ts';
import {
  DARKNESS_MAX,
  DIALS,
  PRESET_ORDER,
  darknessOf,
  groundHex,
  groundOf,
  withParam,
  withPreset,
} from '../../../src/ui/look.ts';

const names = Object.keys(DEFAULTS).sort();

describe('presets', () => {
  it('lists every preset once, from the lightest ground to the darkest', () => {
    const listed = PRESET_ORDER.map(({ value }) => value);
    expect([...listed].sort()).toEqual(Object.keys(PRESETS).sort());
    const grounds = listed.map((name) => PRESETS[name].A);
    expect(grounds).toEqual([...grounds].sort((a, b) => b - a));
  });

  it('shows the ground a white page gets', () => {
    expect(PRESET_ORDER.map(({ value }) => groundHex(PRESETS[value]))).toEqual([
      '#1b1b1b',
      '#121212',
      '#121212',
      '#000000',
    ]);
  });

  it('takes back only the parameters a preset stands for', () => {
    const settings = { ...DEFAULT_SETTINGS, params: { A: 0.1, M: 0.2, T: 0.9 } };
    expect(withPreset(settings, 'oled')).toEqual({
      ...DEFAULT_SETTINGS,
      preset: 'oled',
      params: { T: 0.9 },
    });
  });
});

describe('parameters', () => {
  it('counts darkness the other way round, in both directions', () => {
    for (let darkness = 0; darkness <= DARKNESS_MAX; darkness++) {
      expect(darknessOf(groundOf(darkness))).toBe(darkness);
    }
    expect(groundOf(0)).toBe(0.25);
    expect(groundOf(DARKNESS_MAX)).toBe(0);
  });

  it('stores a value, and drops it when it is the one of the preset', () => {
    const dark = withParam(DEFAULT_SETTINGS, 'A', 0.1);
    expect(dark.params).toEqual({ A: 0.1 });
    expect(withParam(dark, 'T', 0.9).params).toEqual({ A: 0.1, T: 0.9 });
    expect(withParam(dark, 'A', PRESETS.default.A).params).toEqual({});
  });

  it('has a dial for every parameter but the darkness, in the range that is stored', () => {
    const dials = DIALS.flatMap((group) => group.dials.map(({ name }) => name));
    expect([...dials, 'A'].sort()).toEqual(names);
    for (const { name, min, max } of DIALS.flatMap((group) => group.dials)) {
      const [least, most] = PARAM_RANGES[name];
      expect(min, name).toBeGreaterThanOrEqual(least);
      expect(max, name).toBeLessThanOrEqual(most);
    }
  });

  it('gives every dial steps that meet the value of every preset', () => {
    for (const { name, min, max, step } of DIALS.flatMap((group) => group.dials)) {
      for (const preset of Object.values(PRESETS)) {
        const steps = (preset[name] - min) / step;
        expect(preset[name], name).toBeGreaterThanOrEqual(min);
        expect(preset[name], name).toBeLessThanOrEqual(max);
        expect(steps, name).toBeCloseTo(Math.round(steps), 6);
      }
    }
  });
});
