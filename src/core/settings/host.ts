const LABEL = /^[a-z0-9_-]{1,63}$/;
const NUMBER = /^(\d+|0x[0-9a-f]*)$/;

const isIpv4 = (labels: string[]) =>
  labels.length === 4 && labels.every((l) => String(Number(l)) === l && Number(l) < 256);

/** The 8 groups of an IPv6 address in hex notation, or null. */
export function ipv6Groups(address: string): number[] | null {
  const halves = address
    .split('::')
    .map((half) =>
      half === ''
        ? []
        : half.split(':').map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN)),
    );
  const [head = [], tail] = halves;
  const zeros = 8 - head.length - (tail?.length ?? 0);
  if (halves.length > 2 || (tail ? zeros < 1 : zeros !== 0)) return null;
  const groups = tail ? [...head, ...Array<number>(zeros).fill(0), ...tail] : head;
  return groups.includes(NaN) ? null : groups;
}

/** A hostname the way location.hostname gives it (lower case, no port), or null when it cannot be one. */
export function toHost(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const host = raw.trim().toLowerCase().replace(/\.$/, '');
  if (host.startsWith('['))
    return host.endsWith(']') && ipv6Groups(host.slice(1, -1)) ? host : null;
  const labels = host.split('.');
  if (host.length > 253 || host === '__proto__' || !labels.every((l) => LABEL.test(l))) return null;
  // The URL parser takes a name that ends in a number for an IPv4 address, or refuses it.
  return NUMBER.test(labels.at(-1)!) && !isIpv4(labels) ? null : host;
}
