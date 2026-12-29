import { describe, expect, it } from 'vitest';
import { coverOf, pageOf, parseHost, partsOf, shortHost } from '../../../src/ui/hosts.ts';

describe('pageOf', () => {
  it.each([
    ['https://docs.google.com/a?b#c', { kind: 'site', host: 'docs.google.com' }],
    ['http://localhost:3000/', { kind: 'site', host: 'localhost' }],
    ['https://chrome.google.com/webstores', { kind: 'site', host: 'chrome.google.com' }],
    ['file:///home/me/page.html', { kind: 'file' }],
    ['chrome://version/', { kind: 'closed' }],
    ['chrome-extension://abc/popup.html', { kind: 'closed' }],
    ['about:blank', { kind: 'closed' }],
    ['https://chromewebstore.google.com/detail/x', { kind: 'closed' }],
    ['https://chrome.google.com/webstore/category/a', { kind: 'closed' }],
    ['not an address', { kind: 'closed' }],
    [undefined, { kind: 'closed' }],
  ])('%s', (url, page) => {
    expect(pageOf(url)).toEqual(page);
  });
});

describe('parseHost', () => {
  it.each([
    ['Example.com', 'example.com'],
    ['  https://docs.google.com/document/d/1?a=b  ', 'docs.google.com'],
    ['example.com:8080/x', 'example.com'],
    ['*.figma.com', 'figma.com'],
    ['.figma.com', 'figma.com'],
    ['example.com.', 'example.com'],
    ['localhost:5173', 'localhost'],
    ['http://nas/photos', 'nas'],
    ['192.168.0.1', '192.168.0.1'],
    ['[::1]:80', '[::1]'],
    ['żółw.pl', 'xn--w-uga1v8h.pl'],
  ])('reads %s', (text, host) => {
    expect(parseHost(text)).toBe(host);
  });

  it.each([
    '',
    '  ',
    'google',
    'http://__proto__/',
    'http://1/',
    '*',
    '*.*',
    'a b.com',
    '1',
    '12.5',
    'chrome://flags',
    'file:///a',
    '/x/',
  ])('finds no host in "%s"', (text) => {
    expect(parseHost(text)).toBeNull();
  });
});

describe('shortHost', () => {
  it('keeps a host that fits', () => {
    expect(shortHost('github.com', 10)).toBe('github.com');
  });

  it('cuts the start, because the end says whose site it is', () => {
    const short = shortHost('a-very-long-name.customer.example.com', 20);
    expect(short).toBe('…ustomer.example.com');
    expect(short).toHaveLength(20);
  });
});

describe('partsOf', () => {
  it.each([
    ['docs.my-site.com', ['docs.', 'my-', 'site.', 'com']],
    ['[2001:db8::7334]', ['[2001:', 'db8:', ':', '7334]']],
    ['localhost', ['localhost']],
  ])('lets %s break after its dots, hyphens and colons', (host, parts) => {
    expect(partsOf(host)).toEqual(parts);
  });
});

describe('coverOf', () => {
  const off = { mode: 'off' } as const;
  const smart = { mode: 'smart' } as const;

  it('gives a host without a rule to itself', () => {
    expect(coverOf({}, 'docs.google.com')).toEqual({
      owner: 'docs.google.com',
      rule: undefined,
      parent: null,
    });
  });

  it('names the parent domain whose rule decides', () => {
    expect(coverOf({ 'google.com': off }, 'a.docs.google.com')).toEqual({
      owner: 'google.com',
      rule: off,
      parent: null,
    });
  });

  it('names the parent rule that an own rule hides', () => {
    expect(coverOf({ 'google.com': off, 'docs.google.com': smart }, 'docs.google.com')).toEqual({
      owner: 'docs.google.com',
      rule: smart,
      parent: { host: 'google.com', rule: off },
    });
  });

  it('knows a host without a dot', () => {
    expect(coverOf({ localhost: off }, 'localhost').parent).toBeNull();
  });
});
