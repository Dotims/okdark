import { describe, expect, it } from 'vitest';
import { parseColor } from '../../../src/core/color/parse.ts';
import { isCode, isFlag, type Sides, spans } from '../../../src/core/rewrite/shapes.ts';

const shape = (name: string, attributes: Record<string, string>) => ({
  name,
  get: (attribute: string) => attributes[attribute] ?? null,
});
const path = (d: string) => shape('path', { d });
const BOX: Sides = [640, 480];

describe('spans', () => {
  it.each([
    [path('M0 0h640v480H0z'), 2],
    [path('M640 480H0V0h640z'), 2],
    [path('M0,0 L640,0 L640,480 L0,480 Z'), 2],
    [path('M0 160h640v160H0z'), 1],
    [path('M426.7 0H640v480H426.7z'), 1],
    [path('M10 10h40v40H10z'), 0],
    [path('M0 0h640v480H0zM10 10h4v4z'), 0],
    [path('M0 0c640 0 640 480 0 480z'), 0],
    [path(''), 0],
    [shape('rect', { width: '640', height: '480' }), 2],
    [shape('rect', { width: '100%', height: '100%' }), 2],
    [shape('rect', { x: '0', y: '240', width: '640px', height: '240' }), 1],
    [shape('rect', { width: 'auto', height: '480' }), 1],
    [shape('circle', { r: '640' }), 0],
  ])('%#', (item, directions) => expect(spans(item, BOX)).toBe(directions));

  it('of a drawing without a size only 100% is the whole', () => {
    const nothing: Sides = [NaN, NaN];
    expect(spans(shape('rect', { width: '100%', height: '100%' }), nothing)).toBe(2);
    expect(spans(shape('rect', { width: '900', height: '50%' }), nothing)).toBe(0);
  });
});

describe('isCode', () => {
  const times = <T>(n: number, make: (i: number) => T) =>
    Array.from({ length: n }, (_, i) => make(i));
  const steps = (n: number, make: (i: number) => string) => path(times(n, make).join(''));

  it('knows how libraries draw a code', () => {
    expect(isCode([steps(60, (i) => `M${i} ${i}h1v1H${i}z`)])).toBe(true);
    expect(isCode([steps(60, (i) => `M${i} 4.5h7m1 0h1`)])).toBe(true);
    expect(isCode(times(30, (i) => shape('rect', { x: `${i}`, width: '1', height: '90' })))).toBe(
      true,
    );
    expect(isCode(times(30, (i) => shape('use', { x: `${i}` })))).toBe(true);
  });

  it('is not fooled by icons and charts', () => {
    expect(isCode([path('M3 9h14v2H3zM9 3h2v14H9z')])).toBe(false);
    expect(isCode([steps(80, (i) => `${i ? 'L' : 'M'}${i} ${i * 7}`)])).toBe(false);
    expect(isCode(times(30, (i) => shape('rect', { x: `${i}`, height: `${i}` })))).toBe(false);
    expect(isCode([steps(60, (i) => `M${i} 0c1 1 2 2 3 3z`)])).toBe(false);
    // boxes of one height, but only a few of each kind
    const mixed = times(40, (i) => shape(i % 2 ? 'rect' : 'use', { height: '9' }));
    expect(isCode(mixed)).toBe(false);
  });
});

describe('isFlag', () => {
  const of = (sides: Sides, colors: string[], stripe = true) =>
    isFlag(
      sides,
      colors.map((text) => parseColor(text)!),
      () => stripe,
    );

  it('needs the proportions, a hue, a second colour and a stripe', () => {
    expect(of([640, 480], ['#fff', '#000091', '#e1000f'])).toBe(true);
    expect(of([38, 24], ['#fff', '#142688'])).toBe(true);
    expect(of([24, 24], ['#fff', '#142688'])).toBe(false);
    expect(of([1200, 60], ['#fff', '#142688'])).toBe(false);
    expect(of([640, 480], ['#fff', '#222'])).toBe(false);
    expect(of([640, 480], ['#e1000f'])).toBe(false);
    expect(of([640, 480], ['#fff', '#e1000f'], false)).toBe(false);
  });
});
