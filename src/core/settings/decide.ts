import { DEFAULTS, PRESETS, type Params } from '../color/roles.ts';
import { toParams } from './migrate.ts';
import type { Mode, Settings, SiteRule, Verdicts } from './schema.ts';
import { ruleFor } from './site-match.ts';

export type Decision = {
  mode: Mode;
  /** Smart mode, but the site is dark by itself: start in the native state (docs/RUNTIME.md section 10). */
  native: boolean;
  /** Look whether the page is dark by itself. */
  detect: boolean;
  /** Recolour the pictures of the page. */
  images: boolean;
  params: Params;
};

export function paramsFor(settings: Settings, rule?: SiteRule): Params {
  // The defaults first: a preset this version does not know must not leave a parameter out.
  const own = { ...toParams(settings.params), ...toParams(rule?.params) };
  return { ...DEFAULTS, ...PRESETS[settings.preset], ...own };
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
  const isOpen = mode === 'smart' && !rule?.forceSmart;
  const leave = isOpen && rule?.leaveNative === true;
  const detect = isOpen && !leave && settings.detectNativeDark;
  const native = leave || (detect && verdicts[topHost]?.v === 'dark');
  return { mode, native, detect, images: settings.processImages, params };
}
