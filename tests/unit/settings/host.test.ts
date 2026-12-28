import { describe, expect, it } from 'vitest';
import { ipv6Groups, toHost } from '../../../src/core/settings/host.ts';

describe('toHost', () => {
  it.each([
    'example.com',
    'a.b.example.com',
    'localhost',
    'com',
    'xn--bcher-kva.example',
    'under_score.example.com',
    '-dash-.com',
    '127.0.0.1',
    '255.255.255.255',
    '[::1]',
    '[2001:db8::8:800:200c:417a]',
    '[1:2:3:4:5:6:7:8]',
    `${'a'.repeat(63)}.com`,
    'a.'.repeat(126) + 'a',
  ])('keeps %s', (host) => {
    expect(toHost(host)).toBe(host);
  });

  it.each([
    ['Example.COM', 'example.com'],
    ['  example.com\n', 'example.com'],
    ['example.com.', 'example.com'],
    ['[2001:DB8::1]', '[2001:db8::1]'],
  ])('repairs %j', (raw, host) => {
    expect(toHost(raw)).toBe(host);
  });

  it.each([
    '',
    ' ',
    '.',
    '.com',
    'a..b',
    'a.com..',
    'a b.com',
    'a/b',
    'a:80',
    'http://a.com',
    '*.a.com',
    '*',
    'bücher.example',
    '__proto__',
    `${'a'.repeat(64)}.com`,
    'a.'.repeat(126) + 'aa',
    // The URL parser reads or refuses these as IPv4 addresses: no page has such a hostname.
    '1',
    '1.2.3',
    '1.2.3.4.5',
    '1.2.3.256',
    '01.2.3.4',
    '1.2.3.0x4',
    'a.0x',
    'a.1',
    '[::1',
    '[]',
    '[::1::]',
    '[1:2:3:4:5:6:7]',
    '[1:2:3:4:5:6:7::8]',
    '[::12345]',
    '[::127.0.0.1]',
    '[a.b]',
    null,
    undefined,
    1,
    {},
    ['a.com'],
  ])('refuses %j', (raw) => {
    expect(toHost(raw)).toBeNull();
  });

  it('gives exactly what the URL parser gives, or nothing', () => {
    // A fixed sequence: a failure has to repeat.
    let seed = 7;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const pieces = [
      ...['a', 'com', 'x-1', '_b', '-', '0', '1', '08', '255', '256', '0x1', '0xg', '1e3', ''],
      ...['::', ':', '[', ']', 'ffff', '10', 'A', '%', ' '],
    ];
    const wrong: string[] = [];
    let kept = 0;
    for (let i = 0; i < 40_000; i++) {
      const parts = Array.from({ length: 1 + next(5) }, () => pieces[next(pieces.length)]);
      const raw = next(6) === 0 ? `[${parts.join(':')}]` : parts.join('.');
      const host = toHost(raw);
      if (host === null) continue;
      kept++;
      // IPv6 may be written longer than needed. Everything else is already what a page reports.
      const url = new URL(`https://${host}/`);
      if (!host.startsWith('[') && url.hostname !== host) wrong.push(`${raw} gave ${host}`);
    }
    expect(wrong).toEqual([]);
    expect(kept).toBeGreaterThan(1000);
  });
});

describe('ipv6Groups', () => {
  it.each([
    ['::', [0, 0, 0, 0, 0, 0, 0, 0]],
    ['::1', [0, 0, 0, 0, 0, 0, 0, 1]],
    ['fc00::', [0xfc00, 0, 0, 0, 0, 0, 0, 0]],
    ['::ffff:7f00:1', [0, 0, 0, 0, 0, 0xffff, 0x7f00, 1]],
    ['1:2:3:4:5:6:7:8', [1, 2, 3, 4, 5, 6, 7, 8]],
    ['1:2:3:4:5:6:7::', [1, 2, 3, 4, 5, 6, 7, 0]],
  ])('%s', (address, groups) => {
    expect(ipv6Groups(address)).toEqual(groups);
  });

  it.each(['', '1', ':::', '1:', 'g::', '1:2:3:4:5:6:7:8:9', '::1::', '-1::'])(
    'refuses %j',
    (address) => {
      expect(ipv6Groups(address)).toBeNull();
    },
  );
});
