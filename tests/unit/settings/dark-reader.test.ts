import { describe, expect, it } from 'vitest';
import { importDarkReader } from '../../../src/core/settings/dark-reader.ts';
import { migrate } from '../../../src/core/settings/migrate.ts';
import sample from './dark-reader-export.json' with { type: 'json' };

const off = { mode: 'off' };
const forced = { mode: 'smart', forceSmart: true };

describe('importDarkReader', () => {
  it('reads an exported file', () => {
    const result = importDarkReader(sample);
    expect(result.changes).toEqual({
      listMode: 'off-list',
      sites: {
        'example.com': off,
        'www.example.com': off,
        'example.org': off,
        'example.edu': off,
        localhost: off,
        '[::1]': off,
        '192.168.1.10': off,
        'secure.example': off,
        'exact.example': off,
        'slash.example': off,
        'dark.example.net': forced,
        'app.example.org': forced,
        'shared.example': forced,
      },
    });
    expect(result.imported).toEqual(Object.keys(result.changes.sites));
    expect(result.skipped).toEqual([
      { pattern: 'example.com/admin', reason: 'path' },
      { pattern: 'news.example$', reason: 'path' },
      { pattern: '/home/user/page.html', reason: 'path' },
      { pattern: '/^https:\\/\\/([a-z]+\\.)?regex\\.example/', reason: 'regular expression' },
      { pattern: 'google.*', reason: 'wildcard' },
      { pattern: 'mail.*.example', reason: 'wildcard' },
      { pattern: 'chrome:', reason: 'not a hostname' },
      { pattern: 'not a host', reason: 'not a hostname' },
    ]);
  });

  it('gives rules that are valid settings already', () => {
    const { changes } = importDarkReader(sample);
    expect(migrate(changes)).toMatchObject(changes);
  });

  it('turns "off unless listed" into the list mode on-list', () => {
    const { changes } = importDarkReader({
      enabledByDefault: false,
      enabledFor: ['a.com', 'both.com'],
      disabledFor: ['b.com', 'both.com'],
    });
    expect(changes).toEqual({
      listMode: 'on-list',
      sites: { 'a.com': { mode: 'smart' }, 'b.com': off, 'both.com': { mode: 'smart' } },
    });
  });

  it('reads the older format with one list', () => {
    const lists = { siteList: ['a.com'], siteListEnabled: ['b.com'] };
    expect(importDarkReader({ ...lists, applyToListedOnly: false }).changes).toEqual({
      listMode: 'off-list',
      sites: { 'a.com': off, 'b.com': forced },
    });
    expect(importDarkReader({ ...lists, applyToListedOnly: true }).changes).toEqual({
      listMode: 'on-list',
      sites: { 'a.com': { mode: 'smart' } },
    });
  });

  it('takes the newer lists when a file has both formats', () => {
    const file = { siteList: ['old.com'], applyToListedOnly: true, disabledFor: ['new.com'] };
    expect(importDarkReader(file).changes.sites).toEqual({ 'new.com': off });
  });

  it('changes no list mode when the file does not say how it is', () => {
    const none = { changes: { sites: {} }, imported: [], skipped: [] };
    for (const raw of [undefined, null, 1, 'x', [], {}, { v: 1, sites: {} }]) {
      expect(importDarkReader(raw)).toEqual(none);
    }
    expect(importDarkReader({ disabledFor: ['a.com'] }).changes).toEqual({
      sites: { 'a.com': off },
    });
    expect(importDarkReader({ siteList: ['a.com'] }).changes).toEqual({ sites: { 'a.com': off } });
  });

  it('survives lists that are no lists of strings', () => {
    const sites = (disabledFor: unknown) => importDarkReader({ disabledFor }).changes.sites;
    expect(sites({ 0: 'a.com', 1: 'b.com' })).toEqual({ 'a.com': off, 'b.com': off });
    expect(importDarkReader({ disabledFor: [null, 1, '', {}, ['b.com'], ' a.com '] })).toEqual({
      changes: { sites: { 'a.com': off } },
      imported: ['a.com'],
      skipped: [],
    });
    for (const wrong of [null, 'a.com', 5, true]) expect(sites(wrong)).toEqual({});
  });

  it.each([
    ['*://a.com', 'a.com'],
    ['http://a.com:*', 'a.com'],
    ['*.com', 'com'],
    ['a.com:8080/', 'a.com'],
  ])('reads %s as %s', (pattern, host) => {
    expect(importDarkReader({ disabledFor: [pattern] }).imported).toEqual([host]);
  });

  it.each([
    ['/a/', 'regular expression'],
    ['//', 'path'],
    ['a.com/*', 'path'],
    ['a.com:80/x', 'path'],
    ['^a.com$', 'path'],
    ['*', 'wildcard'],
    ['*.*', 'wildcard'],
    ['file:///home/page.html', 'not a hostname'],
    ['chrome://settings', 'not a hostname'],
    ['chrome-extension://abc', 'not a hostname'],
    ['about:', 'not a hostname'],
    ['a.com:x', 'not a hostname'],
    ['a..com', 'not a hostname'],
    ['__proto__', 'not a hostname'],
    ['bücher.example', 'not a hostname'],
  ])('skips %s: %s', (pattern, reason) => {
    expect(importDarkReader({ disabledFor: [pattern] })).toMatchObject({
      imported: [],
      skipped: [{ pattern, reason }],
    });
  });
});
