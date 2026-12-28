import { parseColor } from '../core/color/parse.ts';
import type { Role } from '../core/color/roles.ts';
import { type BlockContext, mirrorBlock } from '../core/rewrite/declarations.ts';
import { cssString } from '../core/rewrite/tokens.ts';
import type { StyleBlock } from '../core/rewrite/types.ts';
import { literalSlot } from '../core/template/slots.ts';

/** First of our sheets in a document (docs/REWRITE-RULES.md section 10). */
export const BASE = `:root{color-scheme:dark!important}
@property --dm--clip{syntax:'*';inherits:false}
@property --dm--g{syntax:'*';inherits:false}
:where(:root){fill:currentColor}`;

const MAX_STYLE = 2000;
const TRACKED = /color|background|border|outline|fill|stroke|shadow|--/i;

// CSS text cannot hold U+0000 or half a surrogate pair: no selector matches such a value
const isSelectable = (value: string) => value.isWellFormed() && !value.includes('\0');

const attribute = (name: string, value: string) => `[${name}=${cssString(value)}]`;

/** Can this style="" text need a rule of ours? */
export const isTrackedStyle = (text: string) =>
  text.length <= MAX_STYLE && TRACKED.test(text) && isSelectable(text);

/** Template of the rule for every element with this exact style="" text (R41), or ''. */
export function inlineRule(text: string, style: StyleBlock, ctx: BlockContext): string {
  const declarations = mirrorBlock(style, ctx).map((declaration) =>
    declaration.endsWith('!important') ? declaration : `${declaration}!important`,
  );
  if (!declarations.length) return '';
  // zero specificity: a mirrored page rule with !important still beats the inline style
  return ctx.gate.wrap('', `:where(${attribute('style', text)})`, declarations.join(';'));
}

type Presentational = {
  name: string;
  /** Where the attribute counts and what it styles: "@" stands for the attribute selector. */
  selector: string;
  property: string;
  role: Role;
};

const SVG = '@:is(svg,svg *)';
/** Presentational attributes of HTML and SVG (R42). */
const PRESENTATIONAL: Presentational[] = [
  { name: 'bgcolor', selector: '@', property: 'background-color', role: 'bg' },
  { name: 'text', selector: 'body@', property: 'color', role: 'fg' },
  { name: 'link', selector: 'body@ a:link', property: 'color', role: 'fg' },
  { name: 'vlink', selector: 'body@ a:visited', property: 'color', role: 'fg' },
  { name: 'alink', selector: 'body@ a:active', property: 'color', role: 'fg' },
  { name: 'color', selector: '@:is(font,svg,svg *)', property: 'color', role: 'fg' },
  { name: 'fill', selector: SVG, property: 'fill', role: 'fg' },
  { name: 'stroke', selector: SVG, property: 'stroke', role: 'fg' },
  { name: 'stop-color', selector: SVG, property: 'stop-color', role: 'fg' },
];

const owner = ({ name, selector }: Presentational) =>
  selector.replace(/ a:.*/, '').replace('@', `[${name}]`);

export const ATTRIBUTES = PRESENTATIONAL.map(({ name }) => name);
/** Every element that has a presentational attribute that counts. */
export const PRESENTED = PRESENTATIONAL.map(owner).join(',');

/** Under which the rule of an attribute value is known. */
export const presentedKey = (name: string, value: string | null) => `${name}=${value}`;

/** Calls `add` with key and template for each presentational attribute of an element that is new. */
export function presentedRules(
  element: Element,
  known: { has(key: string): boolean },
  add: (key: string, template: string) => void,
  ctx: BlockContext,
) {
  for (const one of PRESENTATIONAL) {
    const { name, selector, property, role } = one;
    const value = element.getAttribute(name);
    if (!value) continue;
    const key = presentedKey(name, value);
    if (known.has(key) || !element.matches(owner(one))) continue;
    let rule = '';
    if (isSelectable(value) && parseColor(value)) {
      // a function: "$" in page text means nothing here
      const where = selector.replace('@', () => attribute(name, value));
      rule = ctx.gate.wrap('', `:where(${where})`, `${property}:${literalSlot(role, value)}`);
    }
    add(key, rule);
  }
}
