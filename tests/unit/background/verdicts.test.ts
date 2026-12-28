import { describe, expect, it } from 'vitest';
import { withVerdict } from '../../../src/background/verdicts.ts';

describe('withVerdict', () => {
  it('stores a verdict with the time of the worker', () => {
    expect(withVerdict(undefined, 'a.com', 'dark', 5)).toEqual({ 'a.com': { v: 'dark', at: 5 } });
  });

  it('does not store a first "light": no entry says the same', () => {
    expect(withVerdict({}, 'a.com', 'light', 5)).toEqual({});
    const dark = { 'a.com': { v: 'dark', at: 1 } };
    expect(withVerdict(dark, 'a.com', 'light', 5)).toEqual({ 'a.com': { v: 'light', at: 5 } });
  });

  it('drops the oldest hosts over the limit', () => {
    const known = { b: { v: 'dark', at: 2 }, a: { v: 'dark', at: 1 }, c: { v: 'light', at: 3 } };
    expect(Object.keys(withVerdict(known, 'd', 'dark', 4, 3)).sort()).toEqual(['b', 'c', 'd']);
    // A host that is seen again is new.
    const again = withVerdict(known, 'a', 'dark', 4, 3);
    expect(Object.keys(withVerdict(again, 'd', 'dark', 5, 3)).sort()).toEqual(['a', 'c', 'd']);
  });

  it('holds 500 hosts', () => {
    const known = Array.from({ length: 505 }, (_, at) => [`h${at}.com`, { v: 'dark', at }]);
    const hosts = Object.keys(withVerdict(Object.fromEntries(known), 'new.com', 'dark', 505));
    expect(hosts).toHaveLength(500);
    expect(hosts).toContain('new.com');
    expect(hosts).not.toContain('h5.com');
    expect(hosts).toContain('h6.com');
  });

  it('drops junk, and a time from the future is now', () => {
    const junk = {
      ok: { v: 'light', at: 9e15 },
      a: { v: 'grey', at: 1 },
      b: { v: 'dark', at: '1' },
      c: null,
      d: 'dark',
    };
    expect(withVerdict(junk, 'x', 'dark', 10)).toEqual({
      ok: { v: 'light', at: 10 },
      x: { v: 'dark', at: 10 },
    });
    for (const raw of [null, 5, 'x', []]) expect(withVerdict(raw, 'x', 'light', 1)).toEqual({});
  });

  it('takes "__proto__" for an ordinary name', () => {
    const verdicts = withVerdict({}, '__proto__', 'dark', 1);
    expect(Object.keys(verdicts)).toEqual(['__proto__']);
    expect(Object.getPrototypeOf(verdicts)).toBe(Object.prototype);
  });
});
