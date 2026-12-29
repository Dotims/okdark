import { expect, test } from '@playwright/test';
import { bundle, pageUrl } from './engine.ts';

// patch() makes one sheet equal to another without a new text for all of it.

test.beforeEach(async ({ page }) => {
  await page.goto(pageUrl('fuzz.html'));
  await page.evaluate(await bundle('tests/browser/inject-patch.ts'));
  await page.evaluate(() => {
    const sheetOf = (css: string) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      return sheet;
    };
    const textOf = (sheet: CSSStyleSheet) =>
      Array.from(sheet.cssRules, ({ cssText }) => cssText).join('\n');
    /** Every rule in a sheet that is no group, however deep it is. */
    const leaves = (list: Pick<CSSStyleSheet, 'cssRules'>): CSSRule[] =>
      Array.from(list.cssRules).flatMap((rule) =>
        rule instanceof CSSGroupingRule ? leaves(rule) : [rule],
      );
    window.patched = (from, to) => {
      const [sheet, wanted] = [sheetOf(from), sheetOf(to)];
      const before = new Set(leaves(sheet));
      const works = window.__dmPatch(sheet, wanted);
      const after = leaves(sheet);
      return {
        works,
        isEqual: textOf(sheet) === textOf(wanted),
        fresh: after.filter((rule) => !before.has(rule)).map(({ cssText }) => cssText),
      };
    };
  });
});

const GROUPS = [
  '@media screen',
  '@supports (display: grid)',
  '@layer base',
  '@container side (min-width: 200px)',
  '@scope (.a) to (.b)',
  '@starting-style',
];
const A = '.a { color: red; }';
const [B, NEW_B] = ['.b { color: blue; }', '.b { color: green; }'];

test('a rule with another value is the only one that is new, however deep it is', async ({
  page,
}) => {
  for (const group of ['', ...GROUPS]) {
    const sheet = (rule: string) => {
      const inner = `${A} ${rule} @media print { ${A} ${rule} } ${A}`;
      return `@layer x, base; ${A} ${group ? `${group} { ${inner} }` : inner} ${A}`;
    };
    const result = await page.evaluate(
      ([from, to]) => window.patched(from!, to!),
      [sheet(B), sheet(NEW_B)],
    );
    expect(result, group).toEqual({ works: true, isEqual: true, fresh: [NEW_B, NEW_B] });
  }
});

test('one more rule leaves the others alone', async ({ page }) => {
  const add = (from: string, to: string) =>
    page.evaluate(([one, other]) => window.patched(one!, other!), [from, to]);
  const done = { works: true, isEqual: true };
  expect(await add(`${A} .c {}`, `${B} ${A} .c {}`)).toEqual({ ...done, fresh: [B] });
  expect(await add(`${A} .c {}`, `${A} .c {} ${B}`)).toEqual({ ...done, fresh: [B] });
  const group = await add(`@layer x { ${A} }`, `@layer x { ${B} ${A} } @media screen { ${B} }`);
  expect(group).toEqual({ ...done, fresh: [B, B] });
  expect(await add(`${A} ${B}`, A)).toEqual({ ...done, fresh: [] });
  expect(await add(A, '')).toEqual({ ...done, fresh: [] });
});

test('any sheet can become any other one', async ({ page }) => {
  const { wrong, pairs } = await page.evaluate(() => {
    let seed = 7;
    const random = (n: number) => {
      seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
      return Math.floor((seed / 0x80000000) * n);
    };
    const style = () => `.s${random(6)}{color:rgb(${random(3)},0,0)}`;
    const RULES: ((n: number, depth: number) => string)[] = [
      style,
      style,
      (n) => `.n${n}{color:red;&:hover{color:rgb(${random(3)},1,1)}@media print{color:blue}}`,
      (n) => `@layer l${n}, base;`,
      (n) => `@keyframes k${n}{from{color:red}to{color:rgb(${random(3)},2,2)}}`,
      (n) => `@font-face{font-family:f${n};src:local("x{y")}`,
      (n) => `@property --p${n}{syntax:"*";inherits:false}`,
      (n) => `[title="{${n}"]{color:rgb(${random(3)},3,3)}`,
      (n, depth) => `@media (min-width:${n}px){${rules(depth)}}`,
      (n, depth) => `@layer l${n}{${rules(depth)}}`,
      (n, depth) => `@supports (content:"{${n}"){${rules(depth)}}`,
      (n, depth) => `@container c\\{${n} (min-width:9px){${rules(depth)}}`,
      (n, depth) => `@scope (.s${n}){${rules(depth)}}`,
    ];
    const rules = (depth: number): string =>
      Array.from({ length: random(depth ? 7 : 4) }, () =>
        RULES[random(depth ? RULES.length : 8)]!(random(3), depth - 1),
      ).join('');
    const result = { pairs: 1500, wrong: [] as string[] };
    for (let i = 0; i < result.pairs; i++) {
      const [from, to] = [rules(3), rules(3)];
      const { works, isEqual } = window.patched(from, to);
      if (!works || !isEqual) result.wrong.push(`${works} ${isEqual}\n${from}\n${to}`);
    }
    return result;
  });
  expect(wrong.slice(0, 2)).toEqual([]);
  expect(pairs).toBe(1500);
});

test('says so when a rule cannot be put in', async ({ page }) => {
  const works = (from: string, to: string) =>
    page.evaluate(([one, other]) => window.patched(one!, other!).works, [from, to]);
  const NAMESPACE = '@namespace svg url("http://www.w3.org/2000/svg");';
  // only the first rules of a sheet can declare one
  expect(await works(A, `${NAMESPACE} ${A}`)).toBe(false);
  expect(await works(`${NAMESPACE} ${A}`, `${NAMESPACE} svg|a { color: red; }`)).toBe(true);
  expect(await works(`@layer x { ${A} }`, `${NAMESPACE} @layer x { svg|a { color: red; } }`)).toBe(
    false,
  );
});
