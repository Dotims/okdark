import { describe, expect, it } from 'vitest';
import { cleanProbe, readProbe } from '../../../harness/probe.mjs';

const EMPTY = {
  status: {
    mode: null,
    verdict: null,
    native: false,
    chromeFlag: false,
    rival: false,
    degraded: false,
    gaveUp: false,
    counts: {},
  },
  marks: {},
  work: {},
};

describe('the report of the engine', () => {
  it('keeps what the engine writes', () => {
    const status = { ...EMPTY.status, mode: 'smart', verdict: 'light', degraded: true };
    const probe = {
      status: { ...status, counts: { ok: 2, failed: 0, asked: 1, rules: 90 } },
      marks: { gate: 12.5, flushed: 30 },
      work: { walks: 3, rules: 90, renders: 3, edits: 0, ms: 4.2, walkMs: 2.5, drawMs: 1.5 },
    };
    expect(cleanProbe({ t0: 1, ...probe })).toEqual(probe);
  });

  it('takes known names and finite numbers only', () => {
    const { status, marks, work } = cleanProbe({
      status: {
        mode: '\u001b[2J',
        verdict: { v: 'dark' },
        native: 'yes',
        counts: { failed: '3', lost: 'x', rules: null, asked: Infinity, evil: 1, ok: {} },
      },
      marks: { gate: 1, '\u001b[31m': 2 },
      work: { walks: [4], renders: NaN, evil: 1 },
    });
    expect(status).toEqual({ ...EMPTY.status, counts: { failed: 3 } });
    expect(marks).toEqual({ gate: 1 });
    expect(work).toEqual({ walks: 4 });
  });

  it('accepts that parts are missing or are something else', () => {
    for (const raw of [{}, { status: null }, { status: 'x', marks: 7, work: 'y' }, 5, 'text']) {
      expect(cleanProbe(raw)).toEqual(EMPTY);
    }
  });

  it('is null where nothing was written', async () => {
    expect(await readProbe({ evaluate: async () => null })).toBe(null);
    expect(await readProbe({ evaluate: async () => ({ t0: 1 }) })).toEqual(EMPTY);
  });
});
