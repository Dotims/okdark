import type { BlockContext } from '../core/rewrite/declarations.ts';
import type { StyleBlock } from '../core/rewrite/types.ts';
import { inlineDeclarations, inlineRule, isTrackedStyle, partsOf, styled } from './attributes.ts';
import { carry, isMoving, letGo, noteRule } from './moving.ts';
import { ownSheet } from './own.ts';
import { addRule, clearRules, newRuleList, type RuleList } from './rule-list.ts';

// Rules for style="" (docs/RUNTIME.md section 7). A text has a rule of its own. When the same
// declarations come with something else beside them, as while script moves an element, they get one
// rule for all texts that they are in.

export type InlineRules = {
  /** For parts of a text. These come first: the rule of a whole text knows better. */
  parts: RuleList;
  whole: RuleList;
  /** Declarations that a text has had. */
  seen: Set<string>;
  /** Does every new rule have the whole page styled again? */
  isCostly: boolean;
};

export const newInlineRules = (): InlineRules => ({
  parts: newRuleList(),
  whole: newRuleList(),
  seen: new Set(),
  isCostly: false,
});

export function clearInlineRules({ parts, whole, seen }: InlineRules) {
  clearRules(parts);
  clearRules(whole);
  seen.clear();
}

/** Every one of them is compared with each style="" on the page. */
const MOST_PARTS = 200;

/** Texts that need no rule. */
const idle = new Set<string>();
const MOST_IDLE = 5000;
/** In characters: a text can have a whole picture in it. */
const MOST_IDLE_LENGTH = 2_000_000;
let idleLength = 0;

let scratch: CSSStyleDeclaration | null = null;
/** A piece of a style="" text, read by the parser. */
export function read(css: string): StyleBlock {
  scratch ??= (ownSheet('a{}').cssRules[0] as CSSStyleRule).style;
  scratch.cssText = css;
  return scratch;
}

/** Adds what the style="" of an element needs, and gives the list that has grown, or null. */
export function addInlineRule(
  element: Element,
  { parts, whole, seen, isCostly }: InlineRules,
  ctx: BlockContext,
): RuleList | null {
  const { style } = element as HTMLElement;
  const text = element.getAttribute('style');
  if (!text || !style || whole.rules.has(text) || idle.has(text) || !isTrackedStyle(text)) {
    letGo(element);
    return null;
  }
  const own = inlineDeclarations(style, ctx);
  const { unclosed } = ctx.gate;
  const { sum, selector } = partsOf(text, read, ctx);
  // a property that comes twice, or parts that change each other: rules for parts are wrong here
  const isSum = sum === own;
  const declarations = isSum ? own : inlineDeclarations(style, ctx, true);
  // what is refused counts once
  ctx.gate.unclosed = unclosed;
  const rule = () => inlineRule(styled(text)!, declarations, ctx);
  if (declarations && isSum && isCostly && isMoving(element, text) && rule()) {
    carry(element, declarations, read);
    return null;
  }
  letGo(element);
  if (!declarations) {
    if (idle.size >= MOST_IDLE || idleLength > MOST_IDLE_LENGTH) {
      idle.clear();
      idleLength = 0;
    }
    idle.add(text);
    idleLength += text.length;
    return null;
  }
  if (isSum && selector) {
    if (parts.rules.has(selector)) return null;
    if (seen.has(sum) && parts.rules.size < MOST_PARTS) {
      addRule(parts, selector, inlineRule(selector, declarations, ctx));
      noteRule(element);
      return parts;
    }
    seen.add(sum);
  }
  addRule(whole, text, rule());
  noteRule(element);
  return whole;
}
