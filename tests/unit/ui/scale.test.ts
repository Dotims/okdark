import { describe, expect, it } from 'vitest';
import { DEFAULTS, PRESETS } from '../../../src/core/color/roles.ts';
import type { PresetName } from '../../../src/core/color/roles.ts';
import { LAST, MARKS, NAMES, markOf, nameOf, nextName } from '../../../src/ui/dimmer/scale.ts';
import { groundHex } from '../../../src/ui/look.ts';

const presets = Object.keys(PRESETS) as PresetName[];

describe('the scale of the dial', () => {
  it('has one mark for every grey, from the lightest ground to black', () => {
    const greys = MARKS.map(({ hex }) => parseInt(hex.slice(1, 3), 16));
    expect(greys).toEqual([...new Set(greys)].sort((a, b) => b - a));
    expect([MARKS[0]!.hex, MARKS[LAST]!.hex]).toEqual(['#222222', '#000000']);
  });

  it('gives the grey it shows', () => {
    for (const [i, { hex, A }] of MARKS.entries()) {
      expect(groundHex({ ...DEFAULTS, A })).toBe(hex);
      expect(markOf(A)).toBe(i);
    }
  });

  it('has the exact ground of every preset at its name', () => {
    expect(NAMES.map(({ value, mark }) => [value, MARKS[mark]!.A])).toEqual(
      NAMES.map(({ value }) => [value, PRESETS[value].A]),
    );
  });

  it('names a look that is a preset, whatever it was made from', () => {
    for (const name of presets) expect(nameOf(PRESETS[name])).toBe(name);
    expect(nameOf({ ...PRESETS.contrast, M: PRESETS.default.M })).toBe('default');
    expect(nameOf({ ...DEFAULTS, A: 0.2 })).toBeNull();
    // what a preset does not set by itself does not take its name away
    expect(nameOf({ ...DEFAULTS, DC: 0.9 })).toBe('default');
  });

  it('puts a ground that is lighter than the scale at its end', () => {
    expect(markOf(0.6)).toBe(0);
  });

  it('goes from name to name with the big steps', () => {
    const stops = (from: number, way: 1 | -1) => {
      const marks = [from];
      for (let next = nextName(from, way); next !== marks.at(-1); next = nextName(next, way)) {
        marks.push(next);
      }
      return marks.slice(1).map((mark) => MARKS[mark]!.hex);
    };
    expect(stops(0, 1)).toEqual(['#1b1b1b', '#121212', '#000000']);
    expect(stops(LAST, -1)).toEqual(['#121212', '#1b1b1b']);
  });
});
