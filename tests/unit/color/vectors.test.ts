import { describe, expect, it } from 'vitest';
import { cssForm } from '../../../src/core/color/css-form.ts';
import { DEFAULTS, literalOut, type Role } from '../../../src/core/color/roles.ts';
import vectors from './vectors.json' with { type: 'json' };

/** The same for each role, by its name. */
const byRole = <T>(make: (role: Role) => T) => ({
  bg: make('bg'),
  fg: make('fg'),
  bd: make('bd'),
});

describe('test vectors', () => {
  it('are what the code makes of them (vitest -u writes them again)', async () => {
    const css = byRole((role) => cssForm(role, 'X', DEFAULTS));
    const rows = vectors.rows.map(({ input }) => ({
      input,
      ...byRole((role) => literalOut(input, role, DEFAULTS)),
    }));
    expect(rows).toHaveLength(41);
    await expect(
      `${JSON.stringify({ params: DEFAULTS, css, rows }, null, 2)}\n`,
    ).toMatchFileSnapshot('vectors.json');
  });
});
