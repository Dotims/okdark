import { describe, expect, it } from 'vitest';
import { literalOut, DEFAULTS } from '../../../src/core/color/roles.ts';
import type { Look } from '../../../src/core/images/look.ts';
import { recolourSvgFile } from '../../../src/core/images/svg.ts';
import { box, draw, letters, type Pixel } from './bitmap.ts';

const CLEAR: Pixel = [0, 0, 0, 0];
const INKED: Look = { kind: 'ink', flips: false };
const PLATED: Look = { kind: 'plate', plate: [255, 255, 255] };
const NOTHING = draw(4, 4, CLEAR);
const svg = (inner: string, attributes = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"${attributes}>${inner}</svg>`;
const run = (text: string, look: Look = INKED, bitmap = NOTHING) =>
  recolourSvgFile(text, bitmap, look, DEFAULTS);
/** Grey of 7 to 1 on the dark ground, #121212. */
const READABLE = 158;
/** The green byte of each colour that is written there. */
const greens = (text: string | null) =>
  [...text!.matchAll(/#[0-9a-f]{2}([0-9a-f]{2})[0-9a-f]{4}/g)].map(([, g]) => parseInt(g!, 16));

describe('recolourSvgFile', () => {
  it('lifts dark paints, and gives one to shapes that have none', () => {
    const [ink] = greens(run(svg('<path fill="#111" d="M0 0h9v9z"/>', ' fill="none"')));
    expect(ink).toBeGreaterThan(READABLE);
    const bare = run(svg('<path d="M0 0h9v9z"/>'))!;
    expect(bare).toMatch(/^<svg fill="#[0-9a-f]{8}" xmlns/);
    expect(greens(bare)[0]).toBeGreaterThan(READABLE);
  });

  it('keeps the alpha of a paint', () => {
    expect(run(svg('<path fill="rgba(0,0,0,.5)"/>', ' fill="none"'))).toMatch(/fill="#\w{6}80"/);
  });

  it('the plate goes dark with the drawing, letters in its colour on a band stay', () => {
    const RED: Pixel = [214, 40, 40];
    const text = svg(
      '<rect width="200" height="80" fill="#fff"/><rect y="40" fill="#d62828"/><path fill="#fff"/><path fill="#111"/>',
      ' fill="none"',
    );
    const bitmap = draw(
      ...([200, 80, [255, 255, 255]] as const),
      [letters(20, 10, 10), [17, 17, 17]],
      [box(0, 40, 200, 80), RED],
      [letters(20, 52, 10), [255, 255, 255]],
    );
    const out = run(text, PLATED, bitmap)!;
    const [plate, ink] = greens(out);
    expect(plate).toBeLessThan(40);
    expect(ink).toBeGreaterThan(READABLE);
    expect(out).toContain('<rect y="40" fill="#d62828"/><path fill="#fff"/>');
  });

  it('a light texture gets the colours of a background', () => {
    const [ground] = greens(run(svg('<rect fill="#fff"/>', ' fill="none"'), { kind: 'surface' }));
    const [, expected] = /rgb\(\d+, (\d+)/.exec(literalOut('#fff', 'bg', DEFAULTS)!)!;
    expect(ground).toBe(Number(expected));
  });

  it.each([
    [
      'it has colours for a dark page',
      svg('<style>@media (prefers-color-scheme: dark) { path { fill: #fff } }</style><path/>'),
    ],
    ['a photo lies in it', svg('<image href="data:image/jpeg;base64,AAAA"/><path/>')],
    ['it is no SVG', '<html><body>404</body></html>'],
    ['it is too large', svg(`<path d="${'M0 0'.repeat(70_000)}"/>`)],
    ['nothing is painted', svg('<path fill="none"/>', ' fill="none"')],
  ])('leaves a file alone when %s', (_name, text) => expect(run(text)).toBeNull());
});
