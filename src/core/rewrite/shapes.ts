import type { Color } from '../color/parse.ts';

// What the shapes of a drawing say about it (docs/REWRITE-RULES.md R43 and R45).

/** A shape of the page, or one read from the text of an SVG file. */
export type Shape = { name: string; get(attribute: string): string | null };
export type Sides = readonly [width: number, height: number];

/** Left, top, right and bottom of a path with one outline of straight lines, or null. */
function boxOf(d: string): number[] | null {
  if (d.length > 100 || !/^\s*m[\s\d.,+\-hvlz]+$/i.test(d)) return null;
  const xs: number[] = [];
  const ys: number[] = [];
  let [x, y] = [0, 0];
  for (const [, command, text] of d.matchAll(/([mhvlz])([^mhvlz]*)/gi)) {
    const numbers = (text!.match(/[+-]?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number);
    const isRelative = command! >= 'a';
    while (numbers.length) {
      if (!/v/i.test(command!)) x = numbers.shift()! + (isRelative ? x : 0);
      if (!/h/i.test(command!)) y = numbers.shift()! + (isRelative ? y : 0);
      xs.push(x);
      ys.push(y);
    }
  }
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** From edge to edge in how many directions: 2 for a plate under everything, 1 for a stripe. */
export function spans({ name, get }: Shape, sides: Sides): number {
  // of unknown size only "100%" is the whole
  const [width, height] = [sides[0] || Infinity, sides[1] || Infinity];
  const length = (attribute: string, whole: number) => {
    const text = get(attribute)?.trim() || '0';
    return text === '100%' ? whole : Number(text.replace(/px$/i, ''));
  };
  let box: number[] | null = null;
  if (name === 'rect') {
    const [x, y] = [length('x', width), length('y', height)];
    box = [x, y, x + length('width', width), y + length('height', height)];
  } else if (name === 'path') box = boxOf(get('d') ?? '');
  if (!box) return 0;
  const [left, top, right, bottom] = box as [number, number, number, number];
  const isWide = left <= 0.02 * width && right >= 0.98 * width;
  const isHigh = top <= 0.02 * height && bottom >= 0.98 * height;
  return +isWide + +isHigh;
}

/** A code to scan, from the paths, rects and uses of a drawing: only boxes, and many of them. */
export function isCode(shapes: Iterable<Shape>): boolean {
  const seen = new Map<string, number>();
  for (const { name, get } of shapes) {
    if (name === 'path') {
      const d = get('d') ?? '';
      if (d.length < 200 || !/^[\smlhvz\d.,+-]+$/i.test(d)) continue;
      if ((d.match(/m/gi)?.length ?? 0) >= 30) return true;
      continue;
    }
    const key = `${name} ${get('height')}`;
    const count = (seen.get(key) ?? 0) + 1;
    if (count === 25) return true;
    seen.set(key, count);
  }
  return false;
}

/** Does it look like a flag or a card: with their proportions, a hue and a plate or stripes? */
export const isFlag = ([width, height]: Sides, colors: Color[], hasStripe: () => boolean) =>
  width >= 1.2 * height &&
  width <= 2.2 * height &&
  colors.length > 1 &&
  colors.some((color) => color[1] >= 0.08) &&
  hasStripe();
