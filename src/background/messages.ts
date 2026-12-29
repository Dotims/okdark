import type { Browser } from 'wxt/browser';
import { DEFAULTS } from '../core/color/roles.ts';
import { toHost } from '../core/settings/host.ts';
import { toParams, toRule } from '../core/settings/migrate.ts';
import type { SiteRule, Verdict } from '../core/settings/schema.ts';
import type {
  CacheEntry,
  CacheRecord,
  FetchReply,
  ImageReply,
  Status,
} from '../engine/messages.ts';
import type { ImageRequest, Picture } from './images.ts';

export type Sender = Browser.runtime.MessageSender;

export type Handlers = {
  getCache(origin: string): Promise<CacheRecord | null>;
  putCache(origin: string, entries: [string, CacheEntry][], used: string[]): Promise<void>;
  putVerdict(host: string, verdict: Verdict): Promise<void>;
  startFrames(tabId: number): Promise<void>;
  fetchCss(url: string, origin: string, incognito: boolean): Promise<FetchReply>;
  getImage(request: ImageRequest): Promise<ImageReply>;
  makeImage(request: ImageRequest, picture: Picture): Promise<ImageReply>;
  showStatus(tabId: number, status: Status): Promise<void>;
  setSite(host: string, rule: SiteRule | null): Promise<void>;
  clearData(): Promise<true>;
};

type Fields = Record<string, unknown>;

/** In characters: more than any picture that is worth the work. */
const MAX_IMAGE = 4 * 1024 * 1024;
const MAX_URL = 8192;

const isObject = (raw: unknown): raw is Fields => typeof raw === 'object' && raw !== null;
const isOneOf = (raw: unknown, values: readonly unknown[]) => values.includes(raw);

function toEntries(raw: unknown): [string, CacheEntry][] | null {
  if (!isObject(raw)) return null;
  return Object.entries(raw).flatMap(([key, entry]): [string, CacheEntry][] => {
    if (!isObject(entry)) return [];
    const { fp, tpl } = entry;
    return typeof fp === 'string' && typeof tpl === 'string' ? [[key, { fp, tpl }]] : [];
  });
}

/** The file in the message, or null when there is none that can be read. */
function toPicture({ data, svg, open }: Fields): Picture | null {
  if (typeof data !== 'string' || data.length > MAX_IMAGE || typeof open !== 'boolean') return null;
  if (svg !== undefined && (typeof svg !== 'string' || svg.length > MAX_IMAGE)) return null;
  try {
    return { bytes: Uint8Array.fromBase64(data), svg, isOpen: open };
  } catch {
    return null;
  }
}

function toStatus(raw: unknown): Status | null {
  if (!isObject(raw) || !isObject(raw.counts)) return null;
  const { mode, native, verdict, chromeFlag, rival, degraded, gaveUp } = raw;
  const flags = { native, chromeFlag, rival, degraded, gaveUp };
  if (!isOneOf(mode, ['smart', 'invert', 'off'])) return null;
  if (!isOneOf(verdict, ['dark', 'light', 'mixed', null])) return null;
  if (!Object.values(flags).every((flag) => typeof flag === 'boolean')) return null;
  const counts = Object.entries(raw.counts).filter(([, count]) => typeof count === 'number');
  const status = { mode, verdict, ...flags, counts: Object.fromEntries(counts) };
  // Kept per tab, so it has to stay small.
  return JSON.stringify(status).length < 2_000 ? (status as unknown as Status) : null;
}

/** The answer, or undefined for a message that is not ours. Only `sender` tells who sent it. */
export function answer(
  message: unknown,
  sender: Sender,
  id: string,
  handlers: Handlers,
): Promise<unknown> | undefined {
  if (sender.id !== id || !isObject(message)) return;
  const origin = sender.origin ?? 'null';

  if (message.t === 'site.set' || message.t === 'data.clear') {
    if (origin !== `chrome-extension://${id}`) return;
    if (message.t === 'data.clear') return handlers.clearData();
    const host = toHost(message.host);
    const rule = toRule(message.rule);
    return host && (rule || message.rule === null) ? handlers.setSite(host, rule) : undefined;
  }

  // Everything else comes from the engine in a tab.
  const tab = sender.tab;
  if (!tab || origin.startsWith('chrome-extension:')) return;
  if (message.t === 'frames.start') {
    return tab.id === undefined ? undefined : handlers.startFrames(tab.id);
  }
  if (message.t === 'css.fetch') {
    if (typeof message.url !== 'string') return;
    return handlers.fetchCss(message.url, origin, tab.incognito);
  }
  if (message.t === 'image.get' || message.t === 'image.make') {
    const { url, logo: isLogo, ground: isGround } = message;
    if (typeof url !== 'string' || url.length > MAX_URL) return;
    if (typeof isLogo !== 'boolean' || typeof isGround !== 'boolean') return;
    const params = { ...DEFAULTS, ...toParams(message.params) };
    const request = { url, use: { isLogo, isGround }, params, origin, incognito: tab.incognito };
    if (message.t === 'image.get') return handlers.getImage(request);
    const picture = toPicture(message);
    return picture ? handlers.makeImage(request, picture) : undefined;
  }
  if (message.t === 'status') {
    const status = toStatus(message.status);
    if (!status || sender.frameId !== 0 || tab.id === undefined) return;
    return handlers.showStatus(tab.id, status);
  }

  // The rest is stored per origin. Nothing of an incognito tab is, and it is told nothing either.
  const site = /^https?:/.test(origin) && !tab.incognito ? URL.parse(origin) : null;
  if (message.t === 'cache.get') return site ? handlers.getCache(origin) : Promise.resolve(null);
  if (!site) return;
  if (message.t === 'cache.put') {
    const entries = toEntries(message.sheets);
    if (!entries || !Array.isArray(message.used)) return;
    const used = message.used.filter((key) => typeof key === 'string');
    return handlers.putCache(origin, entries, used);
  }
  if (message.t === 'verdict.put' && sender.frameId === 0) {
    if (message.v !== 'dark' && message.v !== 'light') return;
    return handlers.putVerdict(site.hostname, message.v);
  }
}
