import type { Gate } from '../core/rewrite/gate.ts';
import { type LostEntry, SHORTHANDS } from '../core/rewrite/shorthands.ts';
import { stripComments, tidy } from '../core/rewrite/tokens.ts';

// CSSOM drops a shorthand with var() when one of its longhands follows in the same block. Its
// text is found again in the source of the style sheet (docs/REWRITE-RULES.md R25).

/**
 * A copy of the source in which comments, the inside of strings and bare urls, and escapes are
 * blanked. Every offset is kept.
 */
export function blankOut(text: string): string {
  const n = text.length;
  const parts: string[] = [];
  const special = /["'\\]|\/\*|url\(/gi;
  let last = 0;
  for (let m = special.exec(text); m; m = special.exec(text)) {
    const at = m.index;
    const c = text[at]!;
    let end: number;
    let fill: string;
    if (c === '\\') {
      end = Math.min(at + 2, n);
      fill = '_'.repeat(end - at);
    } else if (c === '/') {
      const close = text.indexOf('*/', at + 2);
      end = close < 0 ? n : close + 2;
      fill = ' '.repeat(end - at);
    } else if (c === '"' || c === "'") {
      let j = at + 1;
      while (j < n && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
      j = Math.min(j, n);
      const closed = text[j] === c;
      end = closed ? j + 1 : j;
      fill = c + '_'.repeat(j - at - 1) + (closed ? c : '');
    } else {
      if (at && /[\w-]/.test(text[at - 1]!)) continue;
      let j = at + 4;
      while (/\s/.test(text[j] ?? '')) j++;
      if (text[j] === '"' || text[j] === "'") {
        special.lastIndex = j;
        continue;
      }
      while (j < n && text[j] !== ')') j += text[j] === '\\' ? 2 : 1;
      end = Math.min(j, n);
      fill = `url(${'_'.repeat(end - at - 4)}`;
    }
    parts.push(text.slice(last, at), fill);
    last = end;
    special.lastIndex = end;
  }
  parts.push(text.slice(last));
  return parts.join('');
}

const DECLARATION = new RegExp(
  `(^|[;{}\\s])(${SHORTHANDS.join('|')})\\s*:\\s*([^;{}]*var\\([^;{}]*)`,
  'gi',
);
const IMPORTANT = /!\s*important\s*$/i;

type Block = { open: number; entries: LostEntry[]; used?: boolean; cssText?: string };

/** Offset of the "{" of the block around `at`, or -1. */
function blockStart(blank: string, at: number): number {
  let depth = 0;
  for (let i = at - 1; i >= 0; i--) {
    if (blank[i] === '}') depth++;
    else if (blank[i] === '{' && depth-- === 0) return i;
  }
  return -1;
}

function blockEnd(blank: string, open: number): number {
  let depth = 0;
  for (let i = open; i < blank.length; i++) {
    if (blank[i] === '{') depth++;
    else if (blank[i] === '}' && --depth === 0) return i;
  }
  return blank.length;
}

export type SourceIndex = (rule: CSSStyleRule) => LostEntry[];

/** Finds the var() shorthands of a style rule in the source text. Ask once per rule, in order. */
export function sourceIndex(text: string | null | undefined, gate: Gate): SourceIndex {
  if (!text || !/var\(/i.test(text)) return () => [];
  const blank = blankOut(text);
  const scratch = new CSSStyleSheet();
  const parsed = (css: string) => {
    scratch.replaceSync(css);
    const rule = scratch.cssRules[0];
    return rule instanceof CSSStyleRule ? rule : null;
  };

  const bySelector = new Map<string, Block[]>();
  let block: Block | undefined;
  for (const m of blank.matchAll(DECLARATION)) {
    const open = blockStart(blank, m.index + m[1]!.length);
    if (open < 0) continue;
    if (open !== block?.open) {
      let start = open;
      while (start > 0 && !/[{};]/.test(blank[start - 1]!)) start--;
      const prelude = text.slice(start, open).trim();
      const selector = prelude && prelude[0] !== '@' && parsed(`${prelude}{}`)?.selectorText;
      if (!selector) continue;
      block = { open, entries: [] };
      const blocks = bySelector.get(selector);
      if (blocks) blocks.push(block);
      else bySelector.set(selector, [block]);
    }
    const end = m.index + m[0].length;
    const value = tidy(stripComments(text.slice(end - m[3]!.length, end)));
    const plain = tidy(value.replace(IMPORTANT, ''));
    // cut out by pattern: it must be whole, and the browser is asked before it is used
    if (!gate.closed(plain, true)) continue;
    const property = m[2]!.toLowerCase();
    block.entries.push({ property, value: plain, important: IMPORTANT.test(value) });
  }

  return (rule) => {
    const blocks = bySelector.get(rule.selectorText);
    if (!blocks || blocks.length === 1) return blocks?.[0]!.entries ?? [];
    // the same selector in several blocks: take the one that parses to the same declarations
    const own = rule.style.cssText;
    const same = blocks.filter((b) => {
      b.cssText ??= parsed(`a${text.slice(b.open, blockEnd(blank, b.open))}}`)?.style.cssText ?? '';
      return b.cssText === own;
    });
    const found = same.find((b) => !b.used) ?? same.at(-1) ?? blocks[0]!;
    found.used = true;
    return found.entries;
  };
}
