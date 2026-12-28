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

/** Presentational attributes of HTML and SVG (R42): where they count, what they set. */
const PRESENTATIONAL: [attribute: string, scope: string, property: string, role: Role][] = [
  ['bgcolor', '', 'background-color', 'bg'],
  ['text', 'body', 'color', 'fg'],
  ['color', 'font', 'color', 'fg'],
  ['fill', 'svg ', 'fill', 'fg'],
  ['stroke', 'svg ', 'stroke', 'fg'],
  ['stop-color', 'svg ', 'stop-color', 'fg'],
];

/** Templates of the rules for the presentational attributes in a root. */
export function attributeRules(root: ParentNode, ctx: BlockContext): string[] {
  const rules = new Map<string, string>();
  for (const [name, scope, property, role] of PRESENTATIONAL) {
    for (const element of root.querySelectorAll(`${scope}[${name}]`)) {
      const value = element.getAttribute(name)!;
      const key = `${scope}${name}=${value}`;
      if (rules.has(key) || !isSelectable(value) || !parseColor(value)) continue;
      const selector = `:where(${scope}${attribute(name, value)})`;
      rules.set(key, ctx.gate.wrap('', selector, `${property}:${literalSlot(role, value)}`));
    }
  }
  return [...rules.values()];
}
