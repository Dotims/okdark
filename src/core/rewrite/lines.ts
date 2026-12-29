import { type Color, KEEP, parseColor } from '../color/parse.ts';
import { oklchToBytes } from '../color/oklch.ts';
import { type Role, short, stays } from '../color/roles.ts';
import type { Line } from './shadows.ts';
import { isVarToken, splitTop, varName } from './tokens.ts';
import type { StyleBlock, StyleOwner } from './types.ts';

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

const isInk = (value: string | null) => !!value && /^currentcolor$/i.test(value);

/** One var() token, an opaque literal or the text colour: a background that is known. */
export function isSurface(value: string): boolean {
  const color = parseColor(value);
  return color ? color[3] >= 0.95 : isVarToken(value) || isInk(value);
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

/** What a block declares that facts are read from: a bit for each group. */
export const SIZE = 1;
export const TURN = 2;
export const INK = 4;

/** What one block says about its own surface and shape. */
export type BlockFacts = {
  /** Own background, when it can be compared with. */
  background: string;
  /** Has a background of its own of any kind: what is below cannot be seen. */
  covered: boolean;
  readonly color: string;
  readonly rotated: boolean;
  readonly thin: boolean;
  surface(own: boolean): string | null;
};

/** `has`: which groups of properties the block declares. The others are not read. */
export function blockFacts(
  style: StyleBlock,
  owner?: StyleOwner,
  index?: () => SurfaceLookup,
  has = SIZE | TURN | INK,
): BlockFacts {
  const read = (property: string) => style.getPropertyValue(property);
  const background = read('background-color');
  const own = !!background && (isInk(background) || !KEEP.has(background.toLowerCase()));
  return {
    background: own && isSurface(background) ? background : '',
    covered: own || (!background && /var\(/i.test(read('background'))),
    get color() {
      return has & INK ? read('color') : '';
    },
    get rotated() {
      if (!(has & TURN)) return false;
      return /(?:^|[^\d.])(?:45|135|225|315)deg/.test(`${read('transform')} ${read('rotate')}`);
    },
    get thin() {
      if (!(has & SIZE)) return false;
      const width = pixels(read('width'));
      const height = pixels(read('height'));
      return (
        (height > 0 && height <= 4) ||
        (width > 0 && width <= 4) ||
        (width > 0 && height > 0 && width <= 12 && height <= 12)
      );
    },
    surface: (own) => (owner && index ? surfaceOf(owner.selectorText, index(), own) : null),
  };
}

/** What the lines and icons of a block are drawn on, or null when it is not known. */
const groundOf = (facts: BlockFacts) =>
  facts.background || (facts.covered ? null : facts.surface(true));

/** Is it drawn on a surface in the colour of the text? */
export const isOnInk = (facts: BlockFacts) => isInk(groundOf(facts));

const SURFACE_NAME = /(?:^|[-_])(?:bg|background|surface|canvas)(?:[-_]|$)/i;

/** Role of a line colour, or null: the line is copied as it is (R47). */
export function lineRole(value: string, facts: BlockFacts, isShape: boolean): Role | null {
  if (KEEP.has(value.toLowerCase())) return 'bd';
  const surface = isShape ? facts.surface(false) : groundOf(facts);
  const named = !isShape && isVarToken(value) && SURFACE_NAME.test(varName(value));
  if (named || sameColour(value, surface)) return 'bg';
  if (!isShape && sameColour(value, facts.color)) return 'fg';
  const ground = surface && parseColor(surface);
  if (ground && stays(ground)) return null;
  return !isShape && !facts.covered && facts.rotated ? 'fg' : 'bd';
}

/**
 * Role of a line that is drawn with a shadow (R28), null: it is copied. `facts`: none for a line in
 * a variable. One along a single side is often a shine or a shade that gives a button its depth.
 */
export function shadowRole({ color, isInset, isRing }: Line, facts?: BlockFacts): Role | null {
  const role = facts ? lineRole(color, facts, !isInset) : 'bd';
  if (role !== 'bd') return role;
  const ground = parseColor((facts && (isInset ? groundOf(facts) : facts.surface(false))) ?? '');
  const mark = parseColor(color);
  // nobody sees a light line on a light ground
  const isShine = !!mark && mark[0] >= (ground?.[0] ?? 0.6);
  const isDepth = isShine ? !!ground || !isRing : !ground && isInset && !isRing;
  return isDepth ? 'bg' : role;
}
