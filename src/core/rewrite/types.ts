/** What the rewriter reads of a CSSStyleDeclaration. */
export type StyleBlock = {
  readonly length: number;
  readonly [index: number]: string;
  getPropertyValue(property: string): string;
  getPropertyPriority(property: string): string;
};

/** The rule around a block. */
export type StyleOwner = { readonly selectorText: string };

/** What a walk has met, and what it could not mirror (docs/REWRITE-RULES.md section 13). */
export type Stats = {
  rules: number;
  lost: number;
  unscoped: number;
  unclosed: number;
  asked: number;
  errors: number;
  /** Name of the first cascade layer that is declared, '' when it has none. */
  layer?: string;
  /** Selectors of rules with a dark colour scheme: one for the root makes the canvas dark. */
  darkFor?: string[];
  /** Media lists under which every change of every element is a transition, '' for always. */
  movesAll?: string[];
};

export const newStats = (): Stats => ({
  rules: 0,
  lost: 0,
  unscoped: 0,
  unclosed: 0,
  asked: 0,
  errors: 0,
});
