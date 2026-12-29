import { expect, type Page, test } from '@playwright/test';
import { bundle, pageUrl } from './engine.ts';

// The text of a linked sheet is asked for only when the browser has lost a shorthand of it. When it
// is there, only the rules that need it are walked again (docs/REWRITE-RULES.md R25).

const LOSSY = 'background: var(--s); background-size: 3px';

test.beforeEach(async ({ page }) => {
  await page.goto(pageUrl('fuzz.html'));
  await page.evaluate(await bundle('tests/browser/inject-recover.ts'));
});

const recover = (page: Page, css: string) => page.evaluate((css) => window.__dmRecover(css), css);

test('what was lost is written as if the text had been there from the start', async ({ page }) => {
  const result = await recover(
    page,
    `.a { --s: #fff; --l: #ddd }
    .b { ${LOSSY} }
    .c { background-color: #fff; border-top-color: #ddd }
    @media (min-width: 1px) {
      .d { color: #333 }
      @supports (color: red) {
        .e { border: 1px solid var(--l); border-top-width: 2px }
        .b { background: var(--l); background-size: 3px }
      }
      .d { color: #444 }
    }
    @media (min-width: 2px) { .d { color: #333 } }
    .b { ${LOSSY} }
    .f { color: #333; &:hover { ${LOSSY} } }
    .g { background: rgb(9, 9, 9) }`,
  );
  expect(result.after).toBe(result.whole);
  expect(result.after).not.toBe(result.first);
  expect(result.lost).toEqual([5, 0, 0]);
  expect(result.rules).toEqual([12, 12, 12]);
  expect(result.again).toBe(5);
});

test('a rule that lacks a reset by then is walked again too', async ({ page }) => {
  const result = await recover(
    page,
    `.a { --x: 1px; --y: 2px } .b { --x: 3px } .c { --y: 4px } @layer q { .d { --x: 5px } }
    .e { --x: #fff } .f { --x: 6px } .g { ${LOSSY} }`,
  );
  expect(result.after).toBe(result.whole);
  expect(result.again, '.a, .b, .d and .g').toBe(4);
});

test('the first definition with parts gets resets for the parts that it lacks', async ({
  page,
}) => {
  const result = await recover(
    page,
    `.a { --l: #fff } .b { --z: 1px solid var(--l) } .c { --l: #ddd } .g { ${LOSSY} }`,
  );
  expect(result.after).toBe(result.whole);
  expect(result.after).toContain('--z--dmbgi:initial');
  expect(result.again, '.b and .g').toBe(2);
});

test('a line still knows the background of a rule that is not walked again', async ({ page }) => {
  const line = 'border: 6px solid var(--l); border-top-width: 2px';
  const result = await recover(
    page,
    `.a { --l: #fff } .b::before { ${line} } .c { color: #333 } .b { background-color: #0d6efd }`,
  );
  expect(result.after).toBe(result.whole);
  expect(result.again).toBe(1);
});

test('the same for random sheets', async ({ page }) => {
  let seed = 7;
  const random = (n: number) => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return Math.floor((seed / 0x80000000) * n);
  };
  const pick = <T>(list: T[]) => list[random(list.length)]!;
  const BLOCKS = [
    LOSSY,
    'background: var(--l); background-size: 3px',
    'border: 1px solid var(--l); border-left-style: dotted',
    'outline: 2px solid var(--l); outline-offset: 1px; outline-width: 3px',
    'background-color: #fff; color: #333',
    'border-top-color: #ddd',
    'background-color: var(--s)',
    'display: block',
    '--x: 1px',
    '--y: 2px; --z: 1px solid var(--l)',
    '--z: 3px; color: #333',
    `color: #333; &:hover { ${LOSSY} }`,
    '--x: 4px; &:hover { --y: 5px }',
  ];
  const GROUPS = ['@media (min-width: 1px)', '@layer q', '@supports (color: red)', '@layer q.r'];
  const SELECTORS = ['.a', '.b', '.a .x', '.b::before', '.a, .b'];
  const rule = (): string => {
    const kind = random(40);
    if (kind === 0) return `.c { ${pick(['--x', '--y', '--z'])}: #fff }`;
    if (kind === 1) return '@keyframes k { from { --x: 1px; color: #333 } to { color: #fff } }';
    if (kind > 7) return `${pick(SELECTORS)} { ${pick(BLOCKS)} }`;
    return `${pick(GROUPS)} { ${rule()} ${rule()} ${rule()} }`;
  };
  const sum = { rules: 0, again: 0, changed: 0 };
  for (let i = 0; i < 150; i++) {
    const list = Array.from({ length: 1 + random(40) }, rule);
    const css = `:root { --s: #fff; --l: #ddd } ${list.join('\n')}`;
    const result = await recover(page, css);
    expect(result.after, css).toBe(result.whole);
    expect(result.lost[1]).toBe(result.lost[2]);
    expect(result.rules[1]).toBe(result.rules[2]);
    sum.rules += result.rules[0]!;
    sum.again += result.again;
    sum.changed += +(result.first !== result.after);
  }
  console.log(JSON.stringify(sum));
  expect(sum.changed).toBeGreaterThan(100);
  expect(sum.again).toBeLessThan(sum.rules * 0.7);
});
