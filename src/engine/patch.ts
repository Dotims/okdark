type RuleList = Pick<CSSStyleSheet, 'cssRules' | 'insertRule' | 'deleteRule'>;

/** The text in front of the block. A string or an escaped name in it can hold a bracket too. */
const headOf = ({ cssText }: CSSRule) => /^(?:\\.|"(?:\\.|[^"\\])*"|[^"\\{])*/s.exec(cssText)![0];
const isList = (rule: CSSRule): rule is CSSRule & RuleList => rule instanceof CSSGroupingRule;

/**
 * Makes one sheet equal to another, rule by rule. A new text for a sheet with cascade layers has
 * the browser lay out all text of the page again, a new rule in it has not. False: it did not work.
 */
export function patch(list: RuleList, wanted: RuleList): boolean {
  const { length } = wanted.cssRules;
  for (let i = 0; i < length; i++) {
    const next = wanted.cssRules[i]!;
    const now = list.cssRules[i];
    if (now?.cssText === next.cssText) continue;
    const isSame = !!now && headOf(now) === headOf(next);
    if (isSame && isList(now) && isList(next)) {
      if (!patch(now, next)) return false;
      continue;
    }
    if (isSame) list.deleteRule(i);
    try {
      list.insertRule(next.cssText, i);
    } catch {
      return false;
    }
    if (list.cssRules[i]!.cssText !== next.cssText) return false;
  }
  while (list.cssRules.length > length) list.deleteRule(length);
  return true;
}
