import { describe, expect, it } from 'vitest';
import { cssForm } from '../../../src/core/color/css-form.ts';
import { DEFAULTS, literalOut, type Role } from '../../../src/core/color/roles.ts';
import vectors from './vectors.json' with { type: 'json' };

const ROLES: Role[] = ['bg', 'fg', 'bd'];

describe('test vectors of the spike', () => {
  it('has the default parameters', () => {
    expect(vectors.params).toEqual(DEFAULTS);
    expect(vectors.rows).toHaveLength(41);
  });

  it.each(vectors.rows)('$input', (row) => {
    for (const role of ROLES) expect(literalOut(row.input, role, DEFAULTS)).toBe(row[role]);
  });

  it('prints the same relative colour forms', () => {
    for (const role of ROLES) expect(cssForm(role, 'X', DEFAULTS)).toBe(vectors.css[role]);
  });
});
