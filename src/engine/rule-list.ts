import { ownSheet } from './own.ts';
import { currentRender, currentVersion } from './sheets.ts';

/** A sheet of ours that grows rule by rule: for inline styles and for attributes. */
export type RuleList = {
  /** Text of the attribute, to the template of its rule or ''. */
  rules: Map<string, string>;
  /** Templates that are not in the sheet yet. */
  fresh: string[];
  sheet: CSSStyleSheet | null;
  version: number;
};

export const newRuleList = (): RuleList => ({
  rules: new Map(),
  fresh: [],
  sheet: null,
  version: currentVersion(),
});

export function addRule(list: RuleList, key: string, template: string) {
  list.rules.set(key, template);
  if (template) list.fresh.push(template);
}

/** The sheet of a list with all its rules, or null when there is none. */
export function sheetOf(list: RuleList): CSSStyleSheet | null {
  const render = currentRender();
  const isStale = list.version !== currentVersion();
  if (isStale) {
    list.version = currentVersion();
    list.fresh = [...list.rules.values()].filter(Boolean);
  }
  if (list.fresh.length) {
    const { sheet, fresh } = list;
    if (!sheet) list.sheet = ownSheet(render(fresh.join('\n')));
    else if (isStale) sheet.replaceSync(render(fresh.join('\n')));
    else for (const rule of fresh) sheet.insertRule(render(rule), sheet.cssRules.length);
    list.fresh = [];
  }
  return list.sheet;
}
