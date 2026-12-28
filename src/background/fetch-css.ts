import type { FetchReply } from '../engine/messages.ts';
import { fetchFile } from './fetch-file.ts';

const LIMIT = 5 * 1024 * 1024;

/** Byte order mark, then the header, then @charset (where UTF-16 cannot be true), then UTF-8. */
export function decodeCss(bytes: Uint8Array, type: string): string {
  const start = String.fromCharCode(...bytes.subarray(0, 1024));
  const label = start.startsWith('\xef\xbb\xbf')
    ? 'utf-8'
    : (/;\s*charset="?([^\s;"]+)/i.exec(type)?.[1] ??
      /^@charset "(?!utf-16)([^"]*)";/i.exec(start)?.[1]);
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

type Options = { incognito?: boolean; limit?: number; timeout?: number };

/** The text of a style sheet for a document that may not read it itself. */
export async function fetchCss(
  target: string,
  origin: string,
  { incognito, limit = LIMIT, timeout }: Options = {},
): Promise<FetchReply> {
  const accept = /^text\/css\s*(;|$)/i;
  const file = await fetchFile(target, origin, { accept, limit, incognito, timeout });
  if (!file.ok) return file;
  return { ok: true, text: decodeCss(file.bytes, file.type), finalUrl: target };
}
