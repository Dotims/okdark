import { describe, expect, it, vi } from 'vitest';
import { makeGate, sure } from '../../../src/core/rewrite/gate.ts';

describe('sure', () => {
  it.each([
    'color:red',
    '.sm\\:w-1\\/2:hover',
    '.\\32xl\\:grid',
    '[data-x="a\\"b"]',
    'url(data:image/png;base64,AAAA)',
    'url( "a b)" )',
    '(width <= 48rem)',
    'a > b + c ~ d, *',
    'var(--x, [a (b) c])',
    '"\\a "',
    '\u00a0\ufffd',
    '',
  ])('answers yes: %j', (text) => expect(sure(text)).toBe(true));

  // the fixed rows of research/spike/fuzz-gate.mjs that end open or can be read in two ways
  it.each([
    '<!--url(/*)"*/)',
    '<!--\\75rl(/*)"*/)',
    '\\75\r\nrl(/*)"*/)',
    '#url({)',
    '\0URL(/*/)1',
    '@media',
    '-->@media',
    '<!--@media',
    'a\\',
    'a\\\\\\',
    'x var(--kb)}k{}/*',
    'x;color:is(a)',
    'x;color:red',
    'is(a) zz{color:red}',
    'url(a"b)c"d)',
    '\\75 rl(a"b)c"d)',
    '"a\fb"',
    '"a\\"',
    '(a]',
    '/*/',
  ])('does not decide: %j', (text) => expect(sure(text)).toBe(false));

  it.each([
    ['an open string', '"abc'],
    ['an open bracket', 'a(b'],
    ['a stray closer', 'a)b'],
    ['a string over a line end', '"a\nb"'],
    ['an escaped line end', '\\\n'],
    ['65 open brackets', '('.repeat(65) + ')'.repeat(65)],
    ['a mark of our slots', 'a\x01b'],
    ['a mark inside a string', '"a\x02b"'],
    ['an escaped mark', '\\\x03'],
  ])('does not decide %s', (_name, text) => expect(sure(text)).toBe(false));

  it('takes 64 open brackets', () => {
    expect(sure('('.repeat(64) + ')'.repeat(64))).toBe(true);
  });
});

describe('makeGate', () => {
  const strict = () => makeGate(() => false);

  it('asks the judge only when sure() does not decide', () => {
    const judge = vi.fn(() => true);
    const gate = makeGate(judge);
    expect(gate.closed('red', true)).toBe(true);
    expect(judge).not.toHaveBeenCalled();
    expect(gate.closed('a{b}', false)).toBe(true);
    expect(judge).toHaveBeenCalledWith('a{b}', false);
    expect(gate.asked).toBe(1);
  });

  it('refuses without a question what no answer can make safe', () => {
    const judge = vi.fn(() => true);
    const gate = makeGate(judge);
    for (const text of ['a\\', 'a\\\\\\', 'a\x01', '{\x02}']) {
      expect(gate.closed(text, false)).toBe(false);
    }
    expect(judge).not.toHaveBeenCalled();
    expect(gate.asked).toBe(0);
  });

  it('fits: a selector must not begin an at-rule or a declaration', () => {
    const gate = makeGate(() => true);
    for (const text of ['-x', ' \\2d-x:y', '/**/--x:y', '@media x', ' --x:hover']) {
      expect(gate.fits('', text)).toBe(false);
    }
    expect(gate.fits('@container ', '--x (width > 1px)')).toBe(true);
    expect(gate.fits('', 'a;b')).toBe(true);
    expect(gate.fits('', 'a;@b')).toBe(false);
    expect(gate.fits('@media ', 'a;@b')).toBe(true);
  });

  it('wrap writes the whole block or nothing, and counts', () => {
    const gate = strict();
    expect(gate.wrap('', '.a', 'color:red')).toBe('.a{color:red}');
    expect(gate.wrap('@media ', '(width > 1px)', '.a{}')).toBe('@media (width > 1px){.a{}}');
    expect(gate.unclosed).toBe(0);
    expect(gate.wrap('', '.a}', 'color:red')).toBe('');
    expect(gate.unclosed).toBe(1);
  });

  it('whole takes our own !important apart and is strict for regular properties', () => {
    const judge = vi.fn((_text: string, _strict: boolean) => true);
    const gate = makeGate(judge);
    expect(gate.whole('color:red!important')).toBe(true);
    expect(judge).not.toHaveBeenCalled();
    gate.whole('color:{}!important');
    gate.whole('--x:{}!important');
    expect(judge.mock.calls).toEqual([
      ['color:{}', true],
      ['--x:{}', false],
    ]);
  });
});
