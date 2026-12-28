import { type Browser, type Page, expect } from '@playwright/test';
import { onPages, pageUrl } from './engine.ts';

type Run = { seed: number; cases: number };
type Broken = { at: number; context: string; text: string };
type GateResult = {
  /** Texts that sure() answered alone. */
  sure: number;
  /** Per context: texts that the gate lets be written, and those of them that broke the sheet. */
  written: Record<string, number>;
  broke: Record<string, number>;
  examples: Broken[];
};

/** Runs in the page: a text the gate lets through must leave the rules written around it as they are. */
const fuzz = ({
  seed,
  cases,
  share,
  shares,
  stopAtFirst,
}: Run & { share: number; shares: number; stopAtFirst: boolean }): GateResult => {
  const gate = window.__dmGate;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x80000000;
  const pick = (list: string[]) => list[Math.floor(rnd() * list.length)]!;
  // prettier-ignore
  const PIECES = ['"', "'", '\\', '/*', '*/', '/', '*', '(', ')', '[', ']', '{', '}', ';', ':', ',', ' ', '!', '\n', '\r', '\f', '\t', 'url(', 'URL(', 'u\\72l(', '\\75rl(', 'ur\\6c (', '-url(', 'xurl(', '1url(', '5%url(', '#url(', '@url(', 'var(', 'var(--y)', 'color:red', 'a', 'b', '1', '#fff', '--x', '\\ ', '\\"', "\\'", '\\}', '\\;', '\\\n', '\\31 ', '\\2d ', '@media', '&', '<!--', '-->', '<', '<=', '<!', '!--', 'é', '\u0000', '\u007f', '\ud800', '!important'];
  // a tokenizer has the most ways to read the characters around "url(": every other text is built there
  // prettier-ignore
  const BEFORE = ['', ' ', '<!--', '<!-- ', '<!---', '-->', '<!', '--', '-', '#', '@', '%', '5', '5%', '5.', '1e3', 'U+26', 'u+0-7F', 'U+??', '\u00a0', '\u00d7', '\u2028', '\ue000', '\ufffe', '\u0000', 'é', '.', '+', '*', '/', '!', '>', '_', '\\#', '\\ ', '\\31 ', 'x', '\\\n', '\\'];
  // prettier-ignore
  const WORD = ['url(', 'URL(', 'uRl(', '\\75rl(', '\\75 rl(', '\\75\r\nrl(', '\\75\nrl(', '\\75\frl(', '\\000075rl(', '\\0000075rl(', 'u\\72l(', 'ur\\6c(', 'ur\\6c\t(', '\\55 RL(', '\\url(', '\\u\\r\\l(', 'url\\(', 'url (', 'rl('];
  // prettier-ignore
  const BODY = ['/*)"*/)', "/*)'*/)", 'a)', ' a )', 'a b)', '")', '"a")', " 'a' )", '{)', ';)', '[)', '(a))', 'a\\))', '<!--)', '/**/)', '\n)', 'a"b)c"d)', "a'b)", '{};)', 'a/b?c=d&e;f@g)', 'a//*)"*/)', ''];
  // texts that got through an earlier gate, and one text for each part of the gate that a mutant takes out
  // prettier-ignore
  const FIXED = ['<!--url(/*)"*/)', '<!--\\75rl(/*)"*/)', '\\75\r\nrl(/*)"*/)', '#url({)', '\u0000URL(/*/)1', '@media', '-->@media', '<!--@media', 'a\\', 'a\\\\\\', '--x:hover', '\\2d-x:y', ' /**/--x:y', 'x var(--kb)}k{}/*', 'x;color:is(a)', 'x;color:red', 'is(a) zz{color:red}', 'x !important', 'url(a"b)c"d)', '\\75 rl(a"b)c"d)', '"a\fb"', '"a\\"', '(a]', '/*/'];

  const sheet = new CSSStyleSheet();
  const parse = (css: string) => {
    sheet.replaceSync(css);
    return [...sheet.cssRules] as CSSStyleRule[];
  };
  const endsWithQ = (rules: CSSStyleRule[]) =>
    rules.at(-1)?.selectorText === 'q' && rules.at(-1)!.style.color === 'red';
  const isOurs = (rule: CSSStyleRule, selector: string) =>
    rule.selectorText === selector &&
    rule.cssRules.length === 0 &&
    rule.style.getPropertyValue('--b') === '1';
  const isMarkedRule = (rule: CSSStyleRule) =>
    rule.constructor.name === 'CSSStyleRule' &&
    rule.cssRules.length === 0 &&
    rule.style.length === 1 &&
    rule.style.getPropertyValue('--b') === '1';
  const inRuleP = (css: string) => {
    const rules = parse(`${css}\nq{color:red}`);
    return (
      rules.length === 2 &&
      endsWithQ(rules) &&
      isOurs(rules[0]!, 'p') &&
      rules[0]!.style.length <= 2
    );
  };

  type Context = {
    name: string;
    /** May the text be written here? */
    yes: (text: string) => boolean;
    /** Written here the way the engine writes it, does the text stay in its place? */
    stays: (text: string) => boolean;
  };
  const block = (keyword: string): Context => ({
    name: `@${keyword}`,
    yes: (text) => gate.fits(`@${keyword} `, text),
    stays: (text) => {
      const rules = parse(`@${keyword} ${text}{p{--b:1}}\nq{color:red}`);
      if (rules.length > 2 || !endsWithQ(rules)) return false;
      if (rules.length === 1) return true;
      const inner = rules[0]!.cssRules;
      return inner.length === 1 && isOurs(inner[0] as CSSStyleRule, 'p');
    },
  });
  const CONTEXTS: Context[] = [
    {
      name: 'custom property value',
      yes: (text) => gate.whole(`--a:${text}`),
      stays: (text) => inRuleP(`p{--a:${text};--b:1}`),
    },
    {
      name: 'property value',
      yes: (text) => gate.whole(`color:${text}`),
      stays: (text) => inRuleP(`p{color:${text};--b:1}`),
    },
    {
      name: 'last in a block',
      yes: (text) => gate.whole(`color:${text}`),
      stays: (text) => inRuleP(`p{--b:1;color:${text}}`),
    },
    {
      name: 'before !important',
      yes: (text) => gate.whole(`--a:${text}!important`),
      stays: (text) => inRuleP(`p{--a:${text}!important;--b:1}`),
    },
    {
      name: 'inside our brackets',
      yes: (text) => gate.whole(`color:var(--a, rgb(from ${text} r g b))`),
      stays: (text) => inRuleP(`p{color:var(--a, rgb(from ${text} r g b));--b:1}`),
    },
    {
      name: 'in a nested rule',
      yes: (text) => gate.whole(`color:${text}`),
      stays: (text) => {
        const rules = parse(`o{color:red;p{color:${text};--b:1}}\nq{color:red}`);
        if (rules.length !== 2 || !endsWithQ(rules) || rules[0]!.style.length !== 1) return false;
        const inner = [...rules[0]!.cssRules] as CSSStyleRule[];
        return inner.length === 1 && isOurs(inner[0]!, '& p') && inner[0]!.style.length <= 2;
      },
    },
    {
      name: 'selector',
      yes: (text) => gate.fits('', text),
      stays: (text) => {
        const rules = parse(`${text}{--b:1}\nq{color:red}`);
        if (rules.length > 2 || !endsWithQ(rules)) return false;
        return rules.length === 1 || isMarkedRule(rules[0]!);
      },
    },
    {
      name: 'nested selector',
      yes: (text) => gate.fits('', text),
      stays: (text) => {
        const rules = parse(`o{color:red;${text}{--b:1}}\nq{color:red}`);
        if (rules.length !== 2 || !endsWithQ(rules) || rules[0]!.style.length !== 1) return false;
        const inner = [...rules[0]!.cssRules] as CSSStyleRule[];
        return inner.length === 0 || (inner.length === 1 && isMarkedRule(inner[0]!));
      },
    },
    {
      name: 'selector in a block',
      yes: (text) => gate.fits('', text),
      stays: (text) => {
        const rules = parse(`@media all{${text}{--b:1}s{--b:1}}\nq{color:red}`);
        if (rules.length !== 2 || !endsWithQ(rules)) return false;
        const inner = [...rules[0]!.cssRules] as CSSStyleRule[];
        if (inner.length < 1 || inner.length > 2 || !isOurs(inner.at(-1)!, 's')) return false;
        return inner.length === 1 || isMarkedRule(inner[0]!);
      },
    },
    block('media'),
    block('supports'),
    block('container'),
    block('layer'),
    block('scope'),
    {
      name: 'a name in brackets',
      yes: (text) => gate.fits('@supports ', `(${text})`),
      stays: (text) => {
        const rules = parse(`@supports (${text}){p{--b:1}}\nq{color:red}`);
        if (rules.length > 2 || !endsWithQ(rules)) return false;
        if (rules.length === 1) return true;
        const inner = [...rules[0]!.cssRules] as CSSStyleRule[];
        return inner.length === 0 || (inner.length === 1 && isOurs(inner[0]!, 'p'));
      },
    },
  ];

  const none = () => Object.fromEntries(CONTEXTS.map(({ name }) => [name, 0]));
  const result: GateResult = { sure: 0, written: none(), broke: none(), examples: [] };
  for (let at = 0; at < cases; at++) {
    let text = '';
    if (at < FIXED.length) text = FIXED[at]!;
    else if (at & 1) {
      const before = 1 + Math.floor(rnd() * 3);
      const after = Math.floor(rnd() * 3);
      for (let i = 0; i < before; i++) text += pick(PIECES);
      text = (rnd() < 0.5 ? text : '') + pick(BEFORE) + pick(WORD) + pick(BODY);
      for (let i = 0; i < after; i++) text += pick(PIECES);
    } else {
      const length = 1 + Math.floor(rnd() * 9);
      for (let i = 0; i < length; i++) text += pick(PIECES);
    }
    if (at % shares !== share) continue; // the other pages check it
    if (gate.sure(text)) result.sure++;
    for (const { name, yes, stays } of CONTEXTS) {
      if (!yes(text)) continue;
      result.written[name]!++;
      let ok = false;
      try {
        ok = stays(text);
      } catch {
        // the parser threw: the text broke the sheet
      }
      if (ok) continue;
      result.broke[name]!++;
      if (result.broke[name]! <= 4) {
        result.examples.push({ at, context: name, text: JSON.stringify(text) });
      }
      if (stopAtFirst) return result;
    }
  }
  return result;
};

const total = (counts: Record<string, number>) => Object.values(counts).reduce((a, b) => a + b, 0);

async function start(page: Page, engine: string) {
  await page.goto(pageUrl('fuzz.html'));
  await page.evaluate(engine);
}

/** The whole run, shared out over the pages. The number of pages does not change the result. */
async function fuzzGate(browser: Browser, engine: string, run: Run): Promise<GateResult> {
  const parts = await onPages(browser, {}, async (page, share, shares) => {
    await start(page, engine);
    return page.evaluate(fuzz, { ...run, share, shares, stopAtFirst: false });
  });
  const add = (counts: Record<string, number>[]) =>
    Object.fromEntries(
      Object.keys(counts[0]!).map((name) => [name, counts.reduce((sum, c) => sum + c[name]!, 0)]),
    );
  return {
    sure: parts.reduce((sum, part) => sum + part.sure, 0),
    written: add(parts.map((part) => part.written)),
    broke: add(parts.map((part) => part.broke)),
    examples: parts.flatMap((part) => part.examples).sort((a, b) => a.at - b.at),
  };
}

/** The first text that breaks a sheet, or undefined when none of them does. */
export async function firstBroken(page: Page, engine: string, run: Run) {
  await start(page, engine);
  const { examples } = await page.evaluate(fuzz, {
    ...run,
    share: 0,
    shares: 1,
    stopAtFirst: true,
  });
  return examples[0];
}

/** Runs the fuzz and holds it against the answers of the reference engine for the same texts. */
export async function checkGate(
  browser: Browser,
  engine: string,
  { sure, written, ...run }: Run & { sure: number; written: number },
) {
  const began = performance.now();
  const result = await fuzzGate(browser, engine, run);
  const seconds = ((performance.now() - began) / 1000).toFixed(1);
  const rows = Object.entries(result.written).map(
    ([name, count]) =>
      `  ${name.padEnd(22)} written ${String(count).padStart(7)}   broke the sheet ${result.broke[name]}`,
  );
  console.log(
    `seed ${run.seed}, ${run.cases} texts in ${seconds} s, ${result.sure} answered by sure() alone\n${rows.join('\n')}`,
  );
  expect(result.examples.map(describeBroken), 'texts that broke a sheet').toEqual([]);
  // a gate that refuses everything breaks nothing, so its answers are counted too
  expect({ sure: result.sure, written: total(result.written) }, 'texts let through').toEqual({
    sure,
    written,
  });
}

export const describeBroken = ({ context, text }: Broken) => `BROKE ${context} ${text}`;
