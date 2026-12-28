import { allRoots, context } from './engine.ts';
import { errors } from './guard.ts';
import type { Counts } from './messages.ts';
import { isOurs } from './own.ts';
import { type Entry, entryOf, mirrorChars } from './sheets.ts';

/** Coverage of the document as it stands (docs/RUNTIME.md section 8). */
export function counts(): Counts {
  const sum: Counts = {
    ok: 0,
    empty: 0,
    pending: 0,
    failed: 0,
    lost: 0,
    unscoped: 0,
    unclosed: 0,
    asked: 0,
    rules: 0,
    roots: 0,
    mirrorChars: 0,
    errors: errors.count,
  };
  const add = (stats: Pick<Counts, 'lost' | 'unscoped' | 'unclosed' | 'asked' | 'rules'>) => {
    for (const key of ['lost', 'unscoped', 'unclosed', 'asked', 'rules'] as const) {
      sum[key] += stats[key];
    }
  };
  const seen = new Set<Entry>();
  for (const { node } of allRoots()) {
    sum.roots++;
    for (const sheet of [...node.styleSheets, ...node.adoptedStyleSheets]) {
      const entry = isOurs(sheet) ? undefined : entryOf(sheet);
      if (!entry || seen.has(entry)) continue;
      seen.add(entry);
      sum[entry.state]++;
      sum.failed += entry.missing;
      if (__PROBE__) sum.mirrorChars += mirrorChars(entry);
      if (!entry.template) continue;
      add(entry.template.stats);
      sum.errors += entry.template.stats.errors;
    }
  }
  if (context)
    add({ ...context.stats, unclosed: context.gate.unclosed, asked: context.gate.asked });
  return sum;
}
