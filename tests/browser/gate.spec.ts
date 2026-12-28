import { test } from '@playwright/test';
import { engineSource } from './engine.ts';
import { checkGate } from './gate-fuzz.ts';

test('gate fuzz: 60 000 texts', async ({ browser }) => {
  test.setTimeout(240_000);
  const run = { seed: 1, cases: 60_000, sure: 5699, written: 207_217 };
  await checkGate(browser, await engineSource(), run);
});
