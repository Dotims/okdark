import { PRESETS } from '../core/color/roles.ts';
import type { Params } from '../core/color/roles.ts';
import { DEFAULT_SETTINGS } from '../core/settings/schema.ts';
import type { Settings, SiteRule } from '../core/settings/schema.ts';
import { parseHost } from './hosts.ts';
import { RANGES } from './look.ts';
import type { ParamName } from './look.ts';

type Json = Record<string, unknown>;

export type Skipped = { pattern: string; reason: string };
export type SettingsFile = { settings: Settings; skipped: Skipped[] };

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

function readParams(value: unknown): Partial<Params> {
  const params: Partial<Params> = {};
  if (!isObject(value)) return params;
  for (const [name, { min, max }] of Object.entries(RANGES)) {
    const n = value[name];
    if (typeof n === 'number' && n >= min && n <= max) params[name as ParamName] = n;
  }
  return params;
}

function readRule(value: unknown): SiteRule | null {
  if (!isObject(value) || !['smart', 'invert', 'off'].includes(value.mode as string)) return null;
  const rule: SiteRule = { mode: value.mode as SiteRule['mode'] };
  if (value.leaveNative === true) rule.leaveNative = true;
  if (value.forceSmart === true) rule.forceSmart = true;
  const params = readParams(value.params);
  if (Object.keys(params).length > 0) rule.params = params;
  return rule;
}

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
  const flag = (name: 'enabled' | 'detectNativeDark' | 'processImages' | 'onlyWhenSystemDark') =>
    typeof json[name] === 'boolean' ? json[name] : DEFAULT_SETTINGS[name];
  const sites: Settings['sites'] = {};
  const skipped: Skipped[] = [];
  for (const [pattern, value] of Object.entries(json.sites)) {
    const host = parseHost(pattern.includes('://') ? pattern : `http://${pattern}`);
    const rule = readRule(value);
    if (!host) skipped.push({ pattern, reason: 'not a hostname' });
    else if (!rule) skipped.push({ pattern, reason: 'no mode' });
    else sites[host] = rule;
  }
  return {
    settings: {
      v: 1,
      enabled: flag('enabled'),
      listMode: oneOf(json.listMode, ['off-list', 'on-list'], DEFAULT_SETTINGS.listMode),
      sites,
      preset: oneOf(
        json.preset,
        Object.keys(PRESETS) as Settings['preset'][],
        DEFAULT_SETTINGS.preset,
      ),
      params: readParams(json.params),
      detectNativeDark: flag('detectNativeDark'),
      processImages: flag('processImages'),
      onlyWhenSystemDark: flag('onlyWhenSystemDark'),
    },
    skipped,
  };
}

export const settingsFileText = (settings: Settings) => `${JSON.stringify(settings, null, 2)}\n`;
