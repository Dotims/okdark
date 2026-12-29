import type { Params } from '../core/color/roles.ts';
import type { Mode, SiteRule, Verdict } from '../core/settings/schema.ts';

/** Coverage and work of one document, docs/RUNTIME.md section 8. */
export type Counts = {
  /** Style sheets by state. */
  ok: number;
  empty: number;
  pending: number;
  failed: number;
  /** Rules whose var() shorthand could not be recovered. */
  lost: number;
  /** @scope blocks without a prelude. */
  unscoped: number;
  /** Declarations and blocks the output gate refused. */
  unclosed: number;
  /** Questions the output gate put to the parser. */
  asked: number;
  rules: number;
  roots: number;
  /** Summed length of the mirror texts adopted in the document. */
  mirrorChars: number;
  /** Errors caught inside the engine. */
  errors: number;
};

export type Status = {
  /** What the engine does in this document right now. */
  mode: Mode;
  /** Smart mode, and the site is left as it is because it is dark by itself. */
  native: boolean;
  verdict: Verdict | 'mixed' | null;
  /** Chrome's own "Auto Dark Mode for Web Contents" is on: the engine stands down. */
  chromeFlag: boolean;
  /** Dark Reader is at work in the page too. */
  rival: boolean;
  /** Something on the page could not be mirrored. */
  degraded: boolean;
  /** The engine failed too often in this document and took everything back. */
  gaveUp: boolean;
  counts: Counts;
};

/** The toolbar icon has a mark: okdark is asked for on this page and cannot do all of its work. */
export const isMarked = ({ mode, degraded, chromeFlag, rival, gaveUp }: Status) =>
  mode !== 'off' && (degraded || chromeFlag || rival || gaveUp);

/** One cached sheet, docs/RUNTIME.md section 12. `tpl` is packed. The worker sets `at`. */
export type CacheEntry = { fp: string; tpl: string };
export type StoredEntry = CacheEntry & { at: number };
export type CacheRecord = {
  v: 1;
  build: string;
  browser: number;
  at: number;
  sheets: Record<string, StoredEntry>;
};

export type FetchReply =
  { ok: true; text: string; finalUrl: string } | { ok: false; reason: string };

/**
 * What can be done to the page's own picture: a filter can have dark and light change places, and a
 * picture that covers what is behind it can be made darker.
 */
export type Own = { turns: boolean; dims: boolean };

/** What a document should show instead of a picture, docs/RUNTIME.md section 15. */
export type ImageReply =
  /** It stays. `light`: how light its light parts are, 0 for a picture that is not light. */
  | { as: 'same'; light: number }
  /** A bitmap in base64, with its width in pixels. */
  | ({ as: 'png'; data: string; width: number } & Own)
  | ({ as: 'svg'; text: string } & Own)
  /** The page may not read the file, so it gets no copy of it. */
  | ({ as: 'own' } & Own)
  /** The file is an SVG: only a document can draw it. `open`: the page may read it. */
  | { as: 'source'; svg: string; open: boolean }
  /** The document has to send the file: it may read it, the worker may not. */
  | { as: 'ask' };

/** Result of "Check this page": text samples below a contrast of 3, and samples worse than before. */
export type AuditReply = { samples: number; below3: number; worse: number };

/** Every message and its reply, docs/ARCHITECTURE.md section 7. */
export type Messages = {
  // engine to worker
  'cache.get': { req: { t: 'cache.get' }; res: CacheRecord | null };
  'cache.put': {
    req: { t: 'cache.put'; sheets: Record<string, CacheEntry>; used: string[] };
    res: void;
  };
  'verdict.put': { req: { t: 'verdict.put'; v: Verdict }; res: void };
  /** The scripts for the frames of the tab that have none. */
  'frames.start': { req: { t: 'frames.start' }; res: void };
  'css.fetch': { req: { t: 'css.fetch'; url: string }; res: FetchReply };
  /** `logo`: the page calls it one. `ground`: it is a background. `params`: the colours it gets. */
  'image.get': {
    req: { t: 'image.get'; url: string; logo: boolean; ground: boolean; params: Params };
    res: ImageReply;
  };
  /** `data`: the file in base64, or a drawing of `svg`. `open`: the page may read the file. */
  'image.make': {
    req: {
      t: 'image.make';
      url: string;
      logo: boolean;
      ground: boolean;
      params: Params;
      open: boolean;
      data: string;
      svg?: string;
    };
    res: ImageReply;
  };
  status: { req: { t: 'status'; status: Status }; res: void };
  // popup to the engine of the top frame
  'status.get': { req: { t: 'status.get' }; res: Status };
  // extension pages to worker
  'site.set': { req: { t: 'site.set'; host: string; rule: SiteRule | null }; res: void };
  /** Forgets what was worked out about the pages. The settings stay. */
  'data.clear': { req: { t: 'data.clear' }; res: true };
};

export type MessageType = keyof Messages;
export type Request<T extends MessageType = MessageType> = Messages[T]['req'];
export type Reply<T extends MessageType> = Messages[T]['res'];

/** What a test build writes to sessionStorage["okdark:probe:<timeOrigin>"] (docs/TESTING.md section 5). */
export type Probe = {
  /** performance.timeOrigin of the document that wrote it. */
  t0: number;
  status: Status;
  /** Named moments in ms since t0. */
  marks: Record<string, number>;
  /** Work counters: walks, rules walked, renders, engine milliseconds. */
  work: Record<string, number>;
};
