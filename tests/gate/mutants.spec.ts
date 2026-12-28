import { expect, test } from '@playwright/test';
import { ENGINE, mutantSource } from '../browser/engine.ts';
import { describeBroken, firstBroken } from '../browser/gate-fuzz.ts';
import { PRODUCT_MUTANTS, REFERENCE_MUTANTS } from './mutants.ts';

const MUTANTS = { product: PRODUCT_MUTANTS, reference: REFERENCE_MUTANTS, file: [] }[ENGINE];

test('the gate has mutants', () => {
  test.skip(ENGINE === 'file', 'only the product and the reference engine have a list of mutants');
  expect(
    MUTANTS.length,
    'PRODUCT_MUTANTS in tests/gate/mutants.ts is empty: until it names the 15 parts of gate.ts and judge.ts, nothing proves that the gate fuzz notices a broken gate (M2 task 18)',
  ).toBeGreaterThan(0);
});

for (const mutant of MUTANTS) {
  test(`mutant caught: ${mutant.name}`, async ({ page }) => {
    const broken = await firstBroken(page, await mutantSource(mutant), { seed: 1, cases: 2000 });
    expect(broken, 'SURVIVED: the gate fuzz does not notice that this part is gone').toBeDefined();
    console.log(`  ${describeBroken(broken!)}`);
  });
}
