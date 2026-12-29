import { KEEP, parseColor } from '../core/color/parse.ts';
import { legacyColor } from '../core/color/legacy.ts';
import type { Role } from '../core/color/roles.ts';
import {
  BLEND,
  type BlockContext,
  declarationsFor,
  mirrorBlock,
} from '../core/rewrite/declarations.ts';
import { FILTER_HELPERS, OWN_FILTER } from '../core/rewrite/filters.ts';
import { MASK_HELPERS } from '../core/rewrite/masks.ts';
import { HELPERS, PAINTS } from '../core/rewrite/paints.ts';
import { cssString, isColorToken, isVarToken } from '../core/rewrite/tokens.ts';
import type { StyleBlock } from '../core/rewrite/types.ts';

/** First of our sheets in a document (docs/REWRITE-RULES.md section 10). */
export const BASE = `:root{color-scheme:dark!important}
${['--dm--clip', '--dm--g', BLEND, ...FILTER_HELPERS, ...MASK_HELPERS, ...HELPERS].map((name) => `@property ${name}{syntax:'*';inherits:false}`).join('\n')}
:where(:root){fill:currentColor}
:where(img){${BLEND}:normal}
:where(img,video,canvas){${OWN_FILTER}:}`;

/** A longer text is known by its start and its end, and what is longer in it stays as it is. */
const MAX_STYLE = 2000;
const END = 400;
const TRACKED =
  /color|background|border|outline|fill|stroke|shadow|mask|blend|invert|brightness|--/i;

// CSS text cannot hold U+0000 or half a surrogate pair: no selector matches such a value
const isSelectable = (value: string) => value.isWellFormed() && !value.includes('\0');

/** Selector of the elements with this value of an attribute, or null when there is none. */
export const attribute = (name: string, value: string) =>
  isSelectable(value) ? `[${name}=${cssString(value)}]` : null;

/** Selector of the elements with this style="" text, or null. */
export function styled(text: string): string | null {
  if (text.length <= MAX_STYLE) return attribute('style', text);
  const [start, end] = [text.slice(0, END), text.slice(-END)];
  if (!isSelectable(start) || !isSelectable(end)) return null;
  return `[style^=${cssString(start)}][style$=${cssString(end)}]`;
}

/** Can this style="" text need a rule of ours? */
export const isTrackedStyle = (text: string) => TRACKED.test(text) && styled(text) !== null;

/**
 * Templates of the declarations for a style="", as one text. What stays as it is needs no rule: an
 * inline declaration is stronger than our sheets. `all`: with these too.
 */
export function inlineDeclarations(style: StyleBlock, ctx: BlockContext, all = false): string {
  const isNew = (text: string) => {
    const colon = text.indexOf(':');
    const value = text.slice(colon + 1);
    // a switch of ours can be empty
    return !value || style.getPropertyValue(text.slice(0, colon)) !== value;
  };
  return mirrorBlock(style, { ...ctx, isInline: true })
    .filter((text) => text.length <= MAX_STYLE && (all || isNew(text)))
    .map((text) => (text.endsWith('!important') ? text : `${text}!important`))
    .join(';');
}

/** Template of the rule for all elements with such a style="" (R41). */
export const inlineRule = (selector: string, declarations: string, ctx: BlockContext) =>
  // zero specificity: a mirrored page rule with !important still beats the inline style
  ctx.gate.wrap('', `:where(${selector})`, declarations);

export type Parts = {
  /** The declarations that each part gives alone. */
  sum: string;
  /** For every text with these parts, whatever else is in it. Null: there is none. */
  selector: string | null;
};

/** The parts of a style="" text that need declarations of ours. `read`: the parser. */
export function partsOf(text: string, read: (css: string) => StyleBlock, ctx: BlockContext): Parts {
  const parts = text.split(';');
  const last = parts.length - 1;
  const sum: string[] = [];
  const selectors = parts.map((part, i) => {
    const own = TRACKED.test(part) ? inlineDeclarations(read(part), ctx) : '';
    if (!own) return '';
    sum.push(own);
    const how = i === 0 ? '^' : i === last ? '$' : '*';
    return attribute(`style${how}`, `${i ? ';' : ''}${part}${i < last ? ';' : ''}`);
  });
  const selector = selectors.join('');
  const isUsable = last > 0 && !selectors.includes(null) && selector.length <= MAX_STYLE;
  return { sum: sum.join(';'), selector: isUsable ? selector : null };
}

type Presentational = {
  name: string;
  /** Elements on which it counts. */
  owner: string;
  /** What it styles: "@" stands for the selector of the attribute. */
  target: string;
  properties: string[];
  role: Role;
  /** Is its value read the old HTML way? */
  legacy: boolean;
};

const html = (
  name: string,
  owner: string,
  role: Role,
  properties: string[],
  target = owner,
): Presentational => ({
  ...{ name, target, properties, role, legacy: true },
  owner: owner.replace('@', `[${name}]`),
});
const svg = (name: string, target = '@'): Presentational => ({
  ...html(name, '@:is(svg,svg *)', 'fg', [name], target),
  legacy: false,
});

const EDGES = ['top', 'right', 'bottom', 'left'].map((side) => `border-${side}-color`);
/** Presentational attributes of HTML and SVG (R42). */
const PRESENTATIONAL = [
  html('bgcolor', '@', 'bg', ['background-color']),
  html('bordercolor', 'table@', 'bd', EDGES),
  html('text', 'body@', 'fg', ['color']),
  html('link', 'body@', 'fg', ['color'], 'body@ a:link'),
  html('vlink', 'body@', 'fg', ['color'], 'body@ a:visited'),
  html('alink', 'body@', 'fg', ['color'], 'body@ a:active'),
  html('color', 'font@', 'fg', ['color']),
  html('color', 'hr@', 'bd', ['background-color', ...EDGES]),
  svg('color', '@:is(svg,svg *)'),
  // the copy that <use> makes is in no svg, so nothing asks for one
  ...[...PAINTS.keys()].map((name) => svg(name)),
];

export const ATTRIBUTES = [...new Set(PRESENTATIONAL.map(({ name }) => name))];
/** Every element that has a presentational attribute that counts, or a placeholder. */
export const PRESENTED = `${PRESENTATIONAL.map(({ owner }) => owner).join(',')},[placeholder]`;

// the browser's own colour for it is made for a white field, also in a dark one
const PLACEHOLDER = '::placeholder{color:#a8a8a8}';

/** A colour that needs a rule, or null. */
function colorOf(value: string, legacy: boolean): string | null {
  if (legacy) return legacyColor(value);
  const text = value.trim();
  if (KEEP.has(text.toLowerCase())) return null;
  return parseColor(text) || isVarToken(text) || isColorToken(text) ? text : null;
}

/** Calls `add` with key and template for each presentational attribute of an element that is new. */
export function presentedRules(
  element: Element,
  known: { has(key: string): boolean },
  add: (key: string, template: string) => void,
  ctx: BlockContext,
) {
  if (element.hasAttribute('placeholder') && !known.has('')) add('', PLACEHOLDER);
  PRESENTATIONAL.forEach(({ name, owner, properties, role, legacy, target }, i) => {
    const value = element.getAttribute(name);
    if (!value) return;
    const key = `${i} ${value}`;
    if (known.has(key) || !element.matches(owner)) return;
    const where = attribute(name, value);
    const color = where && colorOf(value, legacy);
    let rule = '';
    if (color && (parseColor(color) || ctx.supports(properties[0]!, color))) {
      const texts = properties.flatMap((property) => declarationsFor(property, role, color, ctx));
      // a function: "$" in page text means nothing here
      const selector = `:where(${target.replace('@', () => where)})`;
      if (texts.length) rule = ctx.gate.wrap('', selector, texts.join(';'));
    }
    add(key, rule);
  });
}
