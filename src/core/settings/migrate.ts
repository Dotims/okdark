import { DEFAULTS, PRESETS, type Params } from '../color/roles.ts';
import { toHost } from './host.ts';
import { DEFAULT_SETTINGS, type Mode, type Settings, type SiteRule } from './schema.ts';

/** What each parameter may be. Outside of it a page is unreadable or the CSS form makes no sense. */
export const PARAM_RANGES: Record<keyof Params, readonly [min: number, max: number]> = {
  A: [0, 0.35],
  K: [0, 1],
  M: [0, 1.5],
  BC: [0, 1],
  T: [0.75, 1],
  S: [0, 0.5],
  FC: [0, 0.4],
  FU: [0, 50],
  B0: [0.4, 1],
  B1: [0, 0.4],
  DC: [0, 1],
  BW: [0, 50],
};

const MODES: readonly unknown[] = ['smart', 'invert', 'off'] satisfies Mode[];

type Fields = Record<string, unknown>;

const fields = (raw: unknown): Fields | null =>
  typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Fields) : null;

const flag = (raw: unknown, fallback: boolean) => (typeof raw === 'boolean' ? raw : fallback);

/** The parameters in what is stored: numbers in their range. */
export function toParams(raw: unknown): Partial<Params> {
  const from = fields(raw) ?? {};
  const out: Partial<Params> = {};
  for (const name of Object.keys(DEFAULTS) as (keyof Params)[]) {
    const value = from[name];
    const [min, max] = PARAM_RANGES[name];
    if (typeof value === 'number' && Number.isFinite(value)) {
      out[name] = Math.min(Math.max(value, min), max);
    }
  }
  return out;
}

/** A site rule with everything unknown dropped, or null when it is no rule at all. */
export function toRule(raw: unknown): SiteRule | null {
  const from = fields(raw);
  if (!from) return null;
  const rule: SiteRule = { mode: MODES.includes(from.mode) ? (from.mode as Mode) : 'smart' };
  if (from.leaveNative === true) rule.leaveNative = true;
  if (from.forceSmart === true) rule.forceSmart = true;
  const params = toParams(from.params);
  if (Object.keys(params).length) rule.params = params;
  return rule;
}

function toSites(raw: unknown): Settings['sites'] {
  const sites = new Map<string, SiteRule>();
  for (const [name, value] of Object.entries(fields(raw) ?? {})) {
    const host = toHost(name);
    const rule = toRule(value);
    // "Example.com" never replaces the rule of "example.com".
    if (host && rule && (name === host || !sites.has(host))) sites.set(host, rule);
  }
  return Object.fromEntries(sites);
}

/** Whatever is stored, as valid settings of this version. A field that makes no sense gets its default. */
export function migrate(raw: unknown): Settings {
  const from = fields(raw) ?? {};
  const base = DEFAULT_SETTINGS;
  const preset = from.preset;
  return {
    v: 1,
    enabled: flag(from.enabled, base.enabled),
    listMode: from.listMode === 'on-list' ? 'on-list' : 'off-list',
    sites: toSites(from.sites),
    preset:
      typeof preset === 'string' && Object.hasOwn(PRESETS, preset)
        ? (preset as Settings['preset'])
        : base.preset,
    params: toParams(from.params),
    detectNativeDark: flag(from.detectNativeDark, base.detectNativeDark),
    processImages: flag(from.processImages, base.processImages),
    onlyWhenSystemDark: flag(from.onlyWhenSystemDark, base.onlyWhenSystemDark),
  };
}
