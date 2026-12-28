import { ipv6Groups } from '../core/settings/host.ts';
import type { FetchReply } from '../engine/messages.ts';

const LIMIT = 5 * 1024 * 1024;
const TIMEOUT = 30_000;

const isPrivateIpv4 = (a: number, b: number) =>
  [0, 10, 127].includes(a) ||
  (a === 100 && b >= 64 && b < 128) ||
  (a === 169 && b === 254) ||
  (a === 172 && b >= 16 && b < 32) ||
  (a === 192 && b === 168);

// localhost, mDNS, and the names that networks use inside (RFC 6762 appendix G, RFC 8375).
const PRIVATE_NAME = /(^|\.)(localhost|local|internal|intranet|private|corp|home|lan|home\.arpa)$/;

/** True for a hostname (as the URL parser writes it) that only the user's own network can reach. */
export function isPrivateHost(hostname: string): boolean {
  const host = hostname.replace(/\.$/, '');
  if (host.startsWith('[')) {
    const groups = ipv6Groups(host.slice(1, -1));
    if (!groups) return true;
    const [a = 0, b = 0, , , , f, high = 0] = groups;
    const isInside = isPrivateIpv4(high >> 8, high & 255);
    // An IPv4 address inside: "::a.b.c.d" (with "::1" and "::") and "::ffff:a.b.c.d".
    if (!groups.slice(0, 5).some(Boolean) && (!f || f === 0xffff)) return isInside;
    // NAT64: every prefix but the well-known one belongs to a network (RFC 8215).
    if (a === 0x64 && b === 0xff9b) return groups.slice(2, 6).some(Boolean) || isInside;
    return (a & 0xfe00) === 0xfc00 || (a & 0xff80) === 0xfe80;
  }
  const ipv4 = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(host);
  if (ipv4) return isPrivateIpv4(Number(ipv4[1]), Number(ipv4[2]));
  return !host.includes('.') || PRIVATE_NAME.test(host);
}

/** Why a document of this origin may not have this URL fetched, or null when it may. */
export function refusal(target: string, origin: string): string | null {
  const url = URL.parse(target);
  // An opaque origin ("null") has no host and gets the rules of an https page.
  const from = URL.parse(origin);
  if (!url) return 'bad url';
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'scheme';
  if (url.username || url.password) return 'credentials';
  if (url.protocol === 'http:' && (!from || from.protocol === 'https:')) return 'insecure';
  if (isPrivateHost(url.hostname) && url.hostname !== from?.hostname) return 'private host';
  return null;
}

/** The bytes of a body, or null as soon as there are more than the limit. */
async function read(body: ReadableStream<Uint8Array<ArrayBuffer>> | null, limit: number) {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for await (const chunk of body ?? []) {
    size += chunk.length;
    if (size > limit) return null;
    chunks.push(chunk);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

/** Byte order mark, then the header, then @charset (where UTF-16 cannot be true), then UTF-8. */
function decode(bytes: Uint8Array, type: string): string {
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

/** The text of a style sheet for a document that may not read it itself (docs/ARCHITECTURE.md section 8). */
export async function fetchCss(
  target: string,
  origin: string,
  { incognito = false, limit = LIMIT, timeout = TIMEOUT }: Options = {},
): Promise<FetchReply> {
  const no = (reason: string): FetchReply => ({ ok: false, reason });
  const refused = refusal(target, origin);
  if (refused) return no(refused);

  const stop = new AbortController();
  try {
    const response = await fetch(target, {
      // The checks above say nothing about where a redirect leads. The page can follow it itself.
      redirect: 'manual',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      // The worker runs in the normal profile: its HTTP cache must not learn what incognito visits.
      cache: incognito ? 'no-store' : 'default',
      signal: AbortSignal.any([stop.signal, AbortSignal.timeout(timeout)]),
    });
    if (response.type === 'opaqueredirect') return no('redirect');
    if (!response.ok) return no(`http ${response.status}`);
    const type = response.headers.get('content-type') ?? '';
    if (!/^text\/css\s*(;|$)/i.test(type)) return no('not text/css');
    if (Number(response.headers.get('content-length')) > limit) return no('too large');
    const bytes = await read(response.body, limit);
    if (!bytes) return no('too large');
    return { ok: true, text: decode(bytes, type), finalUrl: target };
  } catch (error) {
    return no(error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network');
  } finally {
    stop.abort();
  }
}
