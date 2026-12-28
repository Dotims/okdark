import { test } from '@playwright/test';
import { engineSource } from '../browser/engine.ts';
import { checkGate } from '../browser/gate-fuzz.ts';

const RUNS = [
  { seed: 1, cases: 250_000, sure: 23_878, written: 859_371 },
  { seed: 2, cases: 250_000, sure: 24_206, written: 866_066 },
  { seed: 3, cases: 250_000, sure: 23_941, written: 856_972 },
];

for (const run of RUNS) {
  test(`gate fuzz: seed ${run.seed}, 250 000 texts`, async ({ browser }) => {
    await checkGate(browser, await engineSource(), run);
  });
}
