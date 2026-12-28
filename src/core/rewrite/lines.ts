import { type Color, KEEP, parseColor } from '../color/parse.ts';
import { oklchToBytes } from '../color/oklch.ts';
import { type Role, short, stays } from '../color/roles.ts';
import { isVarToken, splitTop, varName } from './tokens.ts';
import type { Stats, StyleBlock } from './types.ts';

// What a line is drawn on decides its role (docs/REWRITE-RULES.md section 16).

/** Selector text to the literal or var() background that one style sheet gives it (R48). */
export type SurfaceIndex = Map<string, string>;
/** The part of it that a line decision uses. */
export type SurfaceLookup = {
  readonly size: number;
  get(selector: string): string | undefined;
};

/** Equal for two colours with the same bytes and the same alpha. */
export const sameKey = (c: Color) => `${oklchToBytes([c[0], c[1], c[2]])}/${short(c[3])}`;

function sameColour(a: string, b: string | null): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const x = parseColor(a);
  const y = x && parseColor(b);
  return !!y && sameKey(x) === sameKey(y);
}

/** One var() token, or an opaque literal: a background that can be compared with. */
export function isSurface(value: string): boolean {
  const color = parseColor(value);
  return color ? color[3] >= 0.95 : isVarToken(value);
}

/** '.a > .b .c' gives '.a > .b', '.a' gives ''. */
export function cutLastCompound(selector: string): string {
  let depth = 0;
  for (let i = selector.length - 1; i > 0; i--) {
    const c = selector[i]!;
    if (c === ')' || c === ']') depth++;
    else if (c === '(' || c === '[') depth--;
    else if (depth === 0 && /[\s>+~]/.test(c)) return selector.slice(0, i).replace(/[\s>+~]+$/, '');
  }
  return '';
}

const PSEUDO_ELEMENT = /::?(?:before|after)$/i;
const PSEUDO_CLASSES = /(?::[a-z-]+(?:\([^()]*\))?)+$/i;

/**
 * Background of the surface that the elements of a rule sit on, or null when it is not known.
 * `own`: a background that another block gives to the very same selector counts.
 */
export function surfaceOf(selectors: string, index: SurfaceLookup, own: boolean): string | null {
  if (!index.size) return null;
  let found: string | null = null;
  for (const selector of splitTop(selectors, ',')) {
    const get = (s: string) => index.get(s) ?? index.get(s.replace(PSEUDO_CLASSES, ''));
    let hit = own ? index.get(selector) : undefined;
    let rest = selector.replace(PSEUDO_ELEMENT, '');
    if (hit === undefined && rest !== selector) hit = get(rest);
    while (hit === undefined && (rest = cutLastCompound(rest))) hit = get(rest);
    // every selector of the list must agree
    if (hit === undefined || (found !== null && !sameColour(found, hit))) return null;
    found = hit;
  }
  return found;
}

const pixels = (text: string) => {
  const m = /^(\d*\.?\d+)(px|rem)$/.exec(text);
  return m ? parseFloat(m[1]!) * (m[2] === 'rem' ? 16 : 1) : NaN;
};

export type BlockFacts = {
  /** Own background, when it can be compared with. */
  background: string;
  /** Has a background of its own of any kind: what is below cannot be seen. */
  covered: boolean;
  color: string;
  rotated: boolean;
  thin: boolean;
  surface(own: boolean): string | null;
};

/** What one block says about its own surface and shape. */
export function blockFacts(
  style: StyleBlock,
  selectors?: string,
  index?: SurfaceLookup,
): BlockFacts {
  const read = (property: string) => style.getPropertyValue(property);
  const background = read('background-color');
  const has = !!background && !KEEP.has(background.toLowerCase());
  const width = pixels(read('width'));
  const height = pixels(read('height'));
  return {
    background: has && isSurface(background) ? background : '',
    covered: has || (!background && /var\(/i.test(read('background'))),
    color: read('color'),
    rotated: /(?:^|[^\d.])(?:45|135|225|315)deg/.test(`${read('transform')} ${read('rotate')}`),
    thin:
      (height > 0 && height <= 4) ||
      (width > 0 && width <= 4) ||
      (width > 0 && height > 0 && width <= 12 && height <= 12),
    surface: (own) => (selectors && index ? surfaceOf(selectors, index, own) : null),
  };
}

const SURFACE_NAME = /(?:^|[-_])(?:bg|background|surface|canvas)(?:[-_]|$)/i;

/** Role of a line colour, or null: the line is copied as it is (R47). */
export function lineRole(
  value: string,
  facts: BlockFacts,
  isShape: boolean,
  stats: Stats,
): Role | null {
  if (KEEP.has(value.toLowerCase())) return 'bd';
  const surface = isShape
    ? facts.surface(false)
    : facts.background || (facts.covered ? null : facts.surface(true));
  const named = !isShape && isVarToken(value) && SURFACE_NAME.test(varName(value));
  if (named || sameColour(value, surface)) {
    stats.lineBg++;
    return 'bg';
  }
  if (!isShape && sameColour(value, facts.color)) {
    stats.lineFg++;
    return 'fg';
  }
  const ground = surface && parseColor(surface);
  if (ground && stays(ground)) {
    stats.lineKeep++;
    return null;
  }
  if (!isShape && facts.rotated && !facts.covered) {
    stats.lineFg++;
    return 'fg';
  }
  return 'bd';
}
