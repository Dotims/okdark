import { describe, expect, it } from 'vitest';
import { lookAt, type Use } from '../../../src/core/images/look.ts';
import { box, disc, draw, letters, type Pixel, read } from './bitmap.ts';

const CLEAR: Pixel = [0, 0, 0, 0];
const WHITE: Pixel = [255, 255, 255];
const INK: Pixel = [24, 28, 36];
const RED: Pixel = [214, 40, 40];
const kindOf = (...args: Parameters<typeof lookAt>) => lookAt(...args).kind;

describe('lookAt: the pictures of the fixtures', () => {
  const ground: Use = { isGround: true };
  it.each([
    ['F61-dark-ink/wordmark.png', {}, 'ink'],
    ['F61-dark-ink/wordmark-small.png', {}, 'ink'],
    ['F61-dark-ink/wordmark-white.png', {}, 'picture'],
    ['F61-dark-ink/partner-plate.png', {}, 'plate'],
    ['F61-dark-ink/partner-orange.png', {}, 'picture'],
    ['F61-dark-ink/vestby-logo.jpg', { isLogo: true }, 'plate'],
    ['F61-dark-ink/level.png', {}, 'plate'],
    ['F61-dark-ink/jar.jpg', {}, 'light'],
    ['F61-dark-ink/code.png', {}, 'picture'],
    ['F62-light-bg-image/linen.png', ground, 'surface'],
    ['F62-light-bg-image/dots.png', ground, 'surface'],
    ['F62-light-bg-image/glow.png', ground, 'surface'],
    ['F62-light-bg-image/icons.png', ground, 'ink'],
    ['F62-light-bg-image/badge.png', ground, 'plate'],
    ['F60-text-over-image/morning.jpg', ground, 'light'],
    ['F60-text-over-image/night.jpg', ground, 'picture'],
  ] as const)('%s with %j is %s', (file, use, kind) => {
    expect(kindOf(read(file), use)).toBe(kind);
  });
});

describe('lookAt: drawings', () => {
  it('knows dark letters on nothing, and leaves light ones alone', () => {
    const on = (color: Pixel) => draw(150, 30, CLEAR, [letters(8, 8, 10), color]);
    expect(lookAt(on(INK))).toEqual({ kind: 'ink', flips: false });
    expect(kindOf(on(WHITE))).toBe('picture');
    expect(kindOf(on([255, 150, 20]))).toBe('picture');
  });

  it('gives the colour of a plate', () => {
    const plate: Pixel = [240, 242, 245];
    const logo = draw(150, 40, plate, [letters(12, 12, 9), INK]);
    expect(lookAt(logo)).toEqual({ kind: 'plate', plate: [240, 242, 245] });
    expect(kindOf(draw(150, 40, [60, 60, 70], [letters(12, 12, 9), WHITE]))).toBe('picture');
  });

  it('dark lines around light fills turn over as a whole', () => {
    const window_ = draw(60, 60, CLEAR, [box(6, 6, 54, 54), INK], [box(9, 9, 51, 51), WHITE]);
    expect(lookAt(window_)).toEqual({ kind: 'ink', flips: true });
  });

  it('a white thing with nothing but shades of white stays', () => {
    const cup = draw(80, 80, WHITE, [disc(40, 40, 26), [236, 236, 236]]);
    expect(kindOf(cup)).not.toBe('plate');
  });

  it('an empty picture is nothing to change, unless it lies behind something', () => {
    expect(kindOf(draw(40, 40, CLEAR))).toBe('picture');
    expect(kindOf(draw(1, 1, CLEAR))).toBe('picture');
    expect(kindOf(draw(40, 40, WHITE))).not.toBe('plate');
    expect(kindOf(draw(40, 40, WHITE), { isGround: true })).toBe('surface');
  });
});

describe('lookAt: codes to scan', () => {
  /** A mark as in 3 corners of a QR code, in modules. */
  const mark = (x: number, y: number) => {
    const ring = Math.max(Math.abs(x - 3), Math.abs(y - 3));
    return ring <= 3 && ring !== 2;
  };
  const isDark = (x: number, y: number) => {
    if (x < 8 && y < 8) return mark(x, y);
    if (x > 16 && y < 8) return mark(x - 18, y);
    if (x < 8 && y > 16) return mark(x, y - 18);
    return ((x * 7 + y * 13 + x * y) % 5) % 2 === 0;
  };
  const code = (scale: number, margin: number, ground: Pixel = WHITE) => {
    const at = (i: number) => Math.floor(i / scale) - margin;
    const isInside = (i: number) => i >= 0 && i < 25;
    const has = (x: number, y: number) =>
      isInside(at(x)) && isInside(at(y)) && isDark(at(x), at(y));
    const size = (25 + 2 * margin) * scale;
    return draw(size, size, ground, [has, INK]);
  };

  it.each([
    [1, 4],
    [3, 2],
    [6, 0],
    [12, 4],
  ])('a QR code stays, with modules of %i pixels', (scale, margin) => {
    expect(kindOf(code(scale, margin))).toBe('picture');
    expect(kindOf(code(scale, margin), { isLogo: true })).toBe('picture');
  });

  it('bars stay, also with their number below', () => {
    const bars = (x: number, y: number) => y < 50 && x >= 10 && x < 190 && (x * x) % 7 < 3;
    expect(kindOf(draw(200, 70, WHITE, [bars, INK], [letters(20, 54, 12), INK]))).toBe('picture');
  });

  it('a table and a word do not count as one', () => {
    const lines = (x: number, y: number) =>
      box(9, 9, 210, 110)(x, y) && (x % 40 === 9 || y % 20 === 9);
    expect(kindOf(draw(220, 120, WHITE, [lines, INK], [letters(54, 33, 9), INK]))).toBe('plate');
    expect(kindOf(draw(150, 40, WHITE, [letters(12, 12, 9), INK]))).toBe('plate');
  });
});

describe('lookAt: what the page calls a logo', () => {
  const logo: Use = { isLogo: true };

  it('may touch the border with most of its edge', () => {
    const frame = [
      [box(0, 0, 42, 26), INK],
      [box(42, 0, 84, 26), RED],
      [box(3, 3, 84, 23), WHITE],
    ] as const;
    const cut = draw(140, 26, WHITE, ...frame, [letters(8, 6, 10), INK]);
    expect(kindOf(cut)).not.toBe('plate');
    expect(lookAt(cut, logo)).toEqual({ kind: 'plate', plate: [255, 255, 255] });
  });

  it('is dark ink when a part of it is, however bright the rest', () => {
    const shades = Array.from({ length: 6 }, (_, i) => {
      const color: Pixel = [250 - 6 * i, 200 - 16 * i, 40];
      return [box(4, 4 + 4 * i, 40, 8 + 4 * i), color] as const;
    });
    const named = draw(150, 32, CLEAR, ...shades, [letters(50, 9, 7), INK]);
    expect(kindOf(named, logo)).toBe('ink');
  });

  it('is still no plate when it is an area of colour', () => {
    expect(kindOf(draw(60, 60, RED, [disc(30, 30, 16), WHITE]), logo)).toBe('picture');
  });
});

describe('lookAt: photos', () => {
  /** Changes a little from pixel to pixel, as a photo does. */
  const photo = (level: number, spread: number) => {
    const bitmap = draw(120, 90, WHITE);
    for (let i = 0; i < bitmap.data.length; i += 4) {
      const wave = level + spread * Math.sin(i / 37) + ((i / 4) % 7) - 3;
      bitmap.data.set([wave + 6, wave, wave - 8], i);
    }
    return bitmap;
  };

  it('says how light a light one is', () => {
    const look = lookAt(photo(215, 12));
    expect(look.kind).toBe('light');
    expect((look as { level: number }).level).toBeGreaterThan(0.8);
    expect(kindOf(photo(60, 40))).toBe('picture');
  });

  it('is not taken for a drawing when it has a white margin', () => {
    const inner = photo(120, 60);
    const framed = draw(180, 150, WHITE);
    for (let y = 0; y < 90; y++) {
      const row = inner.data.subarray(y * 480, (y + 1) * 480);
      framed.data.set(row, ((y + 30) * 180 + 30) * 4);
    }
    expect(kindOf(framed)).not.toBe('plate');
  });

  it('looks at a few rows of a large one only', () => {
    const large = draw(
      1500,
      700,
      WHITE,
      [letters(100, 100, 60), INK],
      [box(90, 200, 900, 400), RED],
    );
    expect(kindOf(large)).toBe('plate');
  });
});
