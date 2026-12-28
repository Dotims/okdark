import { describe, expect, it } from 'vitest';
import { companions } from '../../../src/core/rewrite/companions.ts';
import { newStats } from '../../../src/core/rewrite/types.ts';
import { css, literal, render } from './helpers.ts';

const run = (value: string, name = '--x', important = '') => {
  const { declarations, ours } = companions(name, value, important, newStats());
  return { ours, all: declarations.map(render) };
};
const WHITE = { bg: literal('#fff', 'bg'), fg: literal('#fff', 'fg'), bd: literal('#fff', 'bd') };

describe('companions (R17 to R19)', () => {
  it('one literal colour: three literals, built from our own words only', () => {
    expect(run(' #fff ')).toEqual({
      ours: true,
      all: [`--x--dmbg:${WHITE.bg}`, `--x--dmfg:${WHITE.fg}`, `--x--dmbd:${WHITE.bd}`],
    });
    expect(run('#fff', '--x', '!important').all[0]).toBe(`--x--dmbg:${WHITE.bg}!important`);
  });

  it('nothing without a colour or a var()', () => {
    for (const value of ['', '1px', 'solid', '"#fff"', '1px 2px', 'none']) {
      expect(run(value).all).toEqual([]);
    }
    expect(run('#fff', '--y--dmbg').all).toEqual([]);
  });

  it('an alias passes the shorthand companions on (R18)', () => {
    expect(run('var(--y, 1px)').all).toEqual([
      '--x--dmbg:var(--y--dmbg, var(--y, 1px))',
      '--x--dmfg:var(--y--dmfg, var(--y, 1px))',
      '--x--dmbd:var(--y--dmbd, var(--y, 1px))',
      '--x--dmbgc:var(--y--dmbgc)',
      '--x--dmbgi:var(--y--dmbgi)',
      '--x--dmbdc:var(--y--dmbdc)',
    ]);
  });

  it('a border value gives its colour (R19)', () => {
    const { all } = run('1px solid #fff');
    expect(all).toContain(`--x--dmbd:1px solid ${WHITE.bd}`);
    expect(all).toContain(`--x--dmbgc:${WHITE.bg}`);
    expect(all).toContain(`--x--dmbdc:${WHITE.bd}`);
  });

  it('a background value gives its colour and its image layers (R19)', () => {
    const { all } = run('linear-gradient(#fff, red), url(a.png) no-repeat #fff');
    expect(all).toContain(
      `--x--dmbgi:linear-gradient(${WHITE.bg}, ${literal('red', 'bg')}), url(a.png)`,
    );
    expect(all).toContain(`--x--dmbgc:${WHITE.bg}`);
    expect(all.some((d) => d.startsWith('--x--dmbdc'))).toBe(false);
  });

  it('a layer without an image is "none"', () => {
    expect(run('url(a.png), 0 0 #fff').all).toContain('--x--dmbgi:url(a.png), none');
  });

  it('a list of colours is no image and no shorthand colour of one layer', () => {
    const { all } = run('0 1px #fff, 0 2px #fff');
    expect(all.some((d) => d.includes('--dmbgi'))).toBe(false);
    expect(all).toContain(`--x--dmbgc:${WHITE.bg}`);
  });

  it('a dynamic colour stays dynamic in all three roles', () => {
    const value = 'color-mix(in srgb, #fff, var(--y))';
    expect(run(value).all).toEqual([
      `--x--dmbg:${css('bg', value)}`,
      `--x--dmfg:${css('fg', value)}`,
      `--x--dmbd:${css('bd', value)}`,
    ]);
  });
});
