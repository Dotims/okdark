import { toHost } from './host.ts';
import type { ListMode, SiteRule } from './schema.ts';

export type SkipReason = 'regular expression' | 'path' | 'wildcard' | 'not a hostname';

export type DarkReaderImport = {
  /** The caller adds the sites to its own. No list mode: the file does not say. */
  changes: { listMode?: ListMode; sites: Record<string, SiteRule> };
  /** The hosts that got a rule. */
  imported: string[];
  skipped: { pattern: string; reason: SkipReason }[];
};

/** Lists are arrays, but an old export can hold them as { "0": "a.com", "1": "b.com" }. */
const list = (raw: unknown): string[] =>
  Object.values((typeof raw === 'object' && raw) || {}).filter((p) => p && typeof p === 'string');

/** Protocol, name, port, rest. */
const PATTERN = /^\^?(?:(?:https?|\*):\/\/)?(\[[^\]]*\]|[^/:$]*)(?::[\d*]+)?(.*)$/is;

/** The hostname a pattern stands for. Protocol and port are dropped: our rules know neither. */
function read(pattern: string): { host: string } | { reason: SkipReason } {
  if (/^\/.+\/$/s.test(pattern)) return { reason: 'regular expression' };
  const [, name = '', rest = ''] = PATTERN.exec(pattern)!;
  if (rest !== '' && rest !== '/') {
    return { reason: /^[/$]/.test(rest) ? 'path' : 'not a hostname' };
  }
  const host = toHost(name.replace(/^\*\./, ''));
  if (host) return { host };
  return { reason: name.includes('*') ? 'wildcard' : 'not a hostname' };
}

/** Site rules from a Dark Reader settings export. Its colours and global switch are not read. */
export function importDarkReader(raw: unknown): DarkReaderImport {
  const from = (typeof raw === 'object' && raw ? raw : {}) as Record<string, unknown>;
  const now = ['enabledByDefault', 'enabledFor', 'disabledFor'].some((key) => key in from);
  const onList = now ? from.enabledByDefault === false : from.applyToListedOnly === true;
  // The old format had one list, and the flag said what it meant.
  const disabled = list(now ? from.disabledFor : onList ? null : from.siteList);
  const enabled = list(now ? from.enabledFor : onList ? from.siteList : from.siteListEnabled);

  const sites = new Map<string, SiteRule>();
  const skipped: DarkReaderImport['skipped'] = [];
  const add = (patterns: string[], rule: SiteRule) => {
    for (const pattern of patterns) {
      const result = read(pattern);
      if ('host' in result) sites.set(result.host, rule);
      else skipped.push({ pattern, reason: result.reason });
    }
  };
  add(disabled, { mode: 'off' });
  // Last: "enabled" wins in Dark Reader, and where every site is on it overrules "already dark".
  add(enabled, onList ? { mode: 'smart' } : { mode: 'smart', forceSmart: true });

  const known = typeof (now ? from.enabledByDefault : from.applyToListedOnly) === 'boolean';
  return {
    changes: {
      ...(known && { listMode: onList ? 'on-list' : 'off-list' }),
      sites: Object.fromEntries(sites),
    },
    imported: [...sites.keys()],
    skipped,
  };
}
