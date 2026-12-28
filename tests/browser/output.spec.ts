import { expect, type Page, test } from '@playwright/test';
import { countText, declarationsOf, readBlocks } from './css-text.ts';
import { engineSource, pageUrl } from './engine.ts';
import { bootstrap, generated, tailwind } from './sheets.ts';

test.beforeEach(async ({ page }) => {
  await page.goto(pageUrl('fuzz.html'));
  await page.evaluate(await engineSource());
});

const walk = (page: Page, css: string) =>
  page.evaluate((css) => {
    const style = document.head.appendChild(document.createElement('style'));
    style.textContent = css;
    let styleRules = 0;
    const count = (rules: CSSRuleList) => {
      for (const rule of rules) {
        if (rule instanceof CSSMediaRule && rule.media.mediaText === 'print') continue; // R29
        if (rule.constructor.name === 'CSSStyleRule') styleRules++;
        if ('cssRules' in rule) count(rule.cssRules as CSSRuleList);
      }
    };
    count(style.sheet!.cssRules);
    const began = performance.now();
    const mirror = window.__dmWalk(style.sheet!);
    const ms = performance.now() - began;
    return { mirror, ms, styleRules, stats: window.__dmStats, errors: window.__dmErrors };
  }, css);

/** Runs in the page: what the browser keeps of each text, and the declarations it refuses. */
const parseBack = ({ texts, declarations }: { texts: string[]; declarations: string[] }) => {
  const sheet = new CSSStyleSheet();
  const survivors = texts.map((text) => {
    sheet.replaceSync(text);
    const kept = { rules: 0, declarations: 0 };
    const count = (rules: CSSRuleList) => {
      for (const rule of rules) {
        if (rule.constructor.name !== 'CSSNestedDeclarations') kept.rules++;
        if ('style' in rule) kept.declarations += (rule.style as CSSStyleDeclaration).length;
        if ('cssRules' in rule) count(rule.cssRules as CSSRuleList);
      }
    };
    count(sheet.cssRules);
    return kept;
  });
  const refused = declarations.filter((declaration) => {
    sheet.replaceSync(`a{${declaration}}`);
    return !(sheet.cssRules[0] as CSSStyleRule).style.length;
  });
  return { survivors, refused };
};

/** Parses a mirror and compares what is left of it with what its text says. */
async function readMirror(page: Page, mirror: string) {
  const blocks = readBlocks(mirror);
  const emitted = countText(blocks);
  const declarations = [...declarationsOf(blocks)];
  const { survivors, refused } = await page.evaluate(parseBack, { texts: [mirror], declarations });
  const problems = refused.map((declaration) => `refused: ${declaration}`);
  const kept = survivors[0]!;
  if (kept.rules !== emitted.rules || kept.declarations !== emitted.declarations) {
    problems.push(`written ${JSON.stringify(emitted)}, parsed ${JSON.stringify(kept)}`);
    const tops = blocks.filter((block) => typeof block !== 'string');
    const texts = tops.map(({ from, to }) => mirror.slice(from, to).trim());
    const alone = await page.evaluate(parseBack, { texts, declarations: [] });
    tops.forEach((block, i) => {
      const written = countText([block]);
      const { rules, declarations } = alone.survivors[i]!;
      if (rules !== written.rules || declarations !== written.declarations) {
        problems.push(`not whole: ${texts[i]!.slice(0, 300)}`);
      }
    });
  }
  return { emitted, problems };
}

// `atLeast`: a mirror that holds next to nothing survives parsing too
const SHEETS = [
  { name: 'Bootstrap 5', css: bootstrap, atLeast: { rules: 450, declarations: 3500 } },
  { name: 'a Tailwind 4 build', css: tailwind, atLeast: { rules: 4000, declarations: 10_000 } },
  { name: 'a generated sheet', css: generated, atLeast: { rules: 7500, declarations: 12_000 } },
];

for (const { name, css, atLeast } of SHEETS) {
  test(`the mirror of ${name} survives parsing whole`, async ({ page }) => {
    const source = await css();
    const { mirror, ms, styleRules, stats, errors } = await walk(page, source);
    const { emitted, problems } = await readMirror(page, mirror);
    console.log(
      `${styleRules} style rules (${Math.round(source.length / 1024)} KB) walked in ${ms.toFixed(0)} ms, ${((ms / styleRules) * 1000).toFixed(1)} ms per 1000. ` +
        `Mirror ${Math.round(mirror.length / 1024)} KB, ${emitted.rules} rules, ${emitted.declarations} declarations, asked ${stats.asked}`,
    );
    expect(problems.slice(0, 10), `${problems.length} problems`).toEqual([]);
    expect(errors).toEqual([]);
    expect(stats).toMatchObject({ rules: styleRules, unclosed: 0 });
    expect(emitted.rules).toBeGreaterThanOrEqual(atLeast.rules);
    expect(emitted.declarations).toBeGreaterThanOrEqual(atLeast.declarations);
  });
}

const WHOLE =
  '@layer a;.a{color:red;--x:";}"}@media (width > 1px){.b[t="}"]{fill:red;&:hover{color:red}stroke:red}}';
const DAMAGED = {
  'a value the browser refuses': WHOLE.replace('color:red', 'color:rd'),
  'a refused value written over a good one': WHOLE.replace('--x', 'color:rd;--x'),
  'a selector the browser refuses': WHOLE.replace('&:hover', '&:hovr'),
  'an unknown at-rule': WHOLE.replace('@media', '@meda'),
  'a bracket that closes nothing': WHOLE.replace('(width', '((width'),
};

test('the comparison notices every kind of loss', async ({ page }) => {
  expect(await readMirror(page, WHOLE)).toEqual({
    emitted: { rules: 5, declarations: 5 },
    problems: [],
  });
  for (const [what, mirror] of Object.entries(DAMAGED)) {
    const found = await readMirror(page, mirror).catch((error: Error) => ({ problems: [error] }));
    expect(found.problems.length, what).toBeGreaterThan(0);
  }
});
