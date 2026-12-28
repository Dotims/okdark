// Stands in for src/core/settings/dark-reader.ts, same signature: import that one once it is merged.
import type { ListMode, SiteRule } from '../core/settings/schema.ts';
import { parseHost } from './hosts.ts';

export type DarkReaderImport = {
  changes: { listMode?: ListMode; sites: Record<string, SiteRule> };
  imported: string[];
  skipped: { pattern: string; reason: string }[];
};

const list = (raw: unknown) =>
  Array.isArray(raw) ? raw.filter((entry) => typeof entry === 'string') : [];

export function importDarkReader(raw: unknown): DarkReaderImport {
  const file = raw as Record<string, unknown>;
  const sites: Record<string, SiteRule> = {};
  const skipped: DarkReaderImport['skipped'] = [];
  for (const [name, mode] of [
    ['disabledFor', 'off'],
    ['enabledFor', 'smart'],
  ] as const) {
    for (const pattern of list(file[name])) {
      const host = parseHost(pattern);
      if (host) sites[host] = { mode };
      else skipped.push({ pattern, reason: 'not a hostname' });
    }
  }
  const listMode = file.enabledByDefault === false ? 'on-list' : 'off-list';
  return { changes: { listMode, sites }, imported: Object.keys(sites), skipped };
}
