import { toHost } from '../core/settings/host.ts';
import { ruleFor } from '../core/settings/site-match.ts';
import type { Settings, SiteRule } from '../core/settings/schema.ts';

/** What the popup can do with the tab it works on. closed: Chrome runs no extension there. */
export type Page = { kind: 'site'; host: string } | { kind: 'file' } | { kind: 'closed' };

const STORES = /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)(\/|$)/;

export function pageOf(url: string | undefined): Page {
  const at = url ? URL.parse(url) : null;
  if (!at || STORES.test(at.href)) return { kind: 'closed' };
  if (at.protocol === 'file:') return { kind: 'file' };
  return /^https?:$/.test(at.protocol) ? { kind: 'site', host: at.hostname } : { kind: 'closed' };
}

/** The host in what a person types or pastes. One word is a host only in an address: "http://nas". */
export function parseHost(text: string): string | null {
  const typed = text.trim().replace(/^\*?\.(?=[^.])/, '');
  if (!typed || /[\s\\*]/.test(typed)) return null;
  const whole = /^[a-z][a-z0-9+.-]*:\/\//i.test(typed);
  const at = URL.parse(whole ? typed : `http://${typed}`);
  if (!at || !/^https?:$/.test(at.protocol)) return null;
  const host = toHost(at.hostname);
  // The URL parser reads a bare number as an address: "1" would be 0.0.0.1.
  if (!host || (/^[\d.]+$/.test(host) && !typed.includes(host))) return null;
  return whole || /[.[]/.test(host) || host === 'localhost' ? host : null;
}

/** The end of a long host says whose site it is, so the start is what goes. */
export const shortHost = (host: string, max: number) =>
  host.length <= max ? host : `…${host.slice(1 - max)}`;

/** The pieces of a host, or of an address. A long one may break between them. */
export const partsOf = (host: string) => host.split(/(?<=[.:-])/);

export type Cover = {
  /** The host whose rule decides here. Without a rule, the host itself. */
  owner: string;
  rule: SiteRule | undefined;
  /** The rule of a parent domain that an own rule hides. */
  parent: { host: string; rule: SiteRule } | null;
};

/** Which rule decides on a host, and what would decide without the host's own one. */
export function coverOf(sites: Settings['sites'], host: string): Cover {
  const match = ruleFor(sites, host);
  const dot = host.indexOf('.');
  const above = dot < 0 ? null : ruleFor(sites, host.slice(dot + 1));
  return {
    owner: match?.host ?? host,
    rule: match?.rule,
    parent: match?.host === host ? above : null,
  };
}
