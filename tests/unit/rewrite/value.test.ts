import { describe, expect, it } from 'vitest';
import { type Rewrite, rewriteColor, rewriteValue } from '../../../src/core/rewrite/value.ts';
import { css, literal, render } from './helpers.ts';

const run = (text: string, more: Partial<Rewrite> = {}) => {
  const ctx: Rewrite = { role: 'bg', mode: 'struct', ...more };
  return { text: render(rewriteValue(text, ctx)), changed: !!ctx.changed };
};
const WHITE = literal('#fff', 'bg');
const BLACK_INK = literal('#000', 'fg');

describe('literals (R7) and what stays (R6, R10)', () => {
  it.each([
    ['#fff', WHITE],
    [
      '0 1px 2px #0003, inset 0 0 0 1px WHITE',
      `0 1px 2px ${literal('#0003', 'bg')}, inset 0 0 0 1px ${WHITE}`,
    ],
    ['rgb(255 255 255)', WHITE],
    [
      'linear-gradient(90deg, #fff 10%, transparent)',
      `linear-gradient(90deg, ${WHITE} 10%, transparent)`,
    ],
  ])('%s', (text, expected) => {
    expect(run(text)).toMatchObject({ text: expected, changed: true });
  });

  it.each([
    ['keywords and system colours', 'transparent currentColor inherit Canvas ButtonText none'],
    ['a string', '"#fff red"'],
    ['a string with an escaped quote', '"a\\" #fff"'],
    ['an open string', '"#fff'],
    ['names that hold a colour', 'red-ish my-red --red red_ infrared étéred redé'],
    ['an identifier with an escape', 'r\\65 d \\72 ed red\\20 '],
    ['a hash that is no colour', '#ff #facebook #red #fffg #fff\\9 #fffé'],
    ['numbers and units', '1px .5em 100% 1e3 5red 0.5red'],
    ['a bare url', 'url(a#fff.png)'],
  ])('%s', (_name, text) => expect(run(text)).toMatchObject({ text, changed: false }));

  it('keeps the case of what it copies', () => {
    expect(run('Linear-Gradient(TO Top, Red, BLUE)').text).toBe(
      `Linear-Gradient(TO Top, ${literal('red', 'bg')}, ${literal('blue', 'bg')})`,
    );
  });
});

describe('other colour functions (R8, R9)', () => {
  it.each([
    'lab(50% 0 0)',
    'color-mix(in srgb, #fff, var(--a))',
    'light-dark(#fff, #000)',
    'rgb(var(--triplet) / .5)',
    'rgb(calc(1 + 2) 0 0)',
  ])('%s is wrapped as a whole', (text) => {
    expect(run(text, { role: 'fg' }).text).toBe(css('fg', text));
  });

  it.each([
    'light-dark(#ccc, #333)',
    'Light-Dark(var(--a), var(--b))',
    'color-mix(in srgb, light-dark(#ccc, #333) 50%, transparent)',
  ])('%s as a line has its own colour for a dark ground', (text) => {
    expect(run(text, { role: 'bd' })).toEqual({ text, changed: true });
    expect(run(text, { role: 'bg' }).text).toBe(css('bg', text));
  });

  it('literal channels with a variable alpha take the fast path', () => {
    expect(run('rgb(255 255 255 / var(--a, 1))').text).toBe('rgb(18 18 18 / var(--a, 1))');
    expect(run('rgba(255,255,255,var(--a))').text).toBe('rgb(18 18 18 / var(--a))');
    expect(run('rgb(255 255 255 / var(--a, var(--b, 1)))').text).toBe(
      'rgb(18 18 18 / var(--a, var(--b, 1)))',
    );
  });
});

describe('var()', () => {
  it('pure (R12): companion, else the browser transforms the value', () => {
    expect(run('var(--x)', { mode: 'pure', role: 'fg' }).text).toBe(
      `var(--x--dmfg, ${css('fg', 'var(--x)')})`,
    );
    expect(run('var(--x, #fff)', { mode: 'pure' }).text).toBe(
      `var(--x--dmbg, ${css('bg', 'var(--x, #fff)')})`,
    );
  });

  it('struct (R13): companion, else the value as it is, with its fallback rewritten', () => {
    expect(run('var(--x)').text).toBe('var(--x--dmbg, var(--x))');
    expect(run('0 0 var(--x, 1px #fff)').text).toBe(`0 0 var(--x--dmbg, var(--x, 1px ${WHITE}))`);
    expect(run('calc(var(--x) + 1px)').text).toBe('calc(var(--x--dmbg, var(--x)) + 1px)');
  });

  it('image (R14): only at the top level', () => {
    expect(run('var(--x)', { image: true }).text).toBe('var(--x--dmbgi, var(--x--dmbg, var(--x)))');
    expect(run('linear-gradient(var(--x), red)', { image: true }).text).toBe(
      `linear-gradient(var(--x--dmbg, var(--x)), ${literal('red', 'bg')})`,
    );
  });

  it('our own names stay, names of the page that look similar do not (R16)', () => {
    expect(run('var(--x--dmbg, 1)')).toMatchObject({ text: 'var(--x--dmbg, 1)', changed: false });
    expect(run('var(--dm-text)').text).toBe('var(--dm-text--dmbg, var(--dm-text))');
  });

  it('text that is no name stays (R55)', () => {
    const text = 'var(") } #p{color:red} x{ , " y)';
    expect(run(text)).toMatchObject({ text, changed: false });
  });
});

describe('url() (R11)', () => {
  it('is handed over as a whole', () => {
    const seen: string[] = [];
    const absolutize = (token: string) => (seen.push(token), 'URL');
    expect(run('url(a.png), url( "b\\"c)" ) no-repeat', { absolutize }).text).toBe(
      'URL, URL no-repeat',
    );
    expect(seen).toEqual(['url(a.png)', 'url( "b\\"c)" )']);
  });
});

describe('unusual input', () => {
  it('closes nothing that the page left open inside a string', () => {
    expect(run('env(a, "open').text).toBe('env(a, "open)');
  });

  it('copies what is nested too deep', () => {
    const deep = `${'a('.repeat(5000)}#fff${')'.repeat(5000)}`;
    expect(run(deep)).toMatchObject({ text: deep, changed: false });
  });

  it('scans a long value in linear time', () => {
    const start = performance.now();
    run('\\aaaaaa'.repeat(20_000) + '\r\n!');
    run('#' + 'f'.repeat(200_000));
    run('-'.repeat(200_000));
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe('rewriteColor', () => {
  it('copies a keyword and transforms the rest', () => {
    expect(rewriteColor('inherit', 'fg')).toBe('inherit');
    expect(rewriteColor('currentColor', 'fg')).toBe('currentColor');
    expect(render(rewriteColor('#000', 'fg'))).toBe(BLACK_INK);
  });
});
