import { browser } from 'wxt/browser';
import type { Verdict, Verdicts } from '../core/settings/schema.ts';
import { serial } from './serial.ts';

const MAX = 500;
const next = serial();

/** Stored verdicts with one more: junk dropped, the newest `max` hosts kept. */
export function withVerdict(
  raw: unknown,
  host: string,
  verdict: Verdict,
  now: number,
  max = MAX,
): Verdicts {
  const known = new Map<string, Verdicts[string]>();
  for (const [name, entry] of Object.entries((typeof raw === 'object' && raw) || {})) {
    const { v, at } = (entry ?? {}) as Record<string, unknown>;
    if ((v === 'dark' || v === 'light') && typeof at === 'number') {
      known.set(name, { v, at: Math.min(at, now) });
    }
  }
  // No entry means light already.
  if (verdict === 'dark' || known.has(host)) known.set(host, { v: verdict, at: now });
  return Object.fromEntries([...known].sort(([, a], [, b]) => b.at - a.at).slice(0, max));
}

export function putVerdict(host: string, verdict: Verdict): Promise<void> {
  return next(async () => {
    const { verdicts } = await browser.storage.local.get('verdicts');
    await browser.storage.local.set({ verdicts: withVerdict(verdicts, host, verdict, Date.now()) });
  });
}

export const clearVerdicts = (): Promise<void> =>
  next(() => browser.storage.local.remove(['verdicts']));
