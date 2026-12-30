import { describe, expect, it } from 'vitest';
import { PRESETS } from '../../../src/core/color/roles.ts';
import { LAST, MARKS, markOf } from '../../../src/ui/scale.ts';
import { BAND_NAMES, caught, markAt, nameAt, placeOf } from '../../../src/ui/words/band.ts';

const all = MARKS.map((_, mark) => mark);

describe('the band of every dark', () => {
  it('has each name in the middle of its third, on the ground of its preset', () => {
    expect(BAND_NAMES.map(({ value, place }) => [value, place])).toEqual([
      ['soft', 1 / 6],
      ['default', 1 / 2],
      ['oled', 5 / 6],
    ]);
    for (const { value, place, mark } of BAND_NAMES) {
      expect(mark).toBe(markOf(PRESETS[value].A));
      expect(placeOf(mark)).toBeCloseTo(place);
      expect(nameAt(place)).toBe(value);
    }
  });

  it('gets darker to the right, from the lightest ground to black', () => {
    const places = all.map(placeOf);
    expect(places).toEqual([...new Set(places)].sort((a, b) => a - b));
    expect([places[0], markAt(0), markAt(1)]).toEqual([0, 0, LAST]);
  });

  it('gives back the mark that stands at a place', () => {
    for (const mark of all) expect(markAt(placeOf(mark))).toBe(mark);
  });

  it('stays inside for a hand that goes past its ends', () => {
    expect([markAt(-2), markAt(3)]).toEqual([0, LAST]);
    expect([nameAt(-2), nameAt(3)]).toEqual(['soft', 'oled']);
  });

  it('takes a mark right beside a name for the name, and no other', () => {
    const [soft, dark] = BAND_NAMES.map(({ mark }) => mark) as [number, number];
    expect([soft - 1, soft, soft + 1].map(caught)).toEqual([soft, soft, soft]);
    expect([dark - 2, dark - 1, dark + 1, dark + 2].map(caught)).toEqual([
      dark - 2,
      dark,
      dark,
      dark + 2,
    ]);
    expect(caught(LAST - 1)).toBe(LAST);
  });
});
