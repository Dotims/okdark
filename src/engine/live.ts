import type { SurfaceIndex } from '../core/rewrite/lines.ts';
import type { Render } from '../core/template/slots.ts';
import { surfaceIndex } from './surface-index.ts';
import {
  type Content,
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
  /** Brings the template up to date. `groups`: a rule inside an at-rule may have changed. */
  update(rules: CSSRule[], groups: boolean): void;
  /** Repeats the updates in the mirror. False: the mirror has to be written anew. */
  replay(mirror: RuleList, render: Render): boolean;
};

/** Selectors whose background differs between two indexes. */
function difference(a: SurfaceIndex, b: SurfaceIndex): string[] {
  const changed = [...a.keys()].filter((selector) => a.get(selector) !== b.get(selector));
  for (const selector of b.keys()) if (!a.has(selector)) changed.push(selector);
  return changed;
}

/** Indexes of growing lists of rules. What a single rule adds is read once. */
function indexer() {
  const known = new WeakMap<CSSRule, SurfaceIndex | null>();
  const read = (rule: CSSRule) => {
    const own = surfaceIndex([rule]);
    known.set(rule, own.size ? own : null);
  };
  const indexOf = (rules: Iterable<CSSRule>): SurfaceIndex => {
    const index: SurfaceIndex = new Map();
    for (const rule of rules) {
      if (!known.has(rule)) read(rule);
      known.get(rule)?.forEach((value, selector) => index.set(selector, value));
    }
    return index;
  };
  return { read, indexOf };
}

export function startLive(content: Content, options: WalkOptions): Live {
  const { read, indexOf } = indexer();
  const track: Track = { index: indexOf(content.rules), rule: null, asked: new Map() };
  const walk = startWalk(content, options, track);
  let rules = Array.from(content.rules);
  let template: Template | null = null;
  let removed = 0;
  /** Mirror text before the updates that were not replayed yet, and what they left alone. */
  let shown: { parts: string[]; start: number; end: number } | null = null;

  /** Forgets rules that are gone, once there are many of them. */
  const prune = () => {
    if (removed < rules.length + 500) return;
    removed = 0;
    const kept = new Set(rules);
    for (const [selector, asking] of track.asked) {
      for (const rule of asking) if (!kept.has(rule)) asking.delete(rule);
      if (!asking.size) track.asked.delete(selector);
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

      const again = new Set<CSSRule>();
      if (groups) {
        for (const rule of now) if (!(rule instanceof CSSStyleRule)) again.add(rule);
        again.forEach(read);
      }
      if (groups || indexOf([...gone, ...come]).size) {
        const index = indexOf(now);
        for (const selector of difference(track.index, index)) {
          for (const rule of track.asked.get(selector) ?? []) again.add(rule);
        }
        track.index = index;
      }

      const known = new Map(gone.map((rule, i) => [rule, old[start + i]!]));
      template!.parts = now.map((rule, i) => {
        if (again.has(rule)) return walk.again(rule);
        if (i < start) return old[i]!;
        if (i >= now.length - end) return old[i - now.length + old.length]!;
        return known.get(rule) ?? walk.again(rule);
      });
      rules = now;
      removed += gone.length;
      prune();
      shown = {
        parts: shown?.parts ?? old,
        start: Math.min(start, shown?.start ?? start),
        end: Math.min(end, shown?.end ?? end),
      };
    },

    replay(mirror, render) {
      if (!shown) return true;
      const { parts } = template!;
      const { parts: before, start, end } = shown;
      shown = null;
      const middle = before.length + parts.length - 2 * (start + end);
      // many changes at once: one new text is cheaper than one call per rule
      if (middle > 50 && middle > parts.length / 2) return false;
      if (mirror.cssRules.length !== before.filter(Boolean).length) return false;
      let at = 0;
      const compare = (was: string, is: string) => {
        if (was !== is) {
          if (was) mirror.deleteRule(at);
          if (is) mirror.insertRule(render(is), at);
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
