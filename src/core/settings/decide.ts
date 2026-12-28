import { PRESETS, type Params } from '../color/roles.ts';
import type { Mode, Settings, SiteRule, Verdicts } from './schema.ts';
import { ruleFor } from './site-match.ts';

export type Decision = {
  mode: Mode;
  /** Smart mode, but the site is dark by itself: start in the native state (docs/RUNTIME.md section 10). */
  native: boolean;
  params: Params;
};

export function paramsFor(settings: Settings, rule?: SiteRule): Params {
  return { ...PRESETS[settings.preset], ...settings.params, ...rule?.params };
}

/** What the engine does in a document, by the hostname of its top frame (docs/RUNTIME.md section 4). */
export function decide(
  settings: Settings,
  verdicts: Verdicts,
  topHost: string,
  systemDark: boolean,
): Decision {
  const rule = ruleFor(settings.sites, topHost)?.rule;
  const params = paramsFor(settings, rule);
  const off = !settings.enabled || (settings.onlyWhenSystemDark && !systemDark);
  const mode = off ? 'off' : (rule?.mode ?? (settings.listMode === 'on-list' ? 'off' : 'smart'));
  const known = settings.detectNativeDark && verdicts[topHost]?.v === 'dark';
  const native = mode === 'smart' && !rule?.forceSmart && (rule?.leaveNative === true || known);
  return { mode, native, params };
}
