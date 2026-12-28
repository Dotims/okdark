/** What the rewriter reads of a CSSStyleDeclaration. */
export type StyleBlock = {
  readonly length: number;
  readonly [index: number]: string;
  getPropertyValue(property: string): string;
  getPropertyPriority(property: string): string;
};

/** Counters of one walk, docs/REWRITE-RULES.md section 13. */
export type Stats = {
  rules: number;
  mirrored: number;
  literal: number;
  dynamic: number;
  companions: number;
  lost: number;
  recovered: number;
  lineBg: number;
  lineFg: number;
  lineKeep: number;
  unscoped: number;
  unclosed: number;
  asked: number;
  errors: number;
};

export const newStats = (): Stats => ({
  rules: 0,
  mirrored: 0,
  literal: 0,
  dynamic: 0,
  companions: 0,
  lost: 0,
  recovered: 0,
  lineBg: 0,
  lineFg: 0,
  lineKeep: 0,
  unscoped: 0,
  unclosed: 0,
  asked: 0,
  errors: 0,
});
