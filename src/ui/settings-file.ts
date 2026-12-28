import { migrate, toRule } from '../core/settings/migrate.ts';
import type { Settings, SiteRule } from '../core/settings/schema.ts';
import { parseHost } from './hosts.ts';

type Json = Record<string, unknown>;

export type Skipped = { pattern: string; reason: string };
export type SettingsFile = { settings: Settings; skipped: Skipped[] };

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Unlike in the storage, a rule without a mode is not taken for a smart one. */
const readRule = (value: unknown): SiteRule | null =>
  isObject(value) && ['smart', 'invert', 'off'].includes(value.mode as string)
    ? toRule(value)
    : null;

/** What Dark Reader calls its site lists and their mode, now and in old versions. */
const DARK_READER = [
  'enabledByDefault',
  'enabledFor',
  'disabledFor',
  'siteList',
  'applyToListedOnly',
];

export const isDarkReaderFile = (json: unknown) =>
  isObject(json) && DARK_READER.some((name) => name in json);

/** Settings from an exported file, field by field. null: this is not a settings file. */
export function readSettingsFile(json: unknown): SettingsFile | null {
  if (!isObject(json) || json.v !== 1 || !isObject(json.sites)) return null;
  const sites: Settings['sites'] = {};
  const skipped: Skipped[] = [];
  for (const [pattern, value] of Object.entries(json.sites)) {
    const host = parseHost(pattern.includes('://') ? pattern : `http://${pattern}`);
    const rule = readRule(value);
    if (!host) skipped.push({ pattern, reason: 'not a hostname' });
    else if (!rule) skipped.push({ pattern, reason: 'no mode' });
    else sites[host] = rule;
  }
  return { settings: { ...migrate(json), sites }, skipped };
}

export const settingsFileText = (settings: Settings) => `${JSON.stringify(settings, null, 2)}\n`;
