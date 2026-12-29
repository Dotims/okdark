import { describe, expect, it } from 'vitest';
import {
  inlineDeclarations,
  inlineRule,
  isTrackedStyle,
  partsOf,
  styled,
} from '../../../src/engine/attributes.ts';
import { block, context, render } from '../rewrite/helpers.ts';

describe('rules for style="" (R41)', () => {
  const long = `color:#222;${'--space:1px;'.repeat(300)}--art:url("a.svg")`;

  it('a text is known as a whole, a very long one by its start and its end', () => {
    expect(styled('color:red')).toBe('[style="color:red"]');
    expect(styled(long)).toMatch(
      /^\[style\^="color:#222;.{389}"\]\[style\$=".{388}url\(\\"a\.svg\\"\)"\]$/,
    );
  });

  it('no selector for text that CSS cannot hold', () => {
    expect(styled('color:red\0')).toBeNull();
    // a pair of surrogates is cut in two at the end of the start
    const cut = `color:#222;${'x'.repeat(388)}\u{1F600}${'y'.repeat(2000)}`;
    expect(styled(cut)).toBeNull();
    expect(isTrackedStyle(cut)).toBe(false);
    expect(isTrackedStyle(long)).toBe(true);
    expect(isTrackedStyle('width: 4px')).toBe(false);
  });

  it('what is very long in it stays as it is', () => {
    const style = block({
      color: '#222',
      '--a': `linear-gradient(#fff, ${'#eee, '.repeat(900)}#ddd)`,
    });
    const ctx = context();
    const rule = render(inlineRule(styled(long)!, inlineDeclarations(style, ctx), ctx));
    expect(rule).toMatch(/^:where\(\[style\^=.*\]\)\{color:[^;]*!important\}$/);
  });

  it('what stays as it is needs no rule: an inline declaration is stronger than our sheets', () => {
    const made = (declarations: Record<string, string>) =>
      inlineDeclarations(block(declarations), context());
    expect(made({ 'outline-color': 'currentcolor', 'background-color': 'transparent' })).toBe('');
    expect(made({ color: 'inherit', 'background-image': 'none', 'box-shadow': 'none' })).toBe('');
    expect(made({ color: 'inherit', 'background-color': '#fff' })).not.toMatch(/(^|;)color:/);
    // not its own value: the switch for icons that other rules look at
    expect(made({ 'mask-image': 'none' })).toBe('--dm--mask:initial!important');
    expect(made({ 'mask-image': 'url(a.svg)' })).toBe('--dm--mask:!important');
    expect(made({ 'background-clip': 'text' })).toBe('--dm--clip:!important');
  });
});

describe('one rule for all style="" with the same declarations (R41)', () => {
  /** Enough of a parser for these tests: the last declaration of a property counts. */
  const read = (css: string) => {
    const pairs = css.split(';').flatMap((text) => {
      const [name, ...value] = text.split(':').map((part) => part.trim());
      return name && value.length ? [[name, value.join(':')]] : [];
    });
    return block(Object.fromEntries(pairs));
  };
  /** The selector for the parts, or null when they are together something else than alone. */
  const parts = (text: string, style = read(text)) => {
    const ctx = context();
    const { sum, selector } = partsOf(text, read, ctx);
    return sum === inlineDeclarations(style, ctx) ? selector : null;
  };

  it('names the parts that our declarations come from, with their ends', () => {
    expect(parts('color:#222;opacity:.5')).toBe('[style^="color:#222;"]');
    expect(parts('opacity:.5;color:#222')).toBe('[style$=";color:#222"]');
    expect(parts('opacity: 0.5; color: #222; left: 4px;')).toBe('[style*="; color: #222;"]');
    expect(parts('color: #222; opacity: 0.5; background-color: #fff;')).toBe(
      '[style^="color: #222;"][style*="; background-color: #fff;"]',
    );
  });

  it('leaves out what gives nothing', () => {
    expect(parts('--ground:#fff;--shade:0.07')).toBe('[style^="--ground:#fff;"]');
    expect(parts('border-color: currentcolor; color: #222; opacity: 1;')).toBe(
      '[style*="; color: #222;"]',
    );
  });

  it('is not used where the parts together are something else', () => {
    // one text and nothing beside it
    expect(parts('color:#222')).toBeNull();
    // a thin box is a line
    expect(parts('background-color: #ddd; height: 1px; opacity: 1;')).toBeNull();
    expect(parts('background-color: #ddd; height: 90px; opacity: 1;')).toBe(
      '[style^="background-color: #ddd;"]',
    );
    // an icon that is painted through a mask
    expect(parts('background-color: #222; mask-image: url(a.svg); opacity: 1;')).toBeNull();
    // the second one wins
    expect(parts('color: #222; color: #333; opacity: 1;')).toBeNull();
    expect(parts('background-color: #eee; background-color: transparent;')).toBeNull();
    // cut in the middle of a string
    const quoted = block({ '--a': '"x;color: #222;y"', color: '#333' });
    expect(parts('--a: "x;color: #222;y"; color: #333;', quoted)).toBeNull();
  });
});
