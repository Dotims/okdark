import { describe, expect, it } from 'vitest';
import { recolourSvg } from '../../../src/core/rewrite/svg-data.ts';
import { literal, render } from './helpers.ts';

const plain = (svg: string) => `url("data:image/svg+xml,${svg.replaceAll('"', "'")}")`;
/** The decoded SVG of the recoloured token, or null when the token is left alone. */
const run = (token: string) => {
  const out = recolourSvg(token);
  if (out === null) return null;
  const m = /^url\("data:image\/svg\+xml,([^"]*)"\)$/.exec(render(out));
  return decodeURIComponent(m![1]!);
};
const INK = literal('#000', 'fg');
const PALE = literal('#fff', 'fg');
const PLATE = literal('#fff', 'bg');
const box = (inner: string, attributes = "viewBox='0 0 16 16'") =>
  `<svg xmlns='http://www.w3.org/2000/svg' ${attributes}>${inner}</svg>`;

describe('recolourSvg (R45): how the text is found', () => {
  const svg = box("<path fill='#333' d='M0 0h9v9z'/>", "fill='none' viewBox='0 0 16 16'");
  const expected = svg.replace('#333', literal('#333', 'fg'));

  it.each([
    ['plain and quoted', `url("data:image/svg+xml,${svg}")`],
    [
      'percent-encoded and bare',
      `url(data:image/svg+xml,${encodeURIComponent(svg).replaceAll("'", '%27').replaceAll('(', '%28').replaceAll(')', '%29')})`,
    ],
    ['with a charset', `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`],
    ['base64', `url(data:image/svg+xml;base64,${btoa(svg)})`],
    [
      'single quotes',
      `url('data:image/svg+xml,${encodeURIComponent(svg).replaceAll("'", '%27')}')`,
    ],
  ])('%s', (_name, token) => expect(run(token)).toBe(expected));

  it('keeps a stray % and text outside ASCII', () => {
    const text = box("<text fill='#333'>100% żółć</text>", "fill='none'");
    expect(run(`url("data:image/svg+xml,${text}")`)).toContain('100% żółć');
    const bytes = String.fromCharCode(...new TextEncoder().encode(text));
    expect(run(`url("data:image/svg+xml;base64,${btoa(bytes)}")`)).toContain('100% żółć');
  });

  it.each([
    ['a PNG', 'url("data:image/png;base64,AAAA")'],
    ['a file', 'url(icon.svg)'],
    ['no svg tag', 'url("data:image/svg+xml,hello")'],
    ['broken percent text', 'url("data:image/svg+xml,%ff<svg fill=\'red\'>")'],
    ['broken base64', 'url("data:image/svg+xml;base64,@@@")'],
    ['half a surrogate pair', `url("data:image/svg+xml,<svg fill='red'>\ud800</svg>")`],
    ['a control character', `url("data:image/svg+xml,<svg fill='red'>\x01Db\x02\x03</svg>")`],
    ['a token over the limit', plain(box(`<path fill='red' d='${'M0 0'.repeat(4096)}'/>`))],
    ['nothing to change', plain(box("<path fill='none'/>", "fill='none'"))],
  ])('leaves alone: %s', (_name, token) => expect(recolourSvg(token)).toBeNull());
});

describe('recolourSvg (R45): paints', () => {
  it('attributes, styles, names, functions and currentColor are ink', () => {
    const svg = box(
      "<path fill='maroon' stroke='currentColor' style='stroke: rgb(1,2,3); fill:none'/>",
      "fill='none'",
    );
    expect(run(plain(svg))).toBe(
      box(
        `<path fill='${literal('maroon', 'fg')}' stroke='${INK}' style='stroke: ${literal('rgb(1,2,3)', 'fg')}; fill:none'/>`,
        "fill='none'",
      ),
    );
  });

  it('shapes without any paint are black: the root gets a light fill', () => {
    expect(run(plain(box("<path d='M0 0h9v9z'/>")))).toContain(`<svg fill="${INK}" xmlns`);
    expect(run(plain(box("<path d='M0 0h9v9z'/>", "fill='none'")))).toBeNull();
  });

  it('more than 3 colours is a picture', () => {
    const paths = (n: number) =>
      ['#111', '#222', '#333', '#444']
        .slice(0, n)
        .map((c) => `<path fill='${c}'/>`)
        .join('');
    expect(run(plain(box(paths(3))))).not.toBeNull();
    expect(run(plain(box(paths(4))))).toBeNull();
    // the same colour in two spellings is one colour
    expect(run(plain(box(`${paths(3)}<path fill='#111111'/>`)))).not.toBeNull();
  });

  it('a flag stays, and so does a code to scan', () => {
    const flag =
      "<path fill='#fff' d='M0 0h640v480H0z'/><path fill='#000091' d='M0 0h213v480H0z'/>";
    expect(run(plain(box(flag, "viewBox='0 0 640 480'")))).toBeNull();
    expect(run(plain(box(flag, "width='640' height='480'")))).toBeNull();
    expect(run(plain(box(flag)))).not.toBeNull();
    const steps = Array.from({ length: 50 }, (_, i) => `M${i % 25} ${i >> 1}h1v1H${i % 25}z`);
    const code = `<path fill='#fff' d='M0 0h25v25H0z'/><path d='${steps.join('')}'/>`;
    expect(run(plain(box(code, "viewBox='0 0 25 25'")))).toBeNull();
    const unseen = code.replace('#fff', 'none');
    expect(run(plain(box(unseen, "viewBox='0 0 25 25'")))).not.toBeNull();
  });

  it.each([
    ['0 0 48 16', true],
    ['0 0 49 16', false],
    ['0 0 16 48', true],
    ['0 0 16 49', false],
  ])('a viewBox of %s is an icon: %s', (viewBox, icon) => {
    const svg = box("<path fill='#000'/>", `viewBox='${viewBox}'`);
    expect(run(plain(svg)) !== null).toBe(icon);
  });
});

describe('recolourSvg (R45): inner contrast and masks', () => {
  it('a white tick alone stays white', () => {
    expect(run(plain(box("<path stroke='#fff'/>", "fill='none'")))).toContain(`'${PALE}'`);
  });

  it('a dark badge with a white glyph: the badge turns light, the glyph dark', () => {
    const out = run(plain(box("<circle fill='#111'/><path fill='#fff'/>")))!;
    expect(out).toContain(`<circle fill='${literal('#111', 'fg')}'/>`);
    expect(out).toContain(`<path fill='${PLATE}'/>`);
  });

  it('a white plate with a glyph that names no paint: plate dark, glyph light', () => {
    const out = run(plain(box("<rect fill='#fff'/><path d='M0 0h9v9z'/>")))!;
    expect(out).toContain(`<rect fill='${PLATE}'/>`);
    expect(out).toContain(`<svg fill="${INK}"`);
  });

  it('a logo keeps its vivid colour and its white, an icon in one colour is ink', () => {
    const badge = box("<circle fill='#0d6efd'/><path fill='#fff'/>", "fill='none'");
    expect(run(plain(badge))).toBe(badge.replace('#fff', PALE));
    const word = run(plain(box("<circle fill='red'/><path fill='#282828'/>", "fill='none'")))!;
    expect(word).toContain("<circle fill='red'/>");
    expect(word).toContain(`<path fill='${literal('#282828', 'fg')}'/>`);
    const alone = run(plain(box("<circle fill='#0d6efd'/>", "fill='none'")))!;
    expect(alone).toContain(`<circle fill='${literal('#0d6efd', 'fg')}'/>`);
  });

  it('a white tick on a surface in the colour of the text turns dark', () => {
    const out = recolourSvg(plain(box("<path fill='white'/>", "fill='none'")), { onInk: true })!;
    expect(decodeURIComponent(render(out))).toContain(`fill='${literal('white', 'bg')}'`);
  });

  it('a translucent dark paint does not flip the glyph', () => {
    const out = run(plain(box("<circle fill='rgba(0,0,0,.3)'/><path fill='#fff'/>")))!;
    expect(out).toContain(`<path fill='${PALE}'/>`);
  });

  it('a group with a fill, or a style element, hides what is black by default', () => {
    for (const extra of ["<g fill='#fff'></g>", '<style>.a{}</style>']) {
      const out = run(plain(box(`${extra}<rect fill='#fff'/><path d='M0 0h9v9z'/>`)))!;
      expect(out).toContain(`<rect fill='${PALE}'/>`);
    }
  });

  it('paints inside a mask stay, and the root gets no fill', () => {
    const mask = "<mask id='m'><rect fill='#fff'/><path fill='#000'/></mask>";
    const out = run(plain(box(`${mask}<path fill='#333' mask='url(%23m)'/>`)))!;
    expect(out).toContain(mask);
    expect(out).toContain(`<path fill='${literal('#333', 'fg')}'`);
    expect(out).not.toContain('<svg fill');
  });
});
