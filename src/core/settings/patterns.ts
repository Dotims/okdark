import type { Settings } from './schema.ts';

export type Patterns = { matches: string[]; excludeMatches: string[] };

/** For when the exact patterns cannot be used: the scripts start everywhere and the gate decides. */
export const EVERYWHERE: Patterns = { matches: ['<all_urls>'], excludeMatches: [] };

const only = (host: string) => `*://${host}/*`;

// "*.[::1]" is no valid pattern, and an address has no subdomains.
const withSubdomains = (host: string) => (host.startsWith('[') ? only(host) : `*://*.${host}/*`);

/** Where the content scripts are registered (docs/ARCHITECTURE.md section 4). No matches: nowhere. */
export function patternsFor(settings: Settings): Patterns {
  if (!settings.enabled) return { matches: [], excludeMatches: [] };
  const hosts = Object.keys(settings.sites);
  const isOff = (host: string) => settings.sites[host]?.mode === 'off';
  const on = hosts.filter((host) => !isOff(host));

  const parentsOfOn = new Set<string>();
  for (const host of on) {
    for (let at = host.indexOf('.'); at >= 0; at = host.indexOf('.', at + 1)) {
      parentsOfOn.add(host.slice(at + 1));
    }
  }

  return {
    matches: settings.listMode === 'on-list' ? on.map(withSubdomains) : ['<all_urls>'],
    // An exclusion always wins, so a wide one would switch a subdomain off that has a rule of its own.
    excludeMatches: hosts
      .filter(isOff)
      .map((host) => (parentsOfOn.has(host) ? only(host) : withSubdomains(host))),
  };
}
