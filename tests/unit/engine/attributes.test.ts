import { describe, expect, it } from 'vitest';
import { inlineRule, isTrackedStyle, styled } from '../../../src/engine/attributes.ts';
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
    const rule = render(inlineRule(long, style, context()));
    expect(rule).toMatch(/^:where\(\[style\^=.*\]\)\{color:[^;]*!important\}$/);
  });
});
