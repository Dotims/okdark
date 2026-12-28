import type { Mode, Settings, SiteRule } from './schema.ts';

export type Match = { host: string; rule: SiteRule };

/** The rule that covers a host: its own one first, then the nearest parent domain. */
export function ruleFor(sites: Settings['sites'], host: string): Match | null {
  // "example.com." is the same host, and Chrome's match patterns treat it so.
  for (let h = host.replace(/\.$/, ''); h; h = h.slice(h.indexOf('.') + 1)) {
    const rule = Object.hasOwn(sites, h) ? sites[h] : undefined;
    if (rule) return { host: h, rule };
    if (!h.includes('.')) break;
  }
  return null;
}

/** Mode of a host by the site list alone: the global switch and the OS theme are not looked at. */
export function modeFor(settings: Settings, host: string): Mode {
  const match = ruleFor(settings.sites, host);
  return match ? match.rule.mode : settings.listMode === 'on-list' ? 'off' : 'smart';
}

/** False where nothing of ours runs, whatever the OS theme is. */
export const isOn = (settings: Settings, host: string): boolean =>
  settings.enabled && modeFor(settings, host) !== 'off';

/** True when a rule says nothing that its absence would not say. */
const isEmpty = (settings: Settings, host: string, rule: SiteRule) => {
  if (rule.mode !== 'smart' || rule.leaveNative || rule.forceSmart) return false;
  if (Object.keys(rule.params ?? {}).length || settings.listMode === 'on-list') return false;
  const { [host]: _own, ...others } = settings.sites;
  return ruleFor(others, host) === null;
};

/** Settings with the rule of one host replaced, or removed when the rule is null or carries nothing. */
export function withRule(settings: Settings, host: string, rule: SiteRule | null): Settings {
  const { [host]: _old, ...sites } = settings.sites;
  if (rule && !isEmpty(settings, host, rule)) sites[host] = rule;
  return { ...settings, sites };
}
