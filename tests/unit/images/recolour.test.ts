import { describe, expect, it } from 'vitest';
import { DEFAULTS, PRESETS } from '../../../src/core/color/roles.ts';
import { type Bitmap, type Look, lookAt, luminance } from '../../../src/core/images/look.ts';
import { recolour } from '../../../src/core/images/recolour.ts';
import { box, disc, draw, letters, type Pixel, pixelAt, read } from './bitmap.ts';

const CLEAR: Pixel = [0, 0, 0, 0];
const WHITE: Pixel = [255, 255, 255];
const INK: Pixel = [24, 28, 36];
const RED: Pixel = [214, 40, 40];
const INKED: Look = { kind: 'ink', flips: false };
const PLATED: Look = { kind: 'plate', plate: [255, 255, 255] };

/** What is there after the change, at a place. */
function after(bitmap: Bitmap, look: Look, params = DEFAULTS) {
  const copy = { ...bitmap, data: bitmap.data.slice() };
  recolour(copy, look, params);
  return (x: number, y: number) => pixelAt(copy, x, y);
}
const lightOf = ([r, g, b]: number[]) => luminance(r!, g!, b!);
/** Contrast on the dark ground of the default preset, #121212. */
const contrast = (pixel: number[]) => (lightOf(pixel) + 0.05) / (luminance(18, 18, 18) + 0.05);

describe('recolour: ink on nothing', () => {
  it('dark grey becomes text, and what is not there stays away', () => {
    const at = after(draw(150, 30, CLEAR, [letters(8, 8, 10), INK]), INKED);
    expect(contrast(at(9, 9))).toBeGreaterThan(7);
    expect(at(0, 0)[3]).toBe(0);
  });

  it('light ink stays as it is, to the bit', () => {
    const at = after(draw(40, 40, CLEAR, [disc(20, 20, 12), [232, 232, 232]]), INKED);
    expect(at(20, 20)).toEqual([232, 232, 232, 255]);
  });

  it('a dark colour is lifted and stays that colour, a light one is not touched', () => {
    const blue = after(draw(40, 40, CLEAR, [disc(20, 20, 12), [10, 40, 120]]), INKED)(20, 20);
    expect(contrast(blue)).toBeGreaterThan(3);
    expect(blue[2]).toBeGreaterThan(blue[0]! + 60);
    const orange = after(draw(40, 40, CLEAR, [disc(20, 20, 12), [255, 170, 40]]), INKED)(20, 20);
    expect(orange).toEqual([255, 170, 40, 255]);
  });

  it('keeps the alpha of a soft edge', () => {
    const at = after(draw(40, 40, CLEAR, [disc(20, 20, 12), [...INK.slice(0, 3), 90] as never]), {
      ...INKED,
    });
    expect(at(20, 20)[3]).toBe(90);
  });

  it('light fills under dark lines go dark when the drawing turns over', () => {
    const drawing = draw(60, 60, CLEAR, [box(6, 6, 54, 54), INK], [box(9, 9, 51, 51), WHITE]);
    const at = after(drawing, { kind: 'ink', flips: true });
    expect(lightOf(at(30, 30))).toBeLessThan(0.02);
    expect(contrast(at(7, 7))).toBeGreaterThan(7);
  });
});

describe('recolour: a drawing on a plate', () => {
  it('takes the plate out, also from the soft edges', () => {
    const logo = draw(
      150,
      40,
      WHITE,
      [letters(12, 12, 9), INK],
      [box(11, 12, 12, 26), [140, 142, 146]],
    );
    const at = after(logo, PLATED);
    expect(at(0, 0)[3]).toBe(0);
    expect(contrast(at(13, 13))).toBeGreaterThan(7);
    const edge = at(11, 14);
    expect(edge[3]).toBeGreaterThan(80);
    expect(edge[3]).toBeLessThan(200);
    expect(contrast(edge)).toBeGreaterThan(7);
  });

  it('what is a little lighter than the plate goes with it', () => {
    const noisy = draw(60, 40, [254, 253, 254], [letters(8, 8, 3), INK], [box(0, 0, 6, 40), WHITE]);
    const at = after(noisy, { kind: 'plate', plate: [254, 253, 254] });
    expect(at(2, 2)[3]).toBe(0);
    expect(at(50, 30)[3]).toBe(0);
    expect(at(9, 9)[3]).toBeGreaterThan(200);
  });

  it('a colour of its own stays solid', () => {
    const at = after(draw(80, 80, WHITE, [disc(40, 40, 20), RED]), PLATED);
    expect(at(40, 40)[3]).toBe(255);
    expect(at(40, 40)[0]).toBeGreaterThan(at(40, 40)[1]! + 90);
  });

  it('white letters on a coloured band stay white', () => {
    const banner = draw(200, 80, WHITE, [box(0, 40, 200, 80), RED], [letters(20, 52, 10), WHITE]);
    const at = after(banner, PLATED);
    expect(at(21, 53)).toEqual([255, 255, 255, 255]);
    expect(at(100, 44)).toEqual([...RED, 255]);
    expect(at(100, 20)[3]).toBe(0);
  });

  it('dark letters on a coloured band stay dark', () => {
    const yellow: Pixel = [255, 204, 0];
    const banner = draw(200, 80, WHITE, [box(0, 40, 200, 80), yellow], [letters(20, 52, 10), INK]);
    const at = after(banner, PLATED);
    expect(at(21, 53)).toEqual([...INK, 255]);
    expect(at(100, 44)).toEqual([...yellow, 255]);
  });

  it('the ground between the bars of a chart is no sign on them', () => {
    const bars = [20, 50, 80, 110].map(
      (left) => [box(left, 20, left + 24, 90), [31, 119, 180]] as const,
    );
    const chart = draw(150, 100, WHITE, [box(10, 90, 140, 92), INK], ...bars);
    const at = after(chart, PLATED);
    for (const x of [47, 77, 107]) expect(at(x, 60)[3]).toBe(0);
    expect(at(30, 60)[3]).toBe(255);
    expect(contrast(at(60, 91))).toBeGreaterThan(7);
  });
});

describe('recolour: a dark tile with marks on it', () => {
  const NAVY: Pixel = [0, 51, 153];
  const YELLOW: Pixel = [255, 204, 0];
  /** 12 small stars in a circle, with soft tips. */
  const star = (x: number, y: number, size: number) =>
    Array.from({ length: 12 }, (_, i) => (i * Math.PI) / 6).some(
      (turn) =>
        Math.abs(x - 30 - 13 * Math.sin(turn)) + Math.abs(y - 20 - 13 * Math.cos(turn)) < size,
    );
  const flag = [
    [box(2, 2, 58, 38), NAVY],
    [(x: number, y: number) => star(x, y, 2), [110, 112, 70]],
    [(x: number, y: number) => star(x, y, 1), YELLOW],
  ] as const;

  it('a flag stays as it is, on nothing and next to words on a plate', () => {
    const alone = draw(60, 40, CLEAR, ...flag);
    const at = after(alone, lookAt(alone));
    expect(at(5, 5)).toEqual([...NAVY, 255]);
    expect(at(30, 7)).toEqual(pixelAt(alone, 30, 7));

    const named = draw(200, 40, WHITE, ...flag, [letters(66, 12, 9), INK]);
    const look = lookAt(named);
    expect(look.kind).toBe('plate');
    const there = after(named, look);
    expect(there(5, 5)).toEqual([...NAVY, 255]);
    expect(there(0, 0)[3]).toBe(0);
    expect(contrast(there(67, 13))).toBeGreaterThan(7);
  });

  it('a letter with a soft hole, and a shape with nothing on it, are lifted', () => {
    const letter = draw(
      36,
      44,
      CLEAR,
      [box(8, 8, 28, 36), NAVY],
      [box(13, 13, 22, 18), [150, 165, 200]],
      [box(13, 24, 21, 36), CLEAR],
      [box(24, 18, 28, 28), CLEAR],
    );
    const plain = draw(40, 40, CLEAR, [box(4, 4, 36, 36), NAVY]);
    for (const bitmap of [letter, plain]) {
      expect(contrast(after(bitmap, INKED)(9, 9))).toBeGreaterThan(3);
    }
  });
});

describe('recolour: a light surface', () => {
  it('goes as dark as a background in that colour, pattern and all', () => {
    const at = after(draw(20, 20, [252, 252, 254], [disc(10, 10, 2), [214, 216, 230]]), {
      kind: 'surface',
    });
    expect(lightOf(at(0, 0))).toBeLessThan(0.02);
    expect(lightOf(at(10, 10))).toBeGreaterThan(lightOf(at(0, 0)));
    const oled = after(draw(4, 4, WHITE), { kind: 'surface' }, PRESETS.oled);
    expect(oled(1, 1)).toEqual([0, 0, 0, 255]);
  });
});

describe('recolour: the pictures of the fixtures', () => {
  it.each([
    'F61-dark-ink/wordmark.png',
    'F61-dark-ink/partner-plate.png',
    'F61-dark-ink/level.png',
  ])('%s has no dark ink and no light plate left', (file) => {
    const bitmap = read(file);
    recolour(bitmap, lookAt(bitmap), DEFAULTS);
    let [dark, light, all] = [0, 0, 0];
    for (let i = 0; i < bitmap.data.length; i += 4) {
      const [r, g, b, a] = bitmap.data.subarray(i, i + 4);
      if (a! < 128) continue;
      all++;
      const isGrey = Math.max(r!, g!, b!) - Math.min(r!, g!, b!) < 40;
      if (isGrey && luminance(r!, g!, b!) < 0.1) dark++;
      if (isGrey && luminance(r!, g!, b!) > 0.9) light++;
    }
    expect(all).toBeGreaterThan(500);
    expect(dark / all).toBeLessThan(0.02);
    expect(light / all).toBeLessThan(0.02);
  });
});
