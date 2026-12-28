import { expect, test } from '@playwright/test';
import { applyTo, engineSource, pageUrl } from './engine.ts';

/** A colour on the page: selector, pseudo-element ("svg" for a paint inside the data: image), property. */
type Source = [selector: string, pseudo: '' | '::before' | '::after' | 'svg', prop: string];
type Probe = {
  name: string;
  /** ink: at least 3, or not below the original. shape: at least 1.25. match: at most 1.1. */
  kind: 'ink' | 'shape' | 'match';
  mark: Source;
  behind: Source;
  poor?: true;
};

const PAGE: Source = ['body', '', 'background-color'];
const fill = (selector: string): Source => [selector, '', 'background-color'];

const PROBES: Probe[] = [
  {
    name: 'white tick on blue, rotation in the same block',
    kind: 'ink',
    mark: ['#ant', '::after', 'border-bottom-color'],
    behind: fill('#ant'),
  },
  {
    name: 'white tick on blue, W3Schools pattern',
    kind: 'ink',
    mark: ['#w3', '::after', 'border-bottom-color'],
    behind: fill('#w3'),
  },
  {
    name: 'dark tick on a white box',
    kind: 'ink',
    mark: ['#dk', '::after', 'border-bottom-color'],
    behind: fill('#dk'),
  },
  {
    name: 'black chevron, rotation in another class',
    kind: 'ink',
    mark: ['#chev', '', 'border-bottom-color'],
    behind: PAGE,
  },
  {
    name: 'white chevron on a blue button',
    kind: 'ink',
    mark: ['#chevw', '', 'border-bottom-color'],
    behind: fill('#btn'),
  },
  {
    name: 'switch off: knob on track',
    kind: 'shape',
    mark: ['#sw', '::before', 'background-color'],
    behind: fill('#sw'),
  },
  {
    name: 'switch on: knob on track',
    kind: 'shape',
    mark: ['#swon', '::before', 'background-color'],
    behind: fill('#swon'),
  },
  {
    name: 'radio dot on blue',
    kind: 'shape',
    mark: ['#rd', '::after', 'background-color'],
    behind: fill('#rd'),
  },
  {
    name: 'black tooltip: arrow equals bubble',
    kind: 'match',
    mark: ['#tip', '::after', 'border-top-color'],
    behind: fill('#tip'),
  },
  {
    name: 'grey tooltip: arrow equals bubble',
    kind: 'match',
    mark: ['#tipg', '::after', 'border-top-color'],
    behind: fill('#tipg'),
  },
  {
    name: 'white popover: arrow equals bubble',
    kind: 'match',
    mark: ['#pop', '::after', 'border-top-color'],
    behind: fill('#pop'),
  },
  {
    name: 'dark caret on the page',
    kind: 'ink',
    mark: ['#caret', '', 'border-top-color'],
    behind: PAGE,
  },
  {
    name: 'white caret on a dark bar',
    kind: 'ink',
    mark: ['#caretw', '', 'border-top-color'],
    behind: fill('#nav'),
  },
  {
    name: 'grey triangle (select2 pattern)',
    kind: 'ink',
    mark: ['#s2', '', 'border-top-color'],
    behind: PAGE,
    poor: true,
  },
  {
    name: 'spinner arc on its ring',
    kind: 'shape',
    mark: ['#spin', '', 'border-top-color'],
    behind: ['#spin', '', 'border-right-color'],
  },
  {
    name: 'select arrow (data URI SVG)',
    kind: 'ink',
    mark: ['#sel', 'svg', 'stroke'],
    behind: fill('#sel'),
  },
  {
    name: 'check mark (data URI SVG) on blue',
    kind: 'ink',
    mark: ['#chk', 'svg', 'stroke'],
    behind: fill('#chk'),
  },
  {
    name: 'radio dot (data URI SVG) on blue',
    kind: 'ink',
    mark: ['#rdi', 'svg', 'fill'],
    behind: fill('#rdi'),
  },
  {
    name: 'close icon (data URI SVG)',
    kind: 'ink',
    mark: ['#x', 'svg', 'fill'],
    behind: PAGE,
  },
  {
    name: 'mask icon, colour in the same block',
    kind: 'ink',
    mark: ['#mk', '', 'background-color'],
    behind: PAGE,
  },
  {
    name: 'mask icon, colour in another class',
    kind: 'ink',
    mark: ['#mk2', '', 'background-color'],
    behind: PAGE,
    poor: true,
  },
  {
    name: 'field text on field',
    kind: 'ink',
    mark: ['#fc', '', 'color'],
    behind: fill('#fc'),
  },
  {
    name: 'disabled field text on field',
    kind: 'ink',
    mark: ['#fcd', '', 'color'],
    behind: fill('#fcd'),
  },
];

test.use({ viewport: { width: 900, height: 520 }, colorScheme: 'light' });

/** Runs in the page: the contrast of every mark against what is behind it. */
const measure = (probes: Probe[]) => {
  type Rgba = [r: number, g: number, b: number, a: number];
  const cx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const rgba = (color: string): Rgba => {
    cx.clearRect(0, 0, 1, 1);
    cx.fillStyle = '#000';
    cx.fillStyle = color;
    cx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = cx.getImageData(0, 0, 1, 1).data;
    return [r!, g!, b!, a! / 255];
  };
  const linear = (v: number) =>
    v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
  const luminance = ([r, g, b]: Rgba) =>
    0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  const over = (top: Rgba, under: Rgba): Rgba => {
    const mix = (i: 0 | 1 | 2) => top[i] * top[3] + under[i] * (1 - top[3]);
    return [mix(0), mix(1), mix(2), 1];
  };
  const read = ([selector, pseudo, prop]: Source) => {
    const el = document.querySelector(selector)!;
    if (pseudo !== 'svg') return getComputedStyle(el, pseudo || null).getPropertyValue(prop);
    const image = getComputedStyle(el).backgroundImage;
    const body = /url\("data:image\/svg\+xml[^,]*,([^"]*)"\)/.exec(image)?.[1];
    const svg = body === undefined ? '' : decodeURIComponent(body);
    const paint = new RegExp(`${prop}=['"]([^'"]+)['"]`);
    // the paint of a shape first: the engine can add one to the root, and that is not the mark
    return (paint.exec(svg.replace(/<svg\b[^>]*>/i, '')) ?? paint.exec(svg))?.[1] ?? 'transparent';
  };
  const page = rgba(getComputedStyle(document.body).backgroundColor);
  return probes.map(({ mark, behind }) => {
    const under = over(rgba(read(behind)), page);
    const [a, b] = [luminance(over(rgba(read(mark)), under)), luminance(under)];
    const contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    return { contrast: +contrast.toFixed(2), mark: read(mark) };
  });
};

const isGood = (kind: Probe['kind'], before: number, after: number) =>
  kind === 'match' ? after <= 1.1 : kind === 'shape' ? after >= 1.25 : after >= Math.min(3, before);

test('23 controls drawn with CSS: 21 acceptable, 2 known poor', async ({ page }) => {
  await page.goto(pageUrl('controls.html'));
  const before = await page.evaluate(measure, PROBES);
  const applied = await applyTo(page, 'controls.html', await engineSource());
  const after = await page.evaluate(measure, PROBES);

  const rows = PROBES.map(({ name, kind, poor }, i) => {
    const [was, is] = [before[i]!.contrast, after[i]!.contrast];
    const good = isGood(kind, was, is);
    const text = `${kind.padEnd(5)} ${String(was).padStart(5)} to ${String(is).padStart(5)}  ${good ? 'ok  ' : 'poor'}  ${name}  ${after[i]!.mark}`;
    return { good, asExpected: good === !poor, text };
  });
  console.log(`${rows.filter(({ good }) => good).length} of ${rows.length} acceptable`);
  expect(
    rows.filter(({ asExpected }) => !asExpected).map(({ text }) => text),
    'probes with another verdict than the table of research/README.md',
  ).toEqual([]);
  expect(rows).toHaveLength(23);
  expect(applied.errors).toEqual([]);
});
