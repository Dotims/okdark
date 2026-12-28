import { describe, expect, it } from 'vitest';
import { namedColor } from '../../../src/core/color/named.ts';
import { oklchToBytes } from '../../../src/core/color/oklch.ts';
import { KEEP, parseColor } from '../../../src/core/color/parse.ts';

const read = (text: string) => {
  const c = parseColor(text);
  return c && [...oklchToBytes([c[0], c[1], c[2]]), +c[3].toFixed(4)];
};

describe('parseColor', () => {
  it.each([
    ['#fff', [255, 255, 255, 1]],
    ['#0f08', [0, 255, 0, 0.5333]],
    ['#0D6EFD', [13, 110, 253, 1]],
    ['#0d6efd80', [13, 110, 253, 0.502]],
    ['rgb(13, 110, 253)', [13, 110, 253, 1]],
    ['rgb(13 110 253)', [13, 110, 253, 1]],
    ['rgb(13 110 253 / 50%)', [13, 110, 253, 0.5]],
    ['rgba(13,110,253,.25)', [13, 110, 253, 0.25]],
    ['RGBA(13 , 110 , 253 , 1)', [13, 110, 253, 1]],
    ['rgb(100% 0% 40%)', [255, 0, 102, 1]],
    ['rgb(none 110 253)', [0, 110, 253, 1]],
    ['rgb(300 -20 0)', [255, 0, 0, 1]],
    ['rgb(1.5e2 0 0)', [150, 0, 0, 1]],
    ['rgb(0 0 0 / 7)', [0, 0, 0, 1]],
    ['hsl(210 40% 98%)', [248, 250, 252, 1]],
    ['hsl(210, 40%, 98%)', [248, 250, 252, 1]],
    ['hsl(-120deg 100% 50%)', [0, 0, 255, 1]],
    ['hsl(0.5turn 100% 50%)', [0, 255, 255, 1]],
    ['hsl(200grad 100% 50%)', [0, 255, 255, 1]],
    ['hsl(3.14159265rad 100% 50%)', [0, 255, 255, 1]],
    ['hsla(0, 100%, 50%, 0.3)', [255, 0, 0, 0.3]],
    ['hsl(120 100 50)', [0, 255, 0, 1]],
    ['hwb(0 0% 0%)', [255, 0, 0, 1]],
    ['hwb(120 20% 20%)', [51, 204, 51, 1]],
    ['hwb(0 90% 30%)', [191, 191, 191, 1]],
    ['oklch(1 0 0)', [255, 255, 255, 1]],
    ['oklch(100% 0 none)', [255, 255, 255, 1]],
    ['oklch(0.637 0.237 25.331)', [251, 44, 54, 1]],
    ['oklch(63.7% 0.237 25.331 / 0.5)', [251, 44, 54, 0.5]],
    ['oklab(0 0 0)', [0, 0, 0, 1]],
    ['oklab(50% 0 0 / 40%)', [99, 99, 99, 0.4]],
    ['  RebeccaPurple ', [102, 51, 153, 1]],
    ['grey', [128, 128, 128, 1]],
    ['gray', [128, 128, 128, 1]],
  ])('%s', (text, expected) => expect(read(text)).toEqual(expected));

  it.each([
    '',
    '#',
    '#12',
    '#12345',
    '#1234567',
    '#ggg',
    'rgb()',
    'rgb(1 2)',
    'rgb(1 2 3 4 5)',
    'rgb(a b c)',
    'rgb(1px 2 3)',
    'rgb(var(--x))',
    'rgb(0 0 0 / var(--a))',
    'rgb(calc(1 + 2) 0 0)',
    'hsl(red 50% 50%)',
    'hsl(1foo 50% 50%)',
    'oklch(from red l c h)',
    'lab(50% 0 0)',
    'color(srgb 1 0 0)',
    'color-mix(in srgb, red, blue)',
    'light-dark(#fff, #000)',
    'notacolour',
    '--white',
    'url(red)',
    'constructor',
    ...KEEP,
  ])('is null for %j', (text) => expect(parseColor(text)).toBeNull());

  it('knows the 148 names', () => {
    expect(namedColor('aliceblue')).toBe('#f0f8ff');
    expect(namedColor('yellowgreen')).toBe('#9acd32');
    expect(namedColor('transparent')).toBeUndefined();
  });
});
