// Stand-in with the signature of src/core/settings/dark-reader.ts. Once that file is merged,
// entrypoints/options/General.tsx imports from it and this file goes.
import type { Settings } from '../core/settings/schema.ts';
import { parseHost } from './hosts.ts';

export type DarkReaderImport = {
  settings: Settings;
  imported: number;
  skipped: { pattern: string; reason: string }[];
};

export function importDarkReader(json: unknown, settings: Settings): DarkReaderImport {
  const file = json as Record<string, unknown>;
  const sites = { ...settings.sites };
  const result: DarkReaderImport = { settings, imported: 0, skipped: [] };
  for (const [key, mode] of [
    ['disabledFor', 'off'],
    ['enabledFor', 'smart'],
  ] as const) {
    for (const entry of Array.isArray(file[key]) ? (file[key] as unknown[]) : []) {
      const pattern = String(entry);
      const host = parseHost(pattern);
      if (!host) result.skipped.push({ pattern, reason: 'not a host name' });
      else {
        sites[host] = { mode };
        result.imported++;
      }
    }
  }
  const listMode = file.enabledByDefault === false ? 'on-list' : 'off-list';
  return { ...result, settings: { ...settings, listMode, sites } };
}
