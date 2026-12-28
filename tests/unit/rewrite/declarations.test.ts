import { describe, expect, it, vi } from 'vitest';
import { makeGate } from '../../../src/core/rewrite/gate.ts';
import { block, context, css, literal, mirror } from './helpers.ts';
import { mirrorBlock } from '../../../src/core/rewrite/declarations.ts';

const WHITE = literal('#fff', 'bg');
const mask = 'url(m.svg)';

describe('plain longhands (R2, R3)', () => {
  it('gives every colour its role', () => {
    expect(
      mirror({
        'background-color': '#fff',
        color: '#222',
        'border-top-color': '#ddd',
        'outline-color': '#ddd',
        fill: '#222',
        'accent-color': '#fff',
        display: 'block',
        width: '10px',
      }),
    ).toEqual({
      'background-color': WHITE,
      color: literal('#222', 'fg'),
      'border-top-color': literal('#ddd', 'bd'),
      'outline-color': literal('#ddd', 'bd'),
      fill: literal('#222', 'fg'),
      'accent-color': WHITE,
    });
  });

  it('mirrors what does not change, with its importance', () => {
    expect(
      mirror({ color: 'inherit !important', 'background-color': 'transparent', fill: 'none' }),
    ).toEqual({ color: 'inherit!important', 'background-color': 'transparent', fill: 'none' });
  });

  it('dynamic colours go to the browser', () => {
    expect(mirror({ color: 'lab(50% 0 0)' })).toEqual({ color: css('fg', 'lab(50% 0 0)') });
  });

  it('an empty block and a block without colours give nothing (R5)', () => {
    expect(mirror({})).toEqual({});
    expect(mirror({ display: 'flex', margin: '0px' })).toEqual({});
  });
});

describe('special cases', () => {
  it('color-scheme turns dark, a CSS-wide keyword is copied (R30)', () => {
    expect(mirror({ 'color-scheme': 'light' })).toEqual({ 'color-scheme': 'dark' });
    expect(mirror({ 'color-scheme': 'inherit !important' })).toEqual({
      'color-scheme': 'inherit!important',
    });
  });

  it('a background colour behind a mask is ink (R46)', () => {
    const ink = { 'background-color': literal('#333', 'fg') };
    expect(mirror({ 'mask-image': mask, 'background-color': '#333' })).toEqual(ink);
    expect(mirror({ '-webkit-mask-image': mask, 'background-color': '#333' })).toEqual(ink);
    expect(mirror({ 'background-color': '#333' }, { shorthands: { mask: 'var(--m)' } })).toEqual(
      ink,
    );
    expect(mirror({ 'mask-image': 'none', 'background-color': '#fff' })).toEqual({
      'background-color': WHITE,
    });
  });

  it('a thin shape is a line (R49)', () => {
    expect(mirror({ height: '1px', 'background-color': '#ddd' })).toEqual({
      'background-color': literal('#ddd', 'bd'),
    });
    expect(
      mirror(
        { height: '1px', 'background-color': '#fff' },
        { selector: '.a .b', surfaces: { '.a': '#000' } },
      ),
    ).toEqual({ 'background-color': '#fff' });
  });

  it('gradients carry an ink variant for clipped text (R27)', () => {
    expect(mirror({ 'background-image': 'linear-gradient(#fff, #000)' })).toEqual({
      '--dm--g': `var(--dm--clip) linear-gradient(${literal('#fff', 'fg')}, ${literal('#000', 'fg')})`,
      'background-image': `var(--dm--g, linear-gradient(${WHITE}, ${literal('#000', 'bg')}))`,
    });
    expect(mirror({ 'background-clip': 'text' })).toEqual({ '--dm--clip': '' });
    expect(mirror({ 'background-clip': 'border-box' })).toEqual({});
  });

  it('shadows are backgrounds (R28)', () => {
    expect(mirror({ 'box-shadow': 'inset 0 0 0 1px #fff' })).toEqual({
      'box-shadow': `inset 0 0 0 1px ${WHITE}`,
    });
  });

  it('comments inside raw text do not get in the way', () => {
    expect(mirror({ '--a': '/* x */ #fff /* ; */' })['--a--dmbg']).toBe(WHITE);
  });
});

describe('shorthands with var() (R20 to R24)', () => {
  const box = (value = '') =>
    Object.fromEntries(['top', 'right', 'bottom', 'left'].map((s) => [`border-${s}-color`, value]));
  const back = { 'background-color': '', 'background-image': '' };
  const bd = (name: string) => `var(${name}--dmbd, ${css('bd', `var(${name})`)})`;

  it('background: one var()', () => {
    expect(mirror(back, { shorthands: { background: 'var(--b)' } })).toEqual({
      'background-color': `var(--b--dmbgc, var(--b--dmbg, ${css('bg', 'var(--b)')}))`,
      'background-image': 'var(--b--dmbgi, var(--b--dmbg, var(--b)))',
    });
  });

  it('background: a gradient layer, a colour', () => {
    expect(
      mirror(back, { shorthands: { background: 'linear-gradient(var(--a), #fff), #fff' } }),
    ).toEqual({
      'background-color': WHITE,
      'background-image': `linear-gradient(var(--a--dmbg, var(--a)), ${WHITE}), none`,
    });
  });

  it('background: an image we know nothing about stays (R22)', () => {
    expect(mirror(back, { shorthands: { background: 'var(--img) no-repeat' } })).toEqual({
      'background-color': `var(--img--dmbg, ${css('bg', 'var(--img)')})`,
    });
    expect(
      mirror(back, { shorthands: { background: 'linear-gradient(red, blue), var(--img) 0 0' } }),
    ).not.toHaveProperty('background-image');
  });

  it('border: 1px solid var()', () => {
    expect(mirror(box(), { shorthands: { border: '1px solid var(--c) !important' } })).toEqual(
      box(`${bd('--c')}!important`),
    );
  });

  it('border: one var() may hold the whole value', () => {
    expect(
      mirror({ 'border-top-color': '' }, { shorthands: { 'border-top': 'var(--c)' } }),
    ).toEqual({
      'border-top-color': `var(--c--dmbdc, ${bd('--c')})`,
    });
  });

  it.each([
    ['var(--a)', ['--a', '--a', '--a', '--a']],
    ['var(--a) var(--b)', ['--a', '--b', '--a', '--b']],
    ['var(--a) var(--b) var(--c)', ['--a', '--b', '--c', '--b']],
    ['var(--a) var(--b) var(--c) var(--d)', ['--a', '--b', '--c', '--d']],
  ])('border-color: %s', (value, names) => {
    expect(Object.values(mirror(box(), { shorthands: { 'border-color': value } }))).toEqual(
      names.map(bd),
    );
  });

  it('two sides of border-inline-color', () => {
    const inline = { 'border-inline-start-color': '', 'border-inline-end-color': '' };
    expect(mirror(inline, { shorthands: { 'border-inline-color': 'var(--a) #ddd' } })).toEqual({
      'border-inline-start-color': bd('--a'),
      'border-inline-end-color': literal('#ddd', 'bd'),
    });
  });

  it('text-decoration is ink, outline is a line', () => {
    expect(
      mirror(
        { 'text-decoration-color': '', 'outline-color': '' },
        { shorthands: { 'text-decoration': 'underline var(--a)', outline: 'var(--a) solid 1px' } },
      ),
    ).toEqual({
      'text-decoration-color': `var(--a--dmfg, ${css('fg', 'var(--a)')})`,
      'outline-color': bd('--a'),
    });
  });

  it('a line of a shorthand gets its role from the surface (R47)', () => {
    const top = { 'border-top-color': '' };
    const shorthands = { 'border-top': '6px solid var(--c)' };
    expect(
      mirror({ ...top, 'background-color': 'var(--c)' }, { shorthands })['border-top-color'],
    ).toBe(`var(--c--dmbg, ${css('bg', 'var(--c)')})`);
    expect(mirror({ ...top, 'background-color': '#000' }, { shorthands })['border-top-color']).toBe(
      'var(--c)',
    );
  });

  it('a longhand after the shorthand is handled by its own value (R20)', () => {
    expect(
      mirror({ ...box(), 'border-top-color': '#ddd' }, { shorthands: { border: '' } }),
    ).toEqual({ 'border-top-color': literal('#ddd', 'bd') });
  });
});

describe('lost shorthands (R25)', () => {
  const back = { 'background-color': '', 'background-image': '' };
  const lost = (property: string, value: string) => ({ property, value, important: false });

  it('fills what no readable shorthand explains', () => {
    const ctx = context();
    expect(mirror(back, { ctx, lost: [lost('background', 'var(--b)')] })).toHaveProperty(
      'background-color',
    );
    expect(ctx.stats).toMatchObject({ lost: 0, recovered: 1 });
  });

  it('never replaces what a readable shorthand explains', () => {
    const top = { 'border-top-color': '' };
    const out = mirror(top, {
      shorthands: { 'border-color': 'var(--b)' },
      lost: [lost('border', '1px solid var(--a)')],
    });
    expect(out['border-top-color']).toContain('--b--dmbd');
  });

  it('the last entry of a block wins', () => {
    const out = mirror(
      { 'border-top-color': '', 'border-left-color': '' },
      { lost: [lost('border', '1px solid var(--a)'), lost('border-top', '2px solid var(--b)')] },
    );
    expect(out['border-top-color']).toContain('--b--dmbd');
    expect(out['border-left-color']).toContain('--a--dmbd');
  });

  it('uses only what the browser accepts, and asks once', () => {
    const supports = vi.fn(() => false);
    const ctx = context({ supports });
    const entries = [lost('background', 'var(--b)')];
    expect(mirror(back, { ctx, lost: entries })).toEqual({});
    expect(mirror(back, { ctx, lost: entries })).toEqual({});
    expect(supports).toHaveBeenCalledTimes(1);
    expect(ctx.stats).toMatchObject({ lost: 2, recovered: 0 });
  });

  it('counts a block as lost when any tracked longhand stays open', () => {
    const ctx = context();
    mirror({ ...back, 'border-top-color': '' }, { ctx, shorthands: { 'border-top': 'var(--c)' } });
    expect(ctx.stats.lost).toBe(1);
  });
});

describe('the gate (R55)', () => {
  it('what one page declaration adds is written whole or not at all', () => {
    const ctx = context();
    const out = mirror({ '--a': 'var(--b) "open', color: '#222' }, { ctx });
    expect(out).toEqual({ color: literal('#222', 'fg') });
    expect(ctx.gate.unclosed).toBe(1);
  });

  it('a refused gradient takes its ink variant with it', () => {
    const ctx = context();
    expect(mirror({ 'background-image': 'linear-gradient(red, var(--a, "x' }, { ctx })).toEqual({});
    expect(ctx.gate.unclosed).toBe(1);
  });

  it('never asks about text that holds nothing of the page', () => {
    const judge = vi.fn(() => true);
    const ctx = context({ gate: makeGate(judge) });
    vi.spyOn(ctx.gate, 'whole');
    mirrorBlock(block({ color: '#222', '--a': '#fff', 'color-scheme': 'light' }), ctx);
    expect(ctx.gate.whole).not.toHaveBeenCalled();
  });

  it('writes a custom property name escaped (R50)', () => {
    expect(Object.keys(mirror({ '--e;x}y': '#fff' }))).toEqual([
      '--e\\;x\\}y--dmbg',
      '--e\\;x\\}y--dmfg',
      '--e\\;x\\}y--dmbd',
    ]);
  });
});
