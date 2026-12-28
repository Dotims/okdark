import type { Reply, Request, MessageType } from './messages.ts';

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

export const send = <T extends MessageType>(message: Request<T>): Promise<Reply<T>> =>
  chrome.runtime.sendMessage(message);

async function load(entry: SheetText, url: string) {
  try {
    if (new URL(url).origin === self.origin) {
      const reply = await fetch(url, { credentials: 'same-origin', cache: 'force-cache' });
      if (reply.ok) {
        entry.text = await reply.text();
        entry.url = reply.url;
        return;
      }
    }
    const reply = await send<'css.fetch'>({ t: 'css.fetch', url });
    if (reply.ok) {
      entry.text = reply.text;
      entry.url = reply.finalUrl;
    }
  } catch {
    // no text: the sheet counts as failed
  }
}

/** The text of a style sheet by its absolute URL. Fetched once per document. */
export function textOf(url: string): SheetText {
  let entry = texts.get(url);
  if (!entry) {
    const fresh: SheetText = { url, text: null, done: false, ready: Promise.resolve() };
    fresh.ready = load(fresh, url).then(() => void (fresh.done = true));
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
