import { describe, expect, it } from 'vitest';
import {
  absolutizer,
  cssString,
  cssUnescape,
  declList,
  escapeIdent,
  isColorToken,
  isImageToken,
  isOurs,
  isVarToken,
  matchParen,
  splitTop,
  stripComments,
  tidy,
  topComma,
  urlArgument,
  varName,
} from '../../../src/core/rewrite/tokens.ts';

describe('matchParen', () => {
  it.each([
    ['f(a)', 1, 3],
    ['f(a(b)c)d', 1, 7],
    ['f(")")', 1, 5],
    ["f('(')", 1, 5],
    ['f(\\))', 1, 4],
    ['f("a\\")")', 1, 8],
    ['f(a', 1, 3],
  ])('%s', (text, open, close) => expect(matchParen(text, open)).toBe(close));
});

describe('splitTop', () => {
  it.each([
    ['a, b', ',', ['a', 'b']],
    ['f(a, b), "c, d", e\\,f', ',', ['f(a, b)', '"c, d"', 'e\\,f']],
    ['1px  solid\n var(--c, #fff)', ' ', ['1px', 'solid', 'var(--c, #fff)']],
    ['a\\ b c', ' ', ['a\\ b', 'c']],
    ['.sm\\:w-1\\/2:hover, .b', ',', ['.sm\\:w-1\\/2:hover', '.b']],
    ['a\\ , b', ',', ['a\\ ', 'b']],
    ['', ',', []],
    [' , ', ',', []],
  ] as const)('%j at %j', (text, separator, parts) =>
    expect(splitTop(text, separator)).toEqual(parts),
  );
});

describe('small helpers', () => {
  it('tidy keeps an escaped space at the end whole', () => {
    expect(tidy('  #fff ')).toBe('#fff');
    expect(tidy('#fff \\ ')).toBe('#fff \\ ');
    expect(tidy('a\\\\ ')).toBe('a\\\\');
  });

  it('topComma skips strings and brackets', () => {
    expect(topComma('--a, b')).toBe(3);
    expect(topComma('--a')).toBe(-1);
    expect(topComma('") } , " , x')).toBe(9);
    expect(topComma('f(a, b), c')).toBe(7);
    expect(topComma('[a, b] {c, d} e')).toBe(-1);
  });

  it('strips comments but not what only looks like one', () => {
    expect(stripComments('a/* x */b')).toBe('a b');
    expect(stripComments('"/* x */" /* open')).toBe('"/* x */"  ');
    expect(stripComments('url(a/*b*/c) /**/d')).toBe('url(a/*b*/c)  d');
    expect(stripComments('url( "a/*b*/" /* x */)')).toBe('url( "a/*b*/"  )');
    expect(stripComments('\\/* x')).toBe('\\/* x');
  });

  it('splits a declaration list only between declarations', () => {
    expect(declList('color: red; --a: "x;y"; --b: {c:d;e:f}; --c: [;]')).toEqual([
      'color: red',
      '--a: "x;y"',
      '--b: {c:d;e:f}',
      '--c: [;]',
    ]);
    expect(declList('--a: 1/* ; */2; b: c')).toEqual(['--a: 1/* ; */2', 'b: c']);
    expect(declList('')).toEqual([]);
  });
});

describe('var()', () => {
  it('finds the name before the first top level comma', () => {
    expect(varName('var(--a)')).toBe('--a');
    expect(varName('var( --a , #fff )')).toBe('--a');
    expect(varName('var(--é\\:b, x)')).toBe('--é\\:b');
    expect(varName('var(--\\31 0)')).toBe('--\\31 0');
  });

  it('has no name when the text is not one', () => {
    for (const text of ['var(a)', 'var(--)', 'var(") } , " , x)', 'var(--a b)', 'var(--a;)']) {
      expect(varName(text)).toBe('');
    }
  });

  it('reads a name full of escapes in linear time', () => {
    const start = performance.now();
    expect(varName(`var(--${'\\aaaaaa'.repeat(5000)}\r\nb!)`)).toBe('');
    expect(performance.now() - start).toBeLessThan(200);
  });

  it('knows a whole var() token', () => {
    expect(isVarToken('var(--a)')).toBe(true);
    expect(isVarToken('VAR(--a, f(x))')).toBe(true);
    expect(isVarToken('var(--a) x')).toBe(false);
    expect(isVarToken('var(--a')).toBe(false);
    expect(isVarToken('color(x)')).toBe(false);
  });

  it('tells our names from the names of a page', () => {
    for (const name of ['--x--dmbg', '--x--dmfg', '--x--dmbdc', '--dm--g', '--dm--clip']) {
      expect(isOurs(name)).toBe(true);
    }
    for (const name of ['--dm-text', '--dm-bg', '--dmbg', '--x--dm', '--x--dmbgx', '--admin']) {
      expect(isOurs(name)).toBe(false);
    }
  });
});

describe('token kinds', () => {
  it('colours', () => {
    for (const t of ['#fff', 'red', 'RGB(1 2 3)', 'color-mix(in srgb, red, blue)', 'lab(1 2 3)']) {
      expect(isColorToken(t)).toBe(true);
    }
    for (const t of ['transparent', 'currentColor', 'ButtonFace']) {
      expect(isColorToken(t)).toBe(true);
    }
    for (const t of ['#ff', 'none', 'inherit', 'solid', 'var(--a)', '1px', 'calc(1px)']) {
      expect(isColorToken(t)).toBe(false);
    }
  });

  it('images', () => {
    for (const t of [
      'url(a)',
      'linear-gradient(red, blue)',
      'repeating-conic-gradient(red, blue)',
    ]) {
      expect(isImageToken(t)).toBe(true);
    }
    expect(isImageToken('var(--a)')).toBe(false);
  });
});

describe('writing text', () => {
  it('escapes every control character, quotes and backslashes in a string', () => {
    for (let code = 0; code < 32; code++) {
      expect(cssString(String.fromCharCode(code))).toBe(`"\\${code.toString(16)} "`);
    }
    expect(cssString('\x7f')).toBe('"\\7f "');
    expect(cssString('a"b\\c\'')).toBe('"a\\"b\\\\c\'"');
    expect(cssUnescape(cssString('a\f"\\\nb').slice(1, -1))).toBe('a\f"\\\nb');
  });

  it('escapes names like CSS.escape()', () => {
    expect(escapeIdent('--a-B_9')).toBe('--a-B_9');
    expect(escapeIdent('--e;x}y')).toBe('--e\\;x\\}y');
    expect(escapeIdent('--a b')).toBe('--a\\ b');
    expect(escapeIdent('1a')).toBe('\\31 a');
    expect(escapeIdent('-1a')).toBe('-\\31 a');
    expect(escapeIdent('-')).toBe('\\-');
    expect(escapeIdent('--1')).toBe('--1');
    expect(escapeIdent('a\0b\x01')).toBe('a\ufffdb\\1 ');
    expect(escapeIdent('zażółć')).toBe('zażółć');
    expect(escapeIdent('a`{~')).toBe('a\\`\\{\\~');
  });
});

describe('url()', () => {
  it.each([
    ['url(a.png)', 'a.png'],
    ['url( "a.png" )', 'a.png'],
    ["url('a\\') b')", "a') b"],
    ['url(im\\61 ge.png)', 'image.png'],
    ['url("")', ''],
    ['url(a b)', null],
    ['url("a" format)', null],
  ])('argument of %s', (token, argument) => expect(urlArgument(token)).toBe(argument));

  it('is made absolute and written back as a string', () => {
    const absolute = absolutizer('https://a.example/css/x.css');
    expect(absolute('url(../i.png)')).toBe('url("https://a.example/i.png")');
    expect(absolute("url('?a\\') b')")).toBe('url("https://a.example/css/x.css?a%27)%20b")');
    expect(absolute('url(im\\61 ge.png)')).toBe('url("https://a.example/css/image.png")');
    for (const token of ['url(#id)', 'url("data:image/png;base64,AAAA")', 'url("")', 'url(a b)']) {
      expect(absolute(token)).toBe(token);
    }
    expect(absolutizer('about:blank')('url(a.png)')).toBe('url(a.png)');
  });
});
