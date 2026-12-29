import type { Reply, Request, MessageType } from './messages.ts';
import { mayAsk, untilKnown } from './origins.ts';

// Texts of style sheets whose rules the page may not read (docs/RUNTIME.md section 6).

export type SheetText = {
  /** Final URL: url() values are relative to it. */
  url: string;
  /** null: it could not be fetched. */
  text: string | null;
  done: boolean;
  ready: Promise<void>;
};

const texts = new Map<string, SheetText>();

/** Async: when the extension is gone Chrome does not answer, it throws. */
export const send = async <T extends MessageType>(message: Request<T>): Promise<Reply<T>> =>
  await chrome.runtime.sendMessage(message);

/** Asks for a text with the rights of the page. */
async function ask(entry: SheetText, url: string, how: RequestInit): Promise<boolean> {
  const reply = await fetch(url, { cache: 'force-cache', ...how });
  if (!reply.ok || !reply.headers.get('content-type')?.startsWith('text/css')) return false;
  entry.text = await reply.text();
  entry.url = reply.url;
  return true;
}

/** The worker has no such sheet for us, and the browser has not either. */
const isNothing = (reason: string) => /^(?:type|http 404|http 410)$/.test(reason);

async function load(entry: SheetText, url: string, isNested: boolean) {
  try {
    const isOwn = new URL(url).origin === self.origin;
    if (isOwn && (await ask(entry, url, { credentials: 'same-origin' }))) return;
    // nothing tells whether the browser has loaded what the sheet of another site imports
    if (!(isNested ? mayAsk(url) : await untilKnown(url))) {
      entry.text = '';
      // the page can try again
      if (!isNested) texts.delete(url);
      return;
    }
    const reply = await send<'css.fetch'>({ t: 'css.fetch', url });
    if (reply.ok) {
      entry.text = reply.text;
      entry.url = reply.finalUrl;
    } else if (isNothing(reply.reason)) entry.text = '';
    else if (reply.reason === 'redirect') {
      // the worker follows no redirect: only the page's own rules say where it may lead
      await ask(entry, url, { credentials: 'omit' });
    }
  } catch {
    // no text: the sheet counts as failed
  }
}

/**
 * The text of a style sheet by its absolute URL. Fetched once per document. `isNested`: the address
 * stands in another text of this kind.
 */
export function textOf(url: string, isNested = false): SheetText {
  let entry = texts.get(url);
  if (!entry) {
    const fresh: SheetText = { url, text: null, done: false, ready: Promise.resolve() };
    fresh.ready = load(fresh, url, isNested).then(() => void (fresh.done = true));
    texts.set(url, (entry = fresh));
  }
  return entry;
}

let lab: Document | undefined;
const parsed = new WeakMap<SheetText, CSSStyleSheet>();

/**
 * The rules of a fetched text. They are parsed in a document that is shown nowhere and loads
 * nothing, because a constructed sheet drops @import rules.
 */
export function parseText(entry: SheetText): CSSStyleSheet {
  let sheet = parsed.get(entry);
  if (!sheet) {
    lab ??= document.implementation.createHTMLDocument('');
    const style = lab.createElement('style');
    style.textContent = entry.text;
    lab.head.append(style);
    sheet = style.sheet!;
    style.remove();
    parsed.set(entry, sheet);
  }
  return sheet;
}
