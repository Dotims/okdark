import { describe, expect, it } from 'vitest';
import { parseSet } from '../../../harness/tune.mjs';

describe('parameter sets on the command line', () => {
  it('reads JSON with and without a name', () => {
    expect(parseSet('{"M":0.8,"S":0.45}')).toEqual({
      name: 'M 0.8, S 0.45',
      params: { M: 0.8, S: 0.45 },
    });
    expect(parseSet('night shift={"A":0}')).toEqual({ name: 'night shift', params: { A: 0 } });
  });

  it('refuses what the colour maths does not know', () => {
    expect(() => parseSet('{"Q":1}')).toThrow('no parameter Q');
    expect(() => parseSet('{"M":"0.8"}')).toThrow('M needs a number');
    expect(() => parseSet('M=0.8')).toThrow('not a parameter set');
  });
});
