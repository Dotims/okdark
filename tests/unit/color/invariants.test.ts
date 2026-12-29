import { beforeAll, describe, expect, it } from 'vitest';
import { inverted, type Lch, oklchToBytes, rgbToOklch } from '../../../src/core/color/oklch.ts';
import {
  DEFAULTS as P,
  FAINT,
  greysOf,
  type Params,
  PRESETS,
  type Role,
  stays,
  transform,
  VIVID_LINE,
  whiteLine,
} from '../../../src/core/color/roles.ts';
import { parseColor } from '../../../src/core/color/parse.ts';

const N = 20_000;
/** The presets, and the lightest ground of the slider in the popup. */
const SETS: Params[] = [...Object.values(PRESETS), { ...P, A: 0.25 }];
const ROLES: Role[] = ['bg', 'fg', 'bd'];
type Bytes = [number, number, number];

let seed = 12345;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const bytes = (): Bytes => [0, 0, 0].map(() => Math.floor(random() * 256)) as Bytes;
const lch = ([r, g, b]: Bytes) => rgbToOklch(r / 255, g / 255, b / 255);
const apply = (c: Bytes, role: Role, params: Params = P) =>
  oklchToBytes(transform(role, lch(c), params)) as Bytes;
const spread = (a: Bytes, b: Bytes) => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (c: Bytes) =>
  0.2126 * linear(c[0] / 255) + 0.7152 * linear(c[1] / 255) + 0.0722 * linear(c[2] / 255);
const contrast = (a: Bytes, b: Bytes) => {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const WHITE: Bytes = [255, 255, 255];

describe('invariants of docs/COLOR.md section 7', () => {
  let sample: { c: Bytes; l: Lch }[];
  beforeAll(() => {
    sample = Array.from({ length: N }, () => {
      const c = bytes();
      return { c, l: lch(c) };
    });
  });

  it.each(SETS)('1: bg returns dark and mid dark colours bit for bit, A $A, M $M', (set) => {
    const ground = Math.min(set.A, P.A);
    const same = sample.filter(({ l: [L, C] }) => L <= ground + set.K * (1 - L) + set.M * C);
    expect(same.length).toBeGreaterThan(N / 10);
    expect(same.filter(({ c }) => spread(apply(c, 'bg', set), c) > 0)).toEqual([]);
  });

  it('2: fg returns light text bit for bit', () => {
    const same = sample.filter(({ l: [L, C] }) => {
      const low = P.T - P.S * L;
      return L >= low && C <= P.FC + P.FU * (L - low);
    });
    expect(same.length).toBeGreaterThan(N / 5);
    for (const { c } of same) expect(apply(c, 'fg')).toEqual(c);
  });

  it.each(SETS)('3 and 4: bg has a ceiling and fg a floor, A $A, M $M', (set) => {
    const most = (C: number) => (P.A + set.K + set.M * C) / (1 + set.K);
    const wrong = sample.filter(
      ({ l }) =>
        transform('bg', l, set)[0] > most(l[1]) + 1e-12 ||
        transform('fg', l, set)[0] < set.T / (1 + set.S) - 1e-12,
    );
    expect(wrong).toEqual([]);
  });

  it.each(SETS)('5: every role is continuous, A $A, M $M', (set) => {
    // next to black a step in contrast is a long way in lightness: a panel would be lost below that
    const isBlack = set.A === 0;
    if (isBlack) expect(greysOf(set)[0].rise).toBeLessThan(7.5);
    for (const role of ROLES) {
      let [ll, lc, cl, cc] = [0, 0, 0, 0];
      for (const { l } of sample) {
        const [L, C, h] = l;
        const at = transform(role, l, set);
        const inL = transform(role, [L + 0.001, C, h], set);
        const inC = transform(role, [L, C + 0.001, h], set);
        ll = Math.max(ll, Math.abs(inL[0] - at[0]));
        lc = Math.max(lc, Math.abs(inL[1] - at[1]));
        cl = Math.max(cl, Math.abs(inC[0] - at[0]));
        cc = Math.max(cc, Math.abs(inC[1] - at[1]));
      }
      const isSteep = isBlack && role !== 'fg';
      expect(ll).toBeLessThan(isSteep ? 0.0075 : 0.002);
      expect(lc).toBeLessThan(role === 'fg' ? 0.015 : 0.002);
      expect(cl).toBeLessThan(isSteep ? 0.0024 : 0.002);
      expect(cc).toBeLessThan(0.002);
    }
  });

  it.each(SETS)('5: a step that is just seen before is just seen after, A $A, M $M', (set) => {
    let [most, edge] = [0, 0];
    const greys = Array.from({ length: 255 }, (_, v): Bytes => [v, v, v]);
    for (const c of [...greys, ...sample.map(({ c }) => c)]) {
      const was = apply(c, 'bg', set);
      for (const step of [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
        [1, 1, 1],
      ]) {
        const is = apply(c.map((v, i) => Math.min(255, v + step[i]!)) as Bytes, 'bg', set);
        most = Math.max(most, spread(is, was));
        edge = Math.max(edge, contrast(is, was));
      }
    }
    expect(most).toBeLessThanOrEqual(set.A === 0 ? 6 : 3);
    expect(edge).toBeLessThan(set.A === 0 ? 1.06 : 1.045);
  });

  it('6: hue passes through', () => {
    const moved = sample.flatMap(({ l }) =>
      ROLES.filter((role) => !Object.is(transform(role, l, P)[2], l[2])).map((role) => [role, l]),
    );
    expect(moved).toEqual([]);
  });

  it('7: applying a role twice changes nothing more', () => {
    let [moved, over] = [0, 0];
    for (const { c } of sample) {
      const bg = apply(c, 'bg');
      // a result that is rounded over the edge of what stays moves once more, by 1
      const step = spread(apply(bg, 'bg'), bg);
      expect(step).toBeLessThanOrEqual(1);
      moved += step;
      const fg = apply(c, 'fg');
      if (spread(apply(fg, 'fg'), fg) > 1) over++;
    }
    expect(moved).toBeLessThanOrEqual(N / 5000);
    expect(over).toBeLessThanOrEqual(N / 1000);
  });

  it('9: light text on a darker background keeps its contrast', () => {
    let [pairs, faded] = [0, 0];
    for (let i = 0; i < N; i++) {
      const [fg, bg] = [bytes(), bytes()];
      if (luminance(fg) <= luminance(bg)) continue;
      const before = contrast(fg, bg);
      if (before < 1.5) continue;
      pairs++;
      const lost = Math.min(before, 4.5) - contrast(apply(fg, 'fg'), apply(bg, 'bg'));
      // a strong green gives away chroma, and with it some luminance
      expect(lost).toBeLessThan(0.1);
      if (lost > 0.02) faded++;
    }
    expect(pairs).toBeGreaterThan(N / 4);
    expect(faded).toBeLessThanOrEqual(pairs / 1000);
  });

  it.each(SETS)('few pairs that could be read are hard to read, A $A, M $M', (set) => {
    let [pairs, below45, below3, worse] = [0, 0, 0, 0];
    for (let i = 0; i < N; i++) {
      const [fg, bg] = [bytes(), bytes()];
      if (contrast(fg, bg) < 4.5) continue;
      pairs++;
      const after = contrast(apply(fg, 'fg', set), apply(bg, 'bg', set));
      if (after < 4.5) below45++;
      if (after < 3) below3++;
      expect(after).toBeGreaterThan(2.9);
      const own = contrast(apply(fg, 'fg'), apply(bg, 'bg'));
      if (own < 4.5 && after < own - 0.02) worse++;
    }
    expect(pairs).toBeGreaterThan(N / 10);
    expect(below45 / pairs).toBeLessThan(set.M < P.M ? 0.03 : 0.12);
    expect(below3).toBeLessThanOrEqual(pairs / 1000);
    // no preset is worse than the default one, and the lightest ground of the slider hardly ever
    expect(worse).toBeLessThanOrEqual(set.A > PRESETS.soft.A ? pairs / 500 : 0);
  });

  it.each(SETS)('10: a grey line is about as clear as it was, A $A, M $M', (set) => {
    const ground = apply(WHITE, 'bg', set);
    for (let v = 255; v >= 0; v--) {
      const [was, is] = [contrast([v, v, v], WHITE), contrast(apply([v, v, v], 'bd', set), ground)];
      // black does not glare
      if (was > 4.5) expect(Math.abs(is - 5), `${v}`).toBeLessThan(0.8);
      else expect(Math.abs(is / was - 1), `${v}`).toBeLessThan(set.A ? 0.08 : 0.12);
    }
  });

  it.each(SETS)('10: so is a black line that is see-through, A $A, M $M', (set) => {
    const ground = apply(WHITE, 'bg', set);
    for (let alpha = 0.03; alpha <= 0.3; alpha += 0.01) {
      const line = oklchToBytes(transform('bd', lch([0, 0, 0]), set, alpha));
      const over = (c: Bytes, below: Bytes) =>
        c.map((v, i) => Math.round(v * alpha + below[i]! * (1 - alpha))) as Bytes;
      const was = contrast(over([0, 0, 0], WHITE), WHITE);
      const is = contrast(over(line, ground), ground);
      expect(Math.abs(is / was - 1), `${alpha}`).toBeLessThan(set.A ? 0.08 : 0.12);
    }
  });

  it('11: a line is never darker than the same colour as a fill, a vivid one is that colour', () => {
    let equal = 0;
    for (const { c, l } of sample) {
      const [bd, bg] = [transform('bd', l, P), transform('bg', l, P)];
      expect(bd[0]).toBeGreaterThanOrEqual(bg[0]);
      expect(bd.slice(1)).toEqual(bg.slice(1));
      if (bg[0] < whiteLine(P) + P.B3 * (1 - l[0]) - Math.min(l[1], VIVID_LINE)) continue;
      expect(apply(c, 'bd')).toEqual(apply(c, 'bg'));
      equal++;
    }
    expect(equal).toBeGreaterThan(N / 2);
  });
});

describe.each(Object.entries(PRESETS))('pale greys, %s', (_, params) => {
  const grey = (v: number) => apply([v, v, v], 'bg', params);

  it('keep about the step in contrast that they had beside white', () => {
    for (let v = 255; v >= 221; v--) {
      const [was, is] = [contrast([v, v, v], [255, 255, 255]), contrast(grey(v), grey(255))];
      expect(is - was, `${v}`).toBeGreaterThan(-0.03);
      expect(is - was, `${v}`).toBeLessThan(0.12);
    }
  });

  it('get lighter as the source gets darker, up to the grey that stays', () => {
    let last = grey(255)[0];
    for (let v = 254; grey(v)[0] < v; v--) {
      expect(grey(v)[0], `${v}`).toBeGreaterThanOrEqual(last);
      last = grey(v)[0];
    }
    expect(last).toBeGreaterThan(90);
  });
});

describe('another ground than the default one', () => {
  it('has pale greys of its own, whatever was asked for before', () => {
    const grey = (set: Params) => apply([250, 250, 250], 'bg', set);
    // a copy of a set is one that nobody has asked for yet
    const alone = SETS.map((set) => grey({ ...set }));
    expect(new Set(alone.map(String)).size).toBe(4);
    for (const order of [SETS, SETS.toReversed(), SETS]) {
      for (const set of order) expect(grey(set)).toEqual(alone[SETS.indexOf(set)]);
    }
  });

  it.each([PRESETS.oled, PRESETS.soft])('is for white only, A $A', (set) => {
    for (const c of [
      [13, 110, 253],
      [255, 153, 0],
      [220, 53, 69],
      [80, 80, 80],
    ] as Bytes[]) {
      expect(apply(c, 'bg', set)).toEqual(apply(c, 'bg'));
    }
  });
});

describe('faint colours', () => {
  const white = lch([255, 255, 255]);
  const at = (role: Role, alpha: number, l = white) => transform(role, l, P, alpha)[0];

  it('a light surface or line stays up to an alpha of 30%, also written as a hex byte', () => {
    for (const role of ['bg', 'bd'] as const) {
      for (const alpha of [0, 0.02, 0.1, 0.3, 77 / 255]) expect(at(role, alpha)).toBe(white[0]);
      expect(at(role, FAINT)).toBe(at(role, 1));
      expect(at(role, 0.5)).toBe(at(role, 1));
    }
  });

  it('text does not ask for its alpha', () => {
    const grey = lch([120, 120, 120]);
    for (const alpha of [0, 0.1, 1]) expect(at('fg', alpha, grey)).toBe(at('fg', 1, grey));
  });
});

describe('stays', () => {
  const answer = (text: string) => stays(parseColor(text)!);

  it('is true for surfaces that keep their look', () => {
    expect(['#8d8d8d', '#0d6efd', '#dc3545', '#212529', '#198754'].map(answer)).toEqual(
      Array(5).fill(true),
    );
    expect(['#8e8e8e', '#cccccc', '#ffffff'].map(answer)).toEqual([false, false, false]);
  });

  it('takes no parameters, so no preset can change a template', () => {
    expect(stays).toHaveLength(1);
    expect(Object.keys(PRESETS)).toEqual(['default', 'oled', 'soft', 'contrast']);
  });
});

it('the lightness of a grey after invert(1)', () => {
  for (const value of [0, 1, 26, 128, 200, 255]) {
    const [before, after] = [value, 255 - value].map((v) => lch([v, v, v])[0]);
    expect(inverted(before!)).toBeCloseTo(after!, 2);
  }
});
