import { describe, expect, it } from 'vitest';
import { contrast, rgbOf } from '../../../src/core/color/contrast.ts';
import { parseColor } from '../../../src/core/color/parse.ts';
import { DEFAULTS } from '../../../src/core/color/roles.ts';
import { PARAM_RANGES } from '../../../src/core/settings/migrate.ts';
import { dimOf, inksOf } from '../../../src/ui/dimmer/inks.ts';
import { MARKS } from '../../../src/ui/dimmer/scale.ts';
import { groundHex } from '../../../src/ui/look.ts';

const between = (a: string, b: string) => contrast(rgbOf(parseColor(a)!), rgbOf(parseColor(b)!));

describe('the words on the display', () => {
  it('can be read on every ground, at both ends of what the text can be set to', () => {
    const [lightest] = PARAM_RANGES.A.slice(1);
    for (const A of [lightest!, ...MARKS.map((mark) => mark.A)]) {
      for (const T of PARAM_RANGES.T) {
        for (const S of PARAM_RANGES.S) {
          const params = { ...DEFAULTS, A, T, S };
          const ground = groundHex(params);
          const { ink, quiet } = inksOf(params, ground);
          const at = JSON.stringify({ A, T, S });
          for (const words of [ink, quiet, dimOf(ground, ink)]) {
            expect(between(words, ground), at).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    }
  });

  it('have a weaker ink that is still weaker than the strong one', () => {
    for (const { A } of MARKS) {
      const params = { ...DEFAULTS, A };
      const ground = groundHex(params);
      const { ink } = inksOf(params, ground);
      expect(between(dimOf(ground, ink), ink)).toBeGreaterThan(1.5);
    }
  });
});
