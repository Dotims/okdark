import { expect, test } from '@playwright/test';
import { bundle, pageUrl } from './engine.ts';

const LIVE = 'tests/browser/inject-live.ts';

test('a mirror that follows random edits equals a fresh walk after each of them', async ({
  page,
}) => {
  await page.goto(pageUrl('fuzz.html'));
  await page.evaluate(await bundle(LIVE));
  const result = await page.evaluate(() => window.__dmLive(1, 300, 12));
  const { steps, rewritten, walked, rules } = result;
  console.log(
    `${steps} steps, ${rewritten} full rewrites, ${walked} rules walked, ${rules} by fresh walks`,
  );
  expect(result.wrong.slice(0, 2)).toEqual([]);
  expect(steps).toBe(3600);
  expect(walked, 'only what changed is walked again').toBeLessThan(rules / 2);
});

test('the comparison notices an edit inside an at-rule that nobody reported', async ({ page }) => {
  await page.goto(pageUrl('fuzz.html'));
  await page.evaluate(await bundle(LIVE));
  const result = await page.evaluate(() => window.__dmLive(1, 30, 12, true));
  expect(result.wrong.length).toBeGreaterThan(0);
});
