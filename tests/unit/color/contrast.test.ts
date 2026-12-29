import { expect, test } from 'vitest';
import { contrast, over, rgbOf } from '../../../src/core/color/contrast.ts';
import { parseColor } from '../../../src/core/color/parse.ts';

const rgb = (color: string) => rgbOf(parseColor(color)!);

test('contrast is the one of WCAG, in both directions', () => {
  expect(contrast(rgb('#000'), rgb('#fff'))).toBeCloseTo(21, 1);
  expect(contrast(rgb('#fff'), rgb('#000'))).toBeCloseTo(21, 1);
  expect(contrast(rgb('#777'), rgb('#fff'))).toBeCloseTo(4.48, 2);
  expect(contrast(rgb('#123456'), rgb('#123456'))).toBe(1);
});

test('a colour that lets something through is mixed with what is below it', () => {
  const below = rgb('#fff');
  expect(over(parseColor('rgba(0, 0, 0, 0.5)')!, below).map(Math.round)).toEqual([128, 128, 128]);
  expect(over(parseColor('rgba(0, 0, 0, 0)')!, below)).toEqual(below);
  expect(over(parseColor('#123456')!, below).map(Math.round)).toEqual([18, 52, 86]);
});
