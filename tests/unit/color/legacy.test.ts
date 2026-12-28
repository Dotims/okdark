import { describe, expect, it } from 'vitest';
import { legacyColor } from '../../../src/core/color/legacy.ts';

// the answers are those of Chromium 161: tests/browser/attributes.spec.ts compares many more
describe('legacyColor', () => {
  it.each([
    ['White', '#ffffff'],
    [' #0F0 ', '#00ff00'],
    ['fff4d6', '#fff4d6'],
    ['#fff4d6', '#fff4d6'],
    ['chucknorris', '#c00000'],
    ['blu', '#0b0000'],
    ['rgb(255, 0, 0)', '#005500'],
    ['#ff', '#0f0f00'],
    ['crap', '#c0a000'],
    ['   ', '#000000'],
  ])('%s is %s', (value, color) => expect(legacyColor(value)).toBe(color));

  it('nothing and "transparent" are no colour', () => {
    expect([legacyColor(''), legacyColor(' Transparent ')]).toEqual([null, null]);
  });
});
