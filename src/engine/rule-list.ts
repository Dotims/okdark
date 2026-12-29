import { ownSheet } from './own.ts';
import { currentRender, currentVersion, work } from './sheets.ts';

/** A sheet of ours that grows rule by rule: for inline styles and for attributes. */
export type RuleList = {
  /** Text of the attribute or another key, to the template of its rule or ''. */
  rules: Map<string, string>;
  /** Templates that are not in the sheet yet. */
  fresh: string[];
  sheet: CSSStyleSheet | null;
  /** Cascade layer that the rules are in, or ''. */
  layer: string;
  version: number;
  /** Above this many rules it is time to look which ones are still needed. */
  limit: number;
};

const LIMIT = 2000;

export const newRuleList = (): RuleList => ({
  rules: new Map(),
  fresh: [],
  sheet: null,
  layer: '',
  version: currentVersion(),
  limit: LIMIT,
});

export function addRule(list: RuleList, key: string, template: string) {
  list.rules.set(key, template);
  if (template) list.fresh.push(template);
}

/** Takes a rule back. The sheet is written anew. */
export function dropRule(list: RuleList, key: string) {
  if (list.rules.get(key)) list.version = -1;
  list.rules.delete(key);
}

/** Forgets every rule: the caller adds again what is still needed. The sheet is written anew. */
export function clearRules(list: RuleList) {
  list.rules.clear();
  list.version = -1;
}

/** A page that needs more than the limit does not get there after every new rule. */
export const raiseLimit = (list: RuleList) => (list.limit = Math.max(LIMIT, 2 * list.rules.size));

export function setLayer(list: RuleList, layer: string) {
  if (list.layer !== layer) list.version = -1;
  list.layer = layer;
}

/**
 * The sheet of a list with all its rules, or null when there is none. One with a cascade layer is
 * there without rules too: adding it later would lay out all text again.
 */
export function sheetOf(list: RuleList): CSSStyleSheet | null {
  const render = currentRender();
  const isStale = list.version !== currentVersion();
  if (isStale) {
    list.version = currentVersion();
    list.fresh = [...list.rules.values()].filter(Boolean);
  }
  const { sheet, fresh, layer } = list;
  if (fresh.length || (isStale && sheet) || (layer && !sheet)) {
    const text = () => render(layer ? `@layer ${layer}{${fresh.join('\n')}}` : fresh.join('\n'));
    if (!sheet) list.sheet = ownSheet(text());
    else if (isStale) sheet.replaceSync(text());
    else {
      const rules = layer ? (sheet.cssRules[0] as CSSLayerBlockRule) : sheet;
      for (const rule of fresh) rules.insertRule(render(rule), rules.cssRules.length);
    }
    list.fresh = [];
    work.renders++;
  }
  return list.sheet;
}
