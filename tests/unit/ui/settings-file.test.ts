import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../../src/core/settings/schema.ts';
import type { Settings } from '../../../src/core/settings/schema.ts';
import {
  isDarkReaderFile,
  readSettingsFile,
  settingsFileText,
} from '../../../src/ui/settings-file.ts';

const FULL: Settings = {
  v: 1,
  enabled: false,
  listMode: 'on-list',
  sites: {
    'docs.google.com': { mode: 'off' },
    localhost: { mode: 'smart', forceSmart: true, params: { A: 0.1 } },
    '192.168.0.1': { mode: 'smart', leaveNative: true },
    nas: { mode: 'off' },
    'rossmann.pl': { mode: 'invert' },
  },
  preset: 'oled',
  params: { T: 0.9, FU: 0 },
  detectNativeDark: false,
  processImages: false,
  onlyWhenSystemDark: true,
};

describe('settings file', () => {
  it('gives equal settings after an export and an import', () => {
    expect(readSettingsFile(JSON.parse(settingsFileText(FULL)))).toEqual({
      settings: FULL,
      skipped: [],
    });
  });

  it('is only taken from a file of ours', () => {
    for (const json of [null, 'x', [], {}, { v: 2, sites: {} }, { v: 1 }, { v: 1, sites: [] }]) {
      expect(readSettingsFile(json), JSON.stringify(json)).toBeNull();
    }
  });

  it('puts a default in the place of what makes no sense', () => {
    const json = {
      v: 1,
      sites: {},
      enabled: 'yes',
      listMode: 'both',
      preset: 'toString',
      params: { A: 9, K: 'x', T: 0.9, extra: 1 },
      unknown: true,
    };
    expect(readSettingsFile(json)?.settings).toEqual({
      ...DEFAULT_SETTINGS,
      params: { A: 0.35, T: 0.9 },
    });
  });

  it('skips a site it cannot read and says why', () => {
    const sites = JSON.parse(
      '{"https://Example.com/a":{"mode":"off"},"__proto__":{"mode":"off"},"a.com":{"mode":"x"},"b.com":1}',
    );
    const file = readSettingsFile({ v: 1, sites });
    expect(file?.settings.sites).toEqual({ 'example.com': { mode: 'off' } });
    expect(file?.skipped).toEqual([
      { pattern: '__proto__', reason: 'not a hostname' },
      { pattern: 'a.com', reason: 'no mode' },
      { pattern: 'b.com', reason: 'no mode' },
    ]);
  });
});

it('tells a Dark Reader file by its site lists', () => {
  expect(isDarkReaderFile({ enabledFor: [], disabledFor: [] })).toBe(true);
  expect(isDarkReaderFile({ siteList: [] })).toBe(true);
  expect(isDarkReaderFile({ applyToListedOnly: true })).toBe(true);
  expect(isDarkReaderFile(FULL)).toBe(false);
  expect(isDarkReaderFile(null)).toBe(false);
});
