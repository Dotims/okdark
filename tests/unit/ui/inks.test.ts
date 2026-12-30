import { describe, expect, it } from 'vitest';
import { contrast, rgbOf } from '../../../src/core/color/contrast.ts';
import { parseColor } from '../../../src/core/color/parse.ts';
import { DEFAULTS } from '../../../src/core/color/roles.ts';
import { PARAM_RANGES } from '../../../src/core/settings/migrate.ts';
import { PENS, darkPaper, isDark, ownPaper } from '../../../src/ui/inks.ts';
import type { Paper } from '../../../src/ui/inks.ts';
import { groundHex } from '../../../src/ui/look.ts';
import { MARKS } from '../../../src/ui/scale.ts';

const between = (a: string, b: string) => contrast(rgbOf(parseColor(a)!), rgbOf(parseColor(b)!));

/** Small words need 4.5, large words and signs need 3. */
function expectReadable({ ground, ink, dim, faint, pen }: Paper, at: string) {
  expect(between(ink, ground), `ink on ${at}`).toBeGreaterThanOrEqual(4.5);
  expect(between(dim, ground), `dim on ${at}`).toBeGreaterThanOrEqual(4.5);
  expect(between(faint, ground), `faint on ${at}`).toBeGreaterThanOrEqual(3);
  expect(between(pen, ground), `pen on ${at}`).toBeGreaterThanOrEqual(3);
}

describe('the paper of a page that okdark darkens', () => {
  it('can be read on every ground, at both ends of what the text can be set to', () => {
    const [, lightest] = PARAM_RANGES.A;
    for (const A of [lightest, ...MARKS.map((mark) => mark.A)]) {
      for (const T of PARAM_RANGES.T) {
        for (const S of PARAM_RANGES.S) {
          const params = { ...DEFAULTS, A, T, S };
          const paper = darkPaper(params);
          expect(paper.ground).toBe(groundHex(params));
          expectReadable(paper, JSON.stringify({ A, T, S }));
        }
      }
    }
  });

  it('is dark', () => {
    for (const { A } of MARKS) expect(isDark(darkPaper({ ...DEFAULTS, A }))).toBe(true);
  });

  it('has words that wait weaker than the others', () => {
    for (const { A } of MARKS) {
      const { ground, ink, dim, faint } = darkPaper({ ...DEFAULTS, A });
      const [strong, weak, weakest] = [ink, dim, faint].map((color) => between(color, ground));
      expect(strong! / weak!).toBeGreaterThan(1.5);
      expect(weak! / weakest!).toBeGreaterThan(1.5);
    }
  });
});

describe('the paper of a page with its own colours', () => {
  it('has the ground of the page wherever ink and pen can be seen on it', () => {
    for (const [ground, dark] of [
      ['rgb(255, 255, 255)', false],
      ['rgb(246, 246, 239)', false],
      ['rgb(13, 17, 23)', true],
      ['rgb(0, 0, 0)', true],
    ] as const) {
      const paper = ownPaper(ground);
      expect(paper.ground).toBe(ground);
      expect(isDark(paper)).toBe(dark);
    }
  });

  it('can be read whatever colour the page has', () => {
    const bytes = [0, 40, 80, 120, 160, 200, 255];
    for (const r of bytes) {
      for (const g of bytes) {
        for (const b of bytes) {
          const ground = `rgb(${r}, ${g}, ${b})`;
          expectReadable(ownPaper(ground), ground);
        }
      }
    }
  });

  it('is white or dark where the page has no ground, or one of a kind that cannot be read', () => {
    expect(ownPaper(null)).toMatchObject({ ground: '#ffffff', pen: PENS.light });
    expect(ownPaper(null, true)).toMatchObject({ ground: '#121212', pen: PENS.dark });
    expect(ownPaper('no colour').ground).toBe('#ffffff');
    // red is as far from white as from black
    expect(['#ffffff', '#121212']).toContain(ownPaper('rgb(255, 0, 0)').ground);
  });
});
