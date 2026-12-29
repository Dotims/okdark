import { describe, expect, it } from 'vitest';
import { companions, type Level } from '../../../src/core/rewrite/companions.ts';
import { context, css, literal, mirror, render } from './helpers.ts';

const run = (value: string, name = '--x', important = '', known: Level = 0) => {
  const { declarations, ours } = companions(name, value, important, { known });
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

  it('one absolute address is an image, a relative one means nothing here', () => {
    const { all } = run('url("https://a.com/a.png")');
    expect(all).toEqual(['--x--dmbgi:url("https://a.com/a.png")']);
    expect(run('url(a.png)').all).toEqual([]);
    expect(run('url(data:image/png;base64,AAAA)').all).toEqual([]);
  });

  it('a line that is drawn with a shadow has the colour of one (R28)', () => {
    const [LINE, SHADE] = [literal('rgba(0, 0, 0, 0.1)', 'bd'), 'rgba(0, 0, 0, 0.1)'];
    const shadow = (value: string) => run(value).all[0]!.slice('--x--dmbg:'.length);
    expect(shadow(`0 0 0 1px ${SHADE}, 0 1px 2px ${SHADE}`)).toBe(
      `0 0 0 1px ${LINE}, 0 1px 2px ${SHADE}`,
    );
    expect(shadow('var(--inset) 0 0 0 calc(1px + var(--w)) var(--c)')).toMatch(
      /var\(--c--dmbd, var\(--c\)\)$/,
    );
    // it can be for a text, or a shade on a button
    expect(shadow(`0 1px 0 ${SHADE}`)).toBe(`0 1px 0 ${SHADE}`);
    expect(shadow(`inset 0 -2px 0 0 ${SHADE}`)).toBe(`inset 0 -2px 0 0 ${SHADE}`);
  });

  it('a list of colours is no image and no shorthand colour of one layer', () => {
    const { all } = run('0 1px #fff, 0 2px #fff');
    expect(all.some((d) => d.includes('--dmbgi'))).toBe(false);
    expect(all).toContain(`--x--dmbgc:${WHITE.bg}`);
  });

  it('a line gives the colour of its last variable (R19)', () => {
    const { all } = run('var(--w) solid var(--c)');
    expect(all).toContain(`--x--dmbdc:var(--c--dmbd, ${css('bd', 'var(--c)')})`);
    expect(all.some((d) => d.startsWith('--x--dmbgc'))).toBe(false);
    expect(run('var(--a) var(--b)').all).toHaveLength(3);
  });

  it('a background gives the colour of its last variable, when it has an image (R19)', () => {
    const { all } = run('url(a.png) no-repeat var(--c)');
    expect(all).toContain(`--x--dmbgc:var(--c--dmbg, ${css('bg', 'var(--c)')})`);
    expect(all).toContain('--x--dmbgi:url(a.png)');
  });

  it('an image among other words is found without a colour (R19)', () => {
    expect(run('url(a.png) no-repeat').all).toEqual(['--x--dmbgi:url(a.png)']);
    expect(run('url(a.png) top, url(b.png) left').all).toEqual([
      '--x--dmbgi:url(a.png), url(b.png)',
    ]);
    expect(run('url(a.png)').all).toEqual([]);
  });

  it('a word replaces the companions that would be inherited (R17)', () => {
    for (const word of ['transparent', 'currentcolor', 'Canvas']) {
      expect(run(word).all).toEqual(['bg', 'fg', 'bd'].map((role) => `--x--dm${role}:${word}`));
    }
  });

  it('a value without a colour does so where the name has companions', () => {
    for (const value of ['none', '0', 'initial', '']) {
      expect(run(value, '--x', '', 1).all).toEqual(
        ['bg', 'fg', 'bd'].map((role) => `--x--dm${role}:${value}`),
      );
    }
  });

  it('the parts of a shorthand are taken back where the name has them', () => {
    expect(run('#fff', '--x', '!important', 2).all.slice(3)).toEqual(
      ['bgc', 'bgi', 'bdc'].map((part) => `--x--dm${part}:initial!important`),
    );
    expect(run('1px solid #fff', '--x', '', 2).all.at(-1)).toBe('--x--dmbgi:initial');
    expect(run('var(--y)', '--x', '', 2).all).not.toContain('--x--dmbgc:initial');
  });

  it('a block learns from the blocks before it which names have companions', () => {
    const ctx = context();
    expect(mirror({ '--card': 'none' }, { ctx })).toEqual({});
    mirror({ '--card': '#fff url(a.png) no-repeat' }, { ctx });
    expect(mirror({ '--card': 'none' }, { ctx })).toEqual({
      '--card--dmbg': 'none',
      '--card--dmfg': 'none',
      '--card--dmbd': 'none',
      '--card--dmbgc': 'initial',
      '--card--dmbgi': 'initial',
      '--card--dmbdc': 'initial',
    });
    expect(mirror({ '--card': '#fff' }, { ctx })).toMatchObject({ '--card--dmbgi': 'initial' });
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
