import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../../src/core/settings/schema.ts';
import type { Counts, Status } from '../../../src/engine/messages.ts';
import { auditLine, count, statusLine } from '../../../src/ui/status-text.ts';

const COUNTS: Counts = {
  ok: 11,
  empty: 1,
  pending: 0,
  failed: 0,
  lost: 0,
  unscoped: 0,
  unclosed: 0,
  asked: 3,
  rules: 2140,
  roots: 1,
  mirrorChars: 48210,
  errors: 0,
};

const status = (change: Partial<Status> = {}, counts: Partial<Counts> = {}): Status => ({
  mode: 'smart',
  native: false,
  verdict: 'light',
  chromeFlag: false,
  rival: false,
  degraded: false,
  gaveUp: false,
  ...change,
  counts: { ...COUNTS, ...counts },
});

type Input = Parameters<typeof statusLine>[0];
const line = (change: Partial<Input>) =>
  statusLine({
    page: { kind: 'site', host: 'example.com' },
    settings: DEFAULT_SETTINGS,
    mode: 'smart',
    systemDark: true,
    status: status(),
    ...change,
  });

describe('statusLine', () => {
  it('counts the style sheets when all is well', () => {
    expect(line({})).toEqual({ tone: 'ok', text: '12 style sheets, all fine', plain: true });
    expect(line({ status: status({}, { ok: 1, empty: 0 }) }).text).toBe('1 style sheet, fine');
    expect(line({ status: status({}, { ok: 0, empty: 0 }) }).text).toBe(
      'No style sheets on this page',
    );
  });

  it('says what could not be read, and what keeps its colours', () => {
    expect(line({ status: status({ degraded: true }, { failed: 2 }) })).toEqual({
      tone: 'alert',
      text: '2 of 14 style sheets could not be read',
    });
    expect(
      line({ status: status({ degraded: true }, { failed: 1, lost: 1200, unscoped: 4 }) }).text,
    ).toBe('1 of 13 style sheets could not be read, 1,204 rules keep their own colours');
    expect(line({ status: status({ degraded: true }, { unclosed: 1 }) }).text).toBe(
      '1 rule keeps its own colours',
    );
    expect(line({ status: status({ degraded: true }) }).tone).toBe('alert');
  });

  it('names what stands in the way of the engine', () => {
    expect(line({ status: status({ chromeFlag: true }) })).toMatchObject({
      tone: 'alert',
      action: 'flag',
    });
    expect(line({ status: status({ rival: true }), isLeft: true }).text).toBe(
      'Dark Reader is on too, use only one',
    );
    expect(line({ status: status({ gaveUp: true }) }).tone).toBe('alert');
    expect(line({ status: null })).toMatchObject({ tone: 'alert', action: 'reload' });
  });

  it('is patient while the page answers, reads or follows a change', () => {
    expect(line({ status: undefined }).tone).toBe('busy');
    expect(line({ status: status({}, { pending: 3 }) }).text).toBe('Reading 3 of 15 style sheets');
    expect(line({ mode: 'invert' }).text).toBe('Switching over');
    expect(line({ mode: 'invert', stuck: true })).toEqual({
      tone: 'alert',
      text: 'The page has not changed',
      action: 'reload',
    });
    expect(line({ stuck: true }).tone).toBe('ok');
  });

  it('tells the modes apart', () => {
    expect(line({ mode: 'invert', status: status({ mode: 'invert' }) }).text).toBe(
      'The whole page is inverted',
    );
    expect(line({ isLeft: true }).text).toBe('This page is dark by itself');
    expect(line({ mode: 'off', status: null })).toMatchObject({
      tone: 'idle',
      text: 'The page keeps its own colours',
    });
  });

  it('is plain only where the page shows it, and never where something can be done', () => {
    const settings = { ...DEFAULT_SETTINGS, onlyWhenSystemDark: true };
    for (const change of [
      {},
      { mode: 'off', status: null },
      { mode: 'invert', status: status({ mode: 'invert' }) },
      { settings: { ...settings, enabled: false } },
    ] as const) {
      expect(line(change)).toMatchObject({ plain: true });
      expect(line(change)).not.toHaveProperty('action');
    }
    for (const [change, action] of [
      [{ mode: 'off', status: null, systemDark: false, settings }, 'anytime'],
      [{ status: null }, 'reload'],
      [{ status: status({ chromeFlag: true }) }, 'flag'],
    ] as const) {
      expect(line(change)).toMatchObject({ action });
      expect(line(change)).not.toHaveProperty('plain');
    }
    expect(line({ isLeft: true })).not.toHaveProperty('plain');
    expect(line({ page: { kind: 'closed' } })).not.toHaveProperty('plain');
    expect(line({ status: status({ degraded: true }) })).not.toHaveProperty('plain');
  });

  it('names the first reason why nothing runs', () => {
    const settings = { ...DEFAULT_SETTINGS, onlyWhenSystemDark: true };
    const quiet = { mode: 'off', status: null, systemDark: false } as const;
    expect(line({ ...quiet, settings }).text).toBe('Off while the system is light');
    expect(line({ ...quiet, settings, page: { kind: 'closed' } }).text).toBe(
      'Chrome runs no extensions on this page',
    );
    expect(line({ ...quiet, settings: { ...settings, enabled: false } }).text).toBe(
      'Off on every site',
    );
  });
});

describe('auditLine', () => {
  it('shows both numbers', () => {
    expect(auditLine({ samples: 212, below3: 4, worse: 1 })).toEqual({
      tone: 'alert',
      text: '4 of 212 texts hard to read, 1 worse than before',
    });
    expect(auditLine({ samples: 1500, below3: 0, worse: 0 })).toEqual({
      tone: 'ok',
      text: '0 of 1,500 texts hard to read, 0 worse than before',
    });
  });

  it('has words for a page without text and for no answer', () => {
    expect(auditLine({ samples: 0, below3: 0, worse: 0 }).tone).toBe('idle');
    expect(auditLine(null).tone).toBe('alert');
  });
});

it('separates the thousands of every number', () => {
  const failed = status({}, { ok: 1285, empty: 0, failed: 1012 });
  expect(line({ status: failed }).text).toBe('1,012 of 2,297 style sheets could not be read');
  const pending = status({}, { ok: 1285, empty: 0, pending: 1012 });
  expect(line({ status: pending }).text).toBe('Reading 1,012 of 2,297 style sheets');
  expect(auditLine({ samples: 12840, below3: 1204, worse: 1018 }).text).toBe(
    '1,204 of 12,840 texts hard to read, 1,018 worse than before',
  );
});

it('count agrees with its noun', () => {
  expect([0, 1, 2, 1200].map((n) => count(n, 'site'))).toEqual([
    '0 sites',
    '1 site',
    '2 sites',
    '1,200 sites',
  ]);
});
