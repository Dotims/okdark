import { describe, expect, it, vi } from 'vitest';
import { makeGate } from '../../../src/core/rewrite/gate.ts';
import { block, context, css, literal, mirror, surface } from './helpers.ts';
import { type BlockContext, mirrorBlock } from '../../../src/core/rewrite/declarations.ts';

const WHITE = literal('#fff', 'bg');
const WHITE_SURFACE = surface(WHITE, literal('#fff', 'fg'));
const mask = 'url(m.svg)';

describe('plain longhands (R2, R3)', () => {
  it('gives every colour its role', () => {
    expect(
      mirror({
        'background-color': '#fff',
        color: '#222',
        'border-top-color': '#ddd',
        'outline-color': '#ddd',
        'accent-color': '#fff',
        display: 'block',
        width: '10px',
      }),
    ).toEqual({
      ...WHITE_SURFACE,
      color: literal('#222', 'fg'),
      'border-top-color': literal('#ddd', 'bd'),
      'outline-color': literal('#ddd', 'bd'),
      'accent-color': WHITE,
    });
  });

  it('a paint of an SVG is ink, unless the root of its drawing asks for another colour (R44)', () => {
    expect(mirror({ fill: '#fff !important' })).toEqual({
      '--dm--f': `var(--dm--flip) ${WHITE}!important`,
      fill: `var(--dm--f, ${literal('#fff', 'fg')})!important`,
    });
    expect(mirror({ stroke: '#e4572e' })).toEqual({
      '--dm--s': 'var(--dm--mixed) #e4572e',
      stroke: `var(--dm--s, ${literal('#e4572e', 'fg')})`,
    });
    expect(mirror({ fill: '#222' })).toEqual({
      '--dm--f': 'var(--dm--keep) #222',
      '--dm--f1': `var(--dm--bar) ${literal('#222', 'bd')}`,
      fill: `var(--dm--f1, var(--dm--f, ${literal('#222', 'fg')}))`,
    });
    // no literal: nobody knows what kind of paint it is
    expect(mirror({ fill: 'var(--a)' })).toEqual({
      fill: `var(--a--dmfg, ${css('fg', 'var(--a)')})`,
    });
    expect(mirror({ 'stop-color': 'currentcolor' })).toEqual({ 'stop-color': 'currentcolor' });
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
  it('notes who gets a dark colour scheme', () => {
    const noted = (value: string) => {
      const ctx = context();
      mirrorBlock(block({ 'color-scheme': value }), ctx, { selectorText: 'html.a' });
      return ctx.stats.darkFor;
    };
    for (const value of ['dark', 'only dark', 'dark only', 'var(--x, light)']) {
      expect(noted(value), value).toEqual(['html.a']);
    }
    // light for a user who prefers it
    for (const value of ['light', 'normal', 'only light', 'light dark', 'dark light', 'inherit']) {
      expect(noted(value), value).toBeUndefined();
    }
  });

  it('color-scheme turns dark, a CSS-wide keyword is copied (R30)', () => {
    expect(mirror({ 'color-scheme': 'light' })).toEqual({ 'color-scheme': 'dark' });
    expect(mirror({ 'color-scheme': 'inherit !important' })).toEqual({
      'color-scheme': 'inherit!important',
    });
  });

  it('a page that starts from nothing starts from a dark page (R30, R59)', () => {
    expect(mirror({ 'color-scheme': 'initial' })).toEqual({ 'color-scheme': 'dark' });
    const from = mirror({ color: '#333', all: 'initial', 'border-top-color': '#ddd' });
    expect(from).toMatchObject({
      color: 'initial',
      'background-color': 'initial',
      'box-shadow': 'initial',
      'mix-blend-mode': 'initial',
      'color-scheme': 'dark',
      'border-top-color': literal('#ddd', 'bd'),
    });
    expect(from).not.toHaveProperty('all');
    expect(from).not.toHaveProperty('width');
  });

  it('all: another word is copied, also when only other properties still say it (R59)', () => {
    const { color, 'color-scheme': scheme } = mirror({ all: 'unset !important' });
    expect([color, scheme]).toEqual(['unset!important', 'unset!important']);
    const beside = mirror(
      { all: '', 'padding-top': '4px' },
      { shorthands: { 'math-depth': 'revert' } },
    );
    expect(beside).toMatchObject({ color: 'revert', 'outline-color': 'revert' });
    expect(mirror({ all: 'var(--all)' })).toEqual({});
  });

  it('a background colour behind a mask is ink (R46)', () => {
    const ink = { '--dm--mask': '', 'background-color': literal('#333', 'fg') };
    const shorthands = { mask: 'var(--m) no-repeat' };
    expect(mirror({ 'mask-image': mask, 'background-color': '#333' })).toEqual(ink);
    expect(mirror({ 'mask-image': '', 'background-color': '#333' }, { shorthands })).toEqual(ink);
    expect(mirror({ 'mask-image': 'none', 'background-color': '#fff' })).toEqual({
      '--dm--mask': 'initial',
      ...WHITE_SURFACE,
    });
  });

  it('the mask may come from another rule than the colour (R46)', () => {
    expect(mirror({ 'mask-image': `${mask} !important` })).toEqual({ '--dm--mask': '!important' });
    expect(mirror({ 'mask-image': 'inherit' })).toEqual({ '--dm--mask': 'inherit' });
    expect(mirror({ 'background-color': 'var(--c) !important' })).toEqual({
      '--dm--m': `var(--dm--mask) var(--c--dmfg, ${css('fg', 'var(--c)')})!important`,
      'background-color': `var(--dm--m, var(--c--dmbg, ${css('bg', 'var(--c)')}))!important`,
    });
  });

  it('a shape that is stretched to its box is the edge of a surface', () => {
    const svg = (quote: string) =>
      `url("data:image/svg+xml,<svg viewBox=${quote}0 0 9 9${quote} preserveAspectRatio=${quote}none${quote}/>")`;
    const encoded = `url("data:image/svg+xml,${encodeURIComponent("<svg preserveAspectRatio='none'/>")}")`;
    for (const mask of [svg("'"), svg('\\"'), encoded, encoded.replaceAll("'", '%27')]) {
      expect(mirror({ 'mask-image': mask })).toEqual({ '--dm--mask': 'initial' });
    }
    const icon = encoded.replace('none', 'xMidYMid');
    expect(mirror({ 'mask-image': icon })).toEqual({ '--dm--mask': '' });
  });

  it('a mask that fades or that has more than one layer cuts out no icon', () => {
    const off = { '--dm--mask': 'initial' };
    const fade = 'linear-gradient(to right, transparent, black 20px)';
    expect(mirror({ 'mask-image': fade, 'background-color': '#fff' })).toEqual({
      ...off,
      ...WHITE_SURFACE,
    });
    expect(mirror({ 'mask-image': 'url(a.svg), url(b.svg)' })).toEqual(off);
    const shorthands = { mask: 'var(--from), var(--to)' };
    expect(mirror({ 'mask-image': '' }, { shorthands })).toEqual(off);
  });

  it('a keyframe has no helper: it would jump there', () => {
    const ctx = context({ isFrame: true });
    expect(mirror({ 'mask-image': mask }, { ctx })).toEqual({});
    expect(mirror({ 'background-color': '#fff' }, { ctx })).toEqual({ 'background-color': WHITE });
  });

  it('a paint in a keyframe has a helper of its own frame (R44)', () => {
    const memo = context().memo;
    const frame = (suffix?: string) =>
      mirror({ fill: '#222' }, { ctx: context({ memo, isFrame: suffix !== undefined, suffix }) });
    expect(frame('-1')).toEqual({
      '--dm--f-1': 'var(--dm--keep) #222',
      '--dm--f1-1': `var(--dm--bar) ${literal('#222', 'bd')}`,
      fill: `var(--dm--f1-1, var(--dm--f-1, ${literal('#222', 'fg')}))`,
    });
    // the text of another place with the same value is not taken
    expect(Object.keys(frame('-2'))).toEqual(['--dm--f-2', '--dm--f1-2', 'fill']);
    expect(Object.keys(frame())).toEqual(['--dm--f', '--dm--f1', 'fill']);
  });

  it('a blend mode that darkens leaves pictures alone (R56)', () => {
    const blend = (value: string) => mirror({ 'mix-blend-mode': value })['mix-blend-mode'];
    expect(blend('multiply')).toBe('var(--dm--blend, multiply)');
    expect(blend('darken !important')).toBe('var(--dm--blend, darken)!important');
    expect(blend('color-burn')).toBe('var(--dm--blend, color-burn)');
    expect(blend('var(--mix, multiply)')).toBe('var(--dm--blend, var(--mix, multiply))');
    // copied, or the mirror of an earlier rule would win over them
    for (const value of ['normal', 'screen', 'difference', 'unset'])
      expect(blend(value)).toBe(value);
  });

  it('a shadow in a filter has the colour of a shadow, any other filter is copied (R57)', () => {
    const filter = (value: string, more = {}) =>
      mirror({ filter: value }, { ctx: context(more) })['filter'];
    const pale = `drop-shadow(${literal('#fafafa', 'bg')} 1px 0px 0px)`;
    expect(filter('drop-shadow(#fafafa 1px 0px 0px)')).toBe(pale);
    expect(filter('blur(2px) !important')).toBe('blur(2px)!important');
    expect(filter('none')).toBe('none');
    expect(filter('var(--blur,) var(--shadow,)')).toBe(
      'var(--blur--dmbg, var(--blur, )) var(--shadow--dmbg, var(--shadow, ))',
    );
    // where nothing competes with it, a copy would only stop an animation
    for (const more of [{ isFrame: true }, { isInline: true }]) {
      expect(filter('blur(2px)', more)).toBeUndefined();
      expect(filter('drop-shadow(#fafafa 1px 0px 0px)', more)).toBe(pale);
    }
  });

  it('a thin shape is a line (R49)', () => {
    expect(mirror({ height: '1px', 'background-color': '#ddd' })).toEqual(
      surface(literal('#ddd', 'bd'), literal('#ddd', 'fg')),
    );
    expect(
      mirror(
        { height: '1px', 'background-color': '#fff' },
        { selector: '.a .b', surfaces: { '.a': '#000' } },
      ),
    ).toEqual(surface('#fff', literal('#fff', 'fg')));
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
    expect(mirror({ 'box-shadow': 'inset 0 0 2px 1px #fff' })).toEqual({
      'box-shadow': `inset 0 0 2px 1px ${WHITE}`,
    });
  });

  describe('a thin shadow without blur is a line (R28)', () => {
    const FAINT = 'rgba(0, 0, 0, 0.1)';
    const LINE = literal(FAINT, 'bd');
    const shadow = (value: string, more: Record<string, string> = {}, options = {}) =>
      mirror({ ...more, 'box-shadow': value }, options)['box-shadow'];

    it('around a box or along one side of it, beside shadows that stay', () => {
      expect(LINE).toBe('rgba(213, 213, 213, 0.1)');
      const lift = 'rgba(0, 0, 0, 0.2) 0px 1px 2px 0px';
      expect(shadow(`${FAINT} 0px 0px 0px 1px, ${lift}`)).toBe(`${LINE} 0px 0px 0px 1px, ${lift}`);
      expect(shadow(`${FAINT} 0px -1px 0px 0px`)).toBe(`${LINE} 0px -1px 0px 0px`);
      expect(shadow('#fff 0px 0px 0px 2px')).toBe(`${literal('#fff', 'bd')} 0px 0px 0px 2px`);
    });

    it('not when it is wide, or when nothing is drawn', () => {
      for (const same of [
        `${FAINT} 0px 0px 0px 9999px`,
        `${FAINT} 6px 6px 0px 0px`,
        `${FAINT} 0px 0px 0px 100vmax`,
        'rgba(0, 0, 0, 0) 0px 0px 0px 0px, 0 0 rgba(0, 0, 0, 0)',
      ]) {
        expect(shadow(same)).toBe(same);
      }
      expect(shadow('#fff 0px 0px 0px 30px inset')).toBe(`${WHITE} 0px 0px 0px 30px inset`);
    });

    it('is read fast, however long it is', () => {
      const digits = '1'.repeat(100_000);
      const start = performance.now();
      shadow(`0 0 0 1px ${digits}_ red`);
      shadow(`0 0 0 calc(${'1px + '.repeat(200_000)}1px) red`);
      expect(performance.now() - start).toBeLessThan(2000);
    });

    it('with variables in it', () => {
      const line = 'var(--c--dmbd, var(--c))';
      for (const [before, after = ''] of [
        ['inset 0 0 0 1px '],
        ['0 0 0 calc(1px + var(--w2)) ', '', 'var(--w2--dmbd, var(--w2))'],
        ['0 0 0 max(1px, .0625rem) '],
        ['0 -1px '],
        ['0 0 0 1px ', ' inset'],
      ]) {
        const made = shadow(`${before}var(--c)${after}`)!;
        expect(made.startsWith(before!.split('var')[0]!), made).toBe(true);
        expect(made.endsWith(line + after), made).toBe(true);
      }
      expect(shadow('0 0 0 var(--w) var(--c)')).toBe(`0 0 0 var(--w--dmbd, var(--w)) ${line}`);
      const blurred = '0 0 var(--b--dmbg, var(--b)) var(--c--dmbg, var(--c))';
      expect(shadow('0 0 var(--b) var(--c)')).toBe(blurred);
    });

    it('what it is drawn on counts, like for a border (R47)', () => {
      const shade = 'rgba(0, 0, 0, 0.25) 0px -2px 0px 0px inset';
      expect(shadow(shade, { 'background-color': '#2563eb' })).toBe(shade);
      expect(shadow(shade, { 'background-color': '#fff' })).not.toBe(shade);
      const own = { 'background-color': '#fff', color: '#0969da' };
      const ink = `${literal('#0969da', 'fg')} 0px 0px 0px 1px inset`;
      expect(shadow('#0969da 0px 0px 0px 1px inset', own)).toBe(ink);
      // a shine on a light button is not to be seen, and a shade can be on any button
      const shine = 'rgba(255, 255, 255, 0.25) 0px 1px 0px 0px inset';
      const light = { 'background-color': '#fafbfc' };
      expect(shadow(shine, light)).toBe(shine.replaceAll('255', '18'));
      expect(shadow(shine)).toBe(shine.replaceAll('255', '18'));
      expect(shadow(shine, { 'background-color': '#111' })).toBe(shine);
      expect(shadow(shade)).toBe(shade);
      expect(shadow('rgba(255, 255, 255, 0.1) 0px 0px 0px 1px')).toMatch(/^rgba\(255, 255, 255/);
      // around the box it is on what is around the box
      const ring = `${FAINT} 0px 0px 0px 1px`;
      expect(shadow(ring, { 'background-color': '#111' })).toBe(`${LINE} 0px 0px 0px 1px`);
      const night = { selector: '.a .b', surfaces: { '.a': '#111' } };
      expect(shadow(ring, {}, night)).toBe(ring);
    });
  });

  it('a faint highlight stays, but not in a gradient or a shadow', () => {
    const faint = 'rgba(255, 255, 255, 0.1)';
    expect(mirror({ 'background-color': faint, 'border-top-color': faint })).toEqual({
      ...surface('rgba(255, 255, 255, 0.1)', 'rgba(255, 255, 255, 0.1)'),
      'border-top-color': 'rgba(255, 255, 255, 0.1)',
    });
    expect(mirror({ 'box-shadow': `0 0 2px ${faint}` })).toEqual({
      'box-shadow': '0 0 2px rgba(18, 18, 18, 0.1)',
    });
    const [image] = Object.values(mirror({ 'background-image': `linear-gradient(${faint}, red)` }));
    expect(image).toContain(literal('#fff', 'fg').replace(/\)$/, '').slice(4));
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
      ...surface(
        `var(--b--dmbgc, var(--b--dmbg, ${css('bg', 'var(--b)')}))`,
        `var(--b--dmfg, ${css('fg', 'var(--b)')})`,
      ),
      'background-image': 'var(--b--dmbgi, var(--b--dmbg, var(--b)))',
    });
  });

  it('background: a gradient layer, a colour', () => {
    expect(
      mirror(back, { shorthands: { background: 'linear-gradient(var(--a), #fff), #fff' } }),
    ).toEqual({
      ...WHITE_SURFACE,
      'background-image': `linear-gradient(var(--a--dmbg, var(--a)), ${WHITE}), none`,
    });
  });

  it('background: an image we know nothing about stays (R22)', () => {
    expect(mirror(back, { shorthands: { background: 'var(--img) no-repeat' } })).toEqual({
      ...surface(
        `var(--img--dmbg, ${css('bg', 'var(--img)')})`,
        `var(--img--dmfg, ${css('fg', 'var(--img)')})`,
      ),
      'background-image': 'var(--img--dmbgi, var(--img--dmbg, var(--img)))',
    });
    for (const background of [
      'linear-gradient(red, blue), var(--img) 0 0',
      'var(--color) var(--img) no-repeat',
    ]) {
      expect(mirror(back, { shorthands: { background } })).not.toHaveProperty('background-image');
    }
  });

  it('background: a picture is written too, because it can be replaced', () => {
    const shorthands = { background: 'url(a.png) var(--position)' };
    expect(mirror(back, { shorthands })).toHaveProperty('background-image', 'url(a.png)');
  });

  it('a word is the colour of a shorthand like any other', () => {
    expect(
      mirror(back, { shorthands: { background: 'transparent var(--icon) center/1em' } }),
    ).toEqual({
      'background-color': 'transparent',
      'background-image': 'var(--icon--dmbgi, var(--icon--dmbg, var(--icon)))',
    });
    expect(mirror(box(), { shorthands: { border: 'var(--w) solid transparent' } })).toEqual(
      box('transparent'),
    );
    expect(mirror(box(), { shorthands: { border: 'var(--w) solid currentcolor' } })).toEqual(
      box('currentcolor'),
    );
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
    ['var(--clear-color) var(--ring-style) var(--ring-width)', '--clear-color'],
    ['var(--color-line-width) solid var(--color-line)', '--color-line'],
    ['var(--a) var(--b) var(--c)', '--c'],
    ['var(--size) var(--line-style)', '--line-style'],
  ])('one of many variables is the colour, border: %s (R21)', (border, name) => {
    expect(mirror(box(), { shorthands: { border } })).toEqual(box(bd(name)));
  });

  it.each([
    ['var(--a) var(--b) no-repeat', '--a'],
    ['var(--hero-image) var(--a) var(--hero-position)', '--a'],
    ['var(--a) var(--b-color)', '--b-color'],
  ])('one of many variables is the colour, background: %s (R21)', (background, name) => {
    const made = mirror({ 'background-color': '' }, { shorthands: { background } });
    expect(made['background-color']).toContain(`var(${name}--dmbg, `);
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
    expect(ctx.stats).toMatchObject({ lost: 0 });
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
    expect(ctx.stats).toMatchObject({ lost: 2 });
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

describe('what is known about the names of variables', () => {
  /** So many other declarations that the memo of values starts again. */
  const fill = (ctx: BlockContext) => {
    for (let i = 0; i < 20_100; i++) mirror({ width: '1px', '--n': `${i}px` }, { ctx });
  };

  it('is not lost with the values that a large sheet has had', () => {
    const ctx = context();
    mirror({ '--a': '#fff' }, { ctx });
    fill(ctx);
    expect(mirror({ '--a': '' }, { ctx })).toEqual({
      '--a--dmbg': '',
      '--a--dmfg': '',
      '--a--dmbd': '',
    });
  });

  it('tells which text would be another one when more is known', () => {
    let levels = new Map<string, number>();
    const ctx = context({ declared: (name, level) => levels.set(name, level) });
    mirror({ '--a': '#fff', '--b': '4px', '--c': 'url(a.png) #fff' }, { ctx });
    expect([...levels]).toEqual([
      ['--a', 1],
      ['--b', 0],
      ['--c', 2],
    ]);
    mirror({ '--b': '#fff' }, { ctx });
    expect(ctx.memo.names.get('--b'), 'more than the first one knew').toBe(1);
    // another sheet, with the same memo
    levels = new Map();
    mirror({ '--b': '4px' }, { ctx });
    expect([...levels]).toEqual([['--b', 1]]);
  });
});
