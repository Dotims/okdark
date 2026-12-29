import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { hold, needsCurtain, startCountdown } from '../../../src/engine/curtain.ts';

let lag = 0;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('performance', { now: () => Date.now() - lag, getEntriesByName: () => [] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('the cover goes when its time is over, also when the clock is a little behind the timer', () => {
  hold('a sheet that never comes');
  expect(needsCurtain('waiting')).toBe(true);
  const seen: boolean[] = [];
  startCountdown(() => seen.push(needsCurtain('smart')));
  expect(needsCurtain('smart')).toBe(true);
  // measured in Chrome 161: 31 of 6000 timers
  lag = 0.1;
  vi.advanceTimersByTime(1600);
  expect(seen).toEqual([false]);
});
