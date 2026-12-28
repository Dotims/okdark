import { describe, expect, it } from 'vitest';
import { isPrivateHost, refusal } from '../../../src/background/fetch-file.ts';

describe('isPrivateHost', () => {
  // Through the URL parser, as in the worker: it turns every way to write an address into one.
  const isPrivate = (host: string) => isPrivateHost(new URL(`http://${host}/`).hostname);

  it.each([
    'localhost',
    'LOCALHOST.',
    'app.localhost',
    'nas.local',
    'nas.local.',
    'router',
    'wiki.corp',
    'a.b.internal',
    'printer.home.arpa',
    '0.0.0.0',
    '10.0.0.1',
    '10.255.255.255',
    '100.64.0.1',
    '100.127.255.255',
    '127.0.0.1',
    '127.255.0.3',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.0.1',
    // The same addresses in other clothes.
    '2130706433',
    '0177.0.0.1',
    '0x7f.0.0.1',
    '0x7f000001',
    '127.1',
    '10.1',
    '3232235777',
    '0300.0250.1.1',
    '127。0。0。1',
    '%31%32%37.0.0.1',
    '[::1]',
    '[::]',
    '[0:0:0:0:0:0:0:1]',
    '[::ffff:127.0.0.1]',
    '[::ffff:c0a8:0101]',
    '[::ffff:10.0.0.1]',
    '[::127.0.0.1]',
    '[64:ff9b::192.168.1.1]',
    // A translator of the network's own (RFC 8215).
    '[64:ff9b:1::808:808]',
    '[64:ff9b::1:808:808]',
    '[fc00::1]',
    '[fdff:ffff::1]',
    '[fe80::1]',
    '[febf::1]',
    '[fec0::1]',
  ])('%s is private', (host) => {
    expect(isPrivate(host)).toBe(true);
  });

  it.each([
    'example.com',
    'example.com.',
    'localhost.example.com',
    'local.example.com',
    'mylocal.com',
    'notlocal',
    '1.1.1.1',
    '9.255.255.255',
    '11.0.0.1',
    '100.63.255.255',
    '100.128.0.1',
    '126.255.255.255',
    '128.0.0.1',
    '169.253.1.1',
    '169.255.1.1',
    '172.15.255.255',
    '172.32.0.1',
    '192.167.255.255',
    '192.169.0.1',
    '193.168.0.1',
    '[2001:4860:4860::8888]',
    '[::ffff:8.8.8.8]',
    '[64:ff9b::8.8.8.8]',
    '[64:1::7f00:1]',
    '[65:ff9b::7f00:1]',
    '[1::ffff:7f00:1]',
    '[1::7f00:1]',
    '[0:0:0:0:1:0:7f00:1]',
    '[::1:7f00:1]',
    '[fbff::1]',
    '[fe00::1]',
    '[fe7f::1]',
    '[ff02::1]',
  ])('%s is %s', (host) => {
    // A name without a dot cannot be public.
    expect(isPrivate(host)).toBe(host === 'notlocal');
  });

  it('takes an address it cannot read for private', () => {
    expect(isPrivateHost('[junk]')).toBe(true);
  });
});

describe('refusal', () => {
  const page = 'https://example.com';

  it.each([
    ['https://cdn.example.net/a.css', page],
    ['https://cdn.example.net:8443/a.css', page],
    ['http://cdn.example.net/a.css', 'http://example.com'],
    ['http://cdn.example.net/a.css', 'file://'],
    ['https://cdn.example.net/a.css', 'null'],
    // The page itself lives there.
    ['http://192.168.1.1/a.css', 'http://192.168.1.1'],
    ['http://localhost:4000/a.css', 'http://localhost:3000'],
    ['https://localhost:4000/a.css', 'https://localhost'],
    ['http://[::1]:4000/a.css', 'http://[::1]'],
  ])('lets %s through for %s', (url, origin) => {
    expect(refusal(url, origin)).toBeNull();
  });

  it.each([
    ['', page, 'bad url'],
    ['/a.css', page, 'bad url'],
    ['https://', page, 'bad url'],
    ['http://1.2.3.4.5/', 'http://example.com', 'bad url'],
    ['file:///etc/passwd', page, 'scheme'],
    ['data:text/css,a{}', page, 'scheme'],
    ['blob:https://example.com/1', page, 'scheme'],
    ['ftp://example.com/a.css', page, 'scheme'],
    ['chrome-extension://abc/a.css', page, 'scheme'],
    ['javascript:0', page, 'scheme'],
    ['https://user@cdn.example.net/a.css', page, 'credentials'],
    ['https://:pass@cdn.example.net/a.css', page, 'credentials'],
    ['http://cdn.example.net/a.css', page, 'insecure'],
    ['http://example.com/a.css', page, 'insecure'],
    ['http://cdn.example.net/a.css', 'null', 'insecure'],
    ['https://127.0.0.1/a.css', page, 'private host'],
    ['https://127.0.0.1/a.css', 'null', 'private host'],
    ['http://localhost/a.css', 'file://', 'private host'],
    ['http://2130706433/a.css', 'http://example.com', 'private host'],
    ['http://[::ffff:7f00:1]/a.css', 'http://example.com', 'private host'],
    ['http://192.168.1.2/a.css', 'http://192.168.1.1', 'private host'],
    ['http://127.0.0.1/a.css', 'http://localhost', 'private host'],
    ['http://nas.local/a.css', 'http://example.com', 'private host'],
  ])('refuses %s for %s: %s', (url, origin, reason) => {
    expect(refusal(url, origin)).toBe(reason);
  });
});
