import { expect, it } from 'vitest';
import { serial } from '../../../src/background/serial.ts';

it('runs jobs in order, one at a time, and goes on after a failure', async () => {
  const next = serial();
  const log: string[] = [];
  const job =
    (name: string, ms: number, fails = false) =>
    async () => {
      log.push(`${name} starts`);
      await new Promise((resolve) => setTimeout(resolve, ms));
      log.push(`${name} ends`);
      if (fails) throw new Error(name);
      return name;
    };
  const results = await Promise.allSettled([
    next(job('a', 6)),
    next(job('b', 1, true)),
    next(job('c', 0)),
  ]);
  expect(log).toEqual(['a starts', 'a ends', 'b starts', 'b ends', 'c starts', 'c ends']);
  expect(results.map(({ status }) => status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
});
