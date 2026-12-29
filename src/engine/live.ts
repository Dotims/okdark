import type { SurfaceIndex } from '../core/rewrite/lines.ts';
import { splitTop } from '../core/rewrite/tokens.ts';
import { surfaceIndex } from './surface-index.ts';
import {
  type Content,
  listOf,
  startWalk,
  type Template,
  type Track,
  type Walk,
  type WalkOptions,
} from './walker.ts';

// A sheet that page script edits (docs/RUNTIME.md section 6). Only rules that are new, or whose
// line colours depend on a background that came or went, are walked again.

/** Anything with a list of rules that can be edited: a sheet, or the @media around a mirror. */
type RuleList = Pick<CSSStyleSheet, 'cssRules' | 'insertRule' | 'deleteRule'>;

export type Live = Walk & {
  /** Brings the template up to date. `groups`: a rule inside another one may have changed. */
  update(rules: CSSRule[], groups: boolean): void;
  /** Repeats the updates in the mirror. False: the mirror has to be written anew. */
  replay(mirror: RuleList, write: (part: string) => string): boolean;
};

/** The selectors in a rule, and in the rules inside it. */
function selectorsIn(rule: CSSRule): string[] {
  if (rule instanceof CSSStyleRule) return splitTop(rule.selectorText, ',');
  return Array.from((rule as CSSGroupingRule).cssRules ?? [], selectorsIn).flat();
}

/**
 * The backgrounds that a list of rules gives to selectors. Most sheets that script fills have no
 * line that asks for one, so rules at the end are read when an answer can depend on them.
 */
function backgrounds(rules: CSSRule[], asked: Track['asked']) {
  const known = new WeakMap<CSSRule, SurfaceIndex>();
  let index: SurfaceIndex = new Map();
  /** Not read so far. No selector that was asked for is in them. */
  let unread = rules;
  const read = () => {
    for (const rule of unread) {
      let own = known.get(rule);
      if (!own) known.set(rule, (own = surfaceIndex([rule])));
      own.forEach((value, selector) => index.set(selector, value));
    }
    unread = [];
    return index;
  };
  return {
    get: (selector: string) => read().get(selector),
    /**
     * Takes in the list as it is now. `edited`: the rules that came or went. `isAdded`: they are
     * the new end of the list. `groups`: the rules with others in them, when something in one may
     * have changed, also in one that is gone. Gives the selectors that were asked for and have
     * another background now.
     */
    update(now: CSSRule[], edited: CSSRule[], isAdded: boolean, groups: CSSRule[] | null) {
      let concerned: string[] = [];
      if (groups) concerned = [...asked.keys()];
      else if (asked.size) concerned = edited.flatMap(selectorsIn).filter((one) => asked.has(one));
      const before = concerned.map((selector) => index.get(selector));
      groups?.forEach((rule) => known.delete(rule));
      if (isAdded && !groups) {
        unread = unread.concat(edited);
        if (concerned.length) read();
      } else {
        index = new Map();
        unread = now;
        if (asked.size) read();
      }
      return concerned.filter((selector, i) => index.get(selector) !== before[i]);
    },
  };
}

/** Text of a rule in which another one has left something. */
const HAS_INNER = /\{[^{]*\{/;

/** The rules that have others in them, or had some when `parts` was written for `before`. */
function groupsOf(now: CSSRule[], before: CSSRule[], parts: string[]): CSSRule[] {
  const had = new Set(before.filter((_, i) => HAS_INNER.test(parts[i]!)));
  const isGroup = (rule: CSSRule) =>
    !(rule instanceof CSSStyleRule) || rule.cssRules.length > 0 || had.has(rule);
  return now.filter(isGroup);
}

export function startLive(content: Content, options: WalkOptions): Live {
  let rules = listOf(content.rules);
  const asked: Track['asked'] = new Map();
  const surfaces = backgrounds(rules, asked);
  const walk = startWalk({ ...content, rules }, options, { surfaces, rule: null, asked });
  let template: Template | null = null;
  let removed = 0;
  /** Rules with others in them, as they were when one of them was last edited. */
  const texts = new WeakMap<CSSRule, string>();
  const isEdited = (rule: CSSRule) => {
    // its text says nothing about the rules in its sheet
    if (rule instanceof CSSImportRule) return true;
    const text = rule.cssText;
    if (texts.get(rule) === text) return false;
    texts.set(rule, text);
    return true;
  };
  /** Mirror text before the updates that were not replayed yet, and what they left alone. */
  let shown: { parts: string[]; start: number; end: number } | null = null;

  /** Forgets rules that are gone, once there are many of them. */
  const prune = () => {
    if (removed < rules.length + 500) return;
    removed = 0;
    const kept = new Set(rules);
    for (const [selector, asking] of asked) {
      for (const rule of asking) if (!kept.has(rule)) asking.delete(rule);
      if (!asking.size) asked.delete(selector);
    }
  };

  return {
    ...walk,
    run: (until) => (template = walk.run(until)),

    update(now, groups) {
      const old = template!.parts;
      const shorter = Math.min(rules.length, now.length);
      let start = 0;
      while (start < shorter && rules[start] === now[start]) start++;
      let end = 0;
      while (end < shorter - start && rules.at(-1 - end) === now.at(-1 - end)) end++;
      if (start === rules.length && start === now.length && !groups) return;
      const gone = rules.slice(start, rules.length - end);
      const come = now.slice(start, now.length - end);

      const outer = groups ? groupsOf(now, rules, old).filter(isEdited) : null;
      const again = new Set(outer);
      const isAdded = start === rules.length;
      for (const selector of surfaces.update(now, [...gone, ...come], isAdded, outer)) {
        for (const rule of asked.get(selector) ?? []) again.add(rule);
      }

      // mostly only new rules are walked: then nobody looks at all the others
      const [from, to] = again.size ? [0, now.length] : [start, now.length - end];
      const known = new Map(gone.map((rule, i) => [rule, old[start + i]!]));
      for (const rule of come) if (!known.has(rule)) again.add(rule);
      const middle = come.map((rule) => known.get(rule) ?? '');
      const parts = old.slice(0, start).concat(middle, old.slice(old.length - end));
      const places: number[] = [];
      for (let i = from; i < to; i++) if (again.has(now[i]!)) places.push(i);
      const made = walk.again(places.map((i) => now[i]!));
      places.forEach((place, i) => (parts[place] = made[i]!));
      template!.parts = parts;
      rules = now;
      removed += gone.length;
      prune();
      shown = {
        parts: shown?.parts ?? old,
        start: Math.min(start, shown?.start ?? start),
        end: Math.min(end, shown?.end ?? end),
      };
    },

    replay(mirror, write) {
      if (!shown) return true;
      const { parts } = template!;
      const { parts: before, start, end } = shown;
      shown = null;
      const middle = before.length + parts.length - 2 * (start + end);
      // many changes at once: one new text is cheaper, but not for a sheet with layers (see patch.ts)
      const hasLayer = template!.stats.layer !== undefined;
      if (!hasLayer && middle > 50 && middle > parts.length / 2) return false;
      if (mirror.cssRules.length !== before.filter(Boolean).length) return false;
      let at = 0;
      const compare = (was: string, is: string) => {
        if (was !== is) {
          if (was) mirror.deleteRule(at);
          if (is) mirror.insertRule(write(is), at);
        }
        if (is) at++;
      };
      try {
        for (let i = 0; i < start; i++) compare(before[i]!, parts[i]!);
        for (const text of before.slice(start, before.length - end)) compare(text, '');
        for (const text of parts.slice(start, parts.length - end)) compare('', text);
        for (let i = end; i > 0; i--) compare(before.at(-i)!, parts.at(-i)!);
        return true;
      } catch {
        return false;
      }
    },
  };
}
