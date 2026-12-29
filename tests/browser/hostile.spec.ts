import { expect, test } from '@playwright/test';
import { engineSource, onPages, pageUrl } from './engine.ts';

const CASES = 8000;
const BATCH = 100;

type Place = { css?: string; media?: string; attr?: Record<string, string> };
type Case = Place & { i: number; place: number };

let seed = 1;
const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x80000000;
const pick = <T>(list: T[]) => list[Math.floor(rnd() * list.length)]!;

// ZZ becomes a selector that belongs to one case only
const RULE = 'ZZ{color:rgb(1 2 3)}';
// prettier-ignore
const PIECES = ['"', "'", '\\', '/*', '*/', '(', ')', '[', ']', '{', '}', ';', ':', ',', ' ', '!important', '\n', '\r', '\f', '\u0000', '\ud800', 'url(', '\\75rl(', '#url(', 'var(', 'var(--q', 'env(', '--q', '#fff', 'red', 'ZZ', '@media', '\\ ', '\\"', "\\'", '\\}', '\\;',
  `]){} ${RULE} y[a="`, `))) } ${RULE} x{`, `} ${RULE} x{`, `; } ${RULE} x{`, `var(") } ${RULE} x{ , " y)`, `var(') } ${RULE} x{ , ' y)`, `is(a), html:has(&) ${RULE}`, ';position:fixed;', '"open', "'open", '(open', '{open', '\\',
  // the marks of the engine's own colour slots
  '\u0001Lb\u0002#fff\u0003', '\u0001', '\u0003'];
const WRAPS: ((h: string) => string)[] = [
  (h) => h,
  (h) => h,
  (h) => `var(--q, ${h})`,
  (h) => `var(${h})`,
  (h) => `url(${h})`,
  (h) => `url("${h}")`,
  (h) => `url('${h}')`,
  (h) => `"${h}"`,
  (h) => `'${h}'`,
  (h) => `#fff ${h}`,
  (h) => `${h} #fff`,
  (h) => `rgb(${h})`,
  (h) => `env(e, ${h})`,
];
// every other character escaped: an odd but valid name
const esc = (h: string) =>
  [...h].map((c) => (/[a-zA-Z0-9]/.test(c) ? c : c < ' ' || c > '~' ? '' : '\\' + c)).join('');
// may sit inside a quoted string of the page
const bare = (h: string) => h.replace(/["'\n\r\f\\]/g, '');

/** Where the hostile text goes: the text of a <style>, its media attribute, or attributes of a cell. */
const PLACES: ((h: string, i: number) => Place)[] = [
  (h) => ({ attr: { style: `color:#333;${h}` } }),
  (h) => ({ attr: { style: `${h};color:#333` } }),
  (h, i) => ({ attr: { style: `color:#333;--z${i}:#fff ${h}` } }),
  (h) => ({ attr: { style: `color:#333;background-color:env(e, ${h}` } }),
  (h) => ({ attr: { bgcolor: `#fff${h}` } }),
  (h) => ({ attr: { bgcolor: h } }),
  (h, i) => ({ css: `.c${i}{--z${i}: #fff ${h}; color: var(--z${i})}` }),
  (h, i) => ({ css: `.c${i}{color:#333;--z${i}: ${h}}` }),
  (h, i) => ({ css: `.c${i}{color: var(--u${i}, ${h})}` }),
  (h, i) => ({ css: `.c${i}{color: env(e${i}, ${h})}` }),
  (h, i) => ({
    css: `.c${i}{content:"${bare(h)}"; background: var(--q); background-color:#fff}`,
  }),
  (h, i) => ({ css: `.c${i}{background: ${h}; background: var(--q); background-color:#fff}` }),
  (h, i) => ({
    css: `.c${i}{border: ${h} solid; border: var(--q) solid; border-top-color:#333}`,
  }),
  (h, i) => ({ css: `.c${i}{--n${esc(h)}: #fff; color:#333}` }),
  (h, i) => ({ css: `.c${i}{color: var(--n${esc(h)}, #333); --z${i}: var(--n${esc(h)})}` }),
  (h, i) => ({ css: `.c${i}{--z${i}: url('${h.replace(/['\n\r\f]/g, '')}') #fff}` }),
  (h) => ({ css: `@property --n${esc(h)} {syntax:'*';inherits:false;initial-value:#fff}` }),
  (h, i) => ({ css: `@property --p${i} {syntax:'*';inherits:false;initial-value:#fff ${h}}` }),
  (h, i) => ({ css: `@keyframes k${i}{to{color:#333;--z:${h}}}` }),
  (h) => ({ css: `@keyframes k${esc(h)}{to{color:#333}}` }),
  (h, i) => ({ css: `@media ${h}{.c${i}{color:#333}}` }),
  (h, i) => ({ css: `@supports ${h}{.c${i}{color:#333}}` }),
  (h, i) => ({ css: `@container ${h}{.c${i}{color:#333}}` }),
  (h, i) => ({ css: `@layer l${esc(h)}{.c${i}{color:#333}}` }),
  (h, i) => ({ css: `@scope (${h}){.c${i}{color:#333}}` }),
  (h, i) => ({ css: `.c${i}[a="${bare(h)}"]{color:#333}` }),
  (h, i) => ({ css: `.c${i}.x${esc(h)}{color:#333}` }),
  (h, i) => ({ css: `.c${i}:is(${h}){color:#333}` }),
  (h, i) => ({ css: `.c${i}{color:#333}`, media: h }),
  // the hostile text ends the sheet: whatever it left open stays open
  (h, i) => ({ css: `.c${i}{color:#333;--z${i}: ${h}` }),
  (h, i) => ({ css: `.c${i}{color: env(e${i}, ${h}` }),
  (h, i) => ({ css: `@keyframes k${i}{to{color:#333;--z:${h}` }),
  (h, i) => ({ css: `@property --p${i} {syntax:'*';inherits:false;initial-value:#fff ${h}` }),
];

function makeCase(i: number): Case {
  let h = '';
  const length = 1 + Math.floor(rnd() * 7);
  for (let k = 0; k < length; k++) h += pick(PIECES);
  h = pick(WRAPS)(h).replaceAll('ZZ', 'zz' + i);
  const place = Math.floor(rnd() * PLACES.length);
  return { i, place, ...PLACES[place]!(h, i) };
}

/** Runs in the page. Built through the DOM, so every character arrives as it is. */
const buildPage = (cases: Case[]) => {
  const add = (tag: string, text = '', attrs: Record<string, string> = {}) => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    document.body.append(el);
    return el;
  };
  add('style', ':root{--q:#0d6efd}');
  for (const { i, css, media, attr } of cases) {
    if (css) {
      add('style', `${css}\n.s${i}{color:#343a40}`, media === undefined ? {} : { media });
      add('p', 'x', { class: `c${i}` });
      add('p', 'x', { class: `s${i}`, id: `s${i}` });
    } else {
      const row = (add('table') as HTMLTableElement).insertRow();
      const cell = row.insertCell();
      for (const [name, value] of Object.entries(attr!)) cell.setAttribute(name, value);
      const next = row.insertCell();
      next.id = `s${i}`;
      next.setAttribute('style', `color:#343a40;--s:${i}`);
    }
  }
};

/** Runs in the page: applies the engine, then looks for what its mirrors hold too much and too little. */
const checkPage = (cases: Case[]) => {
  type AnyRule = CSSRule & {
    selectorText?: string;
    conditionText?: string;
    name?: string;
    keyText?: string;
    style?: CSSStyleDeclaration;
    cssRules?: CSSRuleList;
  };
  const applied = window.__dmApply([]);
  // half a surrogate pair in page text (the browser writes it as \0) reads as U+FFFD in ours
  const norm = (text: string) => text.toWellFormed().replaceAll('\\0 ', '\ufffd');
  const key = (rule: AnyRule) =>
    norm(
      rule.selectorText ??
        `${rule.constructor.name}:${rule.conditionText ?? rule.name ?? rule.keyText ?? ''}`,
    );

  // what the page has, nesting flattened
  const have = new Map<string, number>();
  let registered = 0;
  const add = (name: string) => have.set(name, (have.get(name) ?? 0) + 1);
  const count = (rules: Iterable<AnyRule>) => {
    for (const rule of rules) {
      add(key(rule));
      if (rule.constructor.name === 'CSSPropertyRule') registered++;
      if (rule.cssRules) count(rule.cssRules);
    }
  };
  for (const sheet of document.styleSheets) {
    count(sheet.cssRules);
    // the media attribute of a sheet is written around its mirror, once
    if (sheet.media.mediaText) add(norm(`CSSMediaRule:${sheet.media.mediaText}`));
  }

  const OURS =
    /^(--.*|color|background-color|background-image|accent-color|caret-color|fill|stroke|stop-color|flood-color|lighting-color|color-scheme|box-shadow|text-shadow|filter|mix-blend-mode|scrollbar-color|outline-color|column-rule-color|text-decoration-color|text-emphasis-color|-webkit-text-fill-color|-webkit-text-stroke-color|border-(top|right|bottom|left|block-start|block-end|inline-start|inline-end)-color)$/;
  const foreign: string[] = [];
  const isKnown = (rule: AnyRule, name: string, top: boolean) => {
    const left = have.get(name) ?? 0;
    if (left > 0) {
      have.set(name, left - 1);
      return true;
    }
    if (!top) return false;
    // the engine's own base sheet
    const ours =
      /^(:root|:where\(:root\)|:where\(img(, video, canvas)?\)|CSSPropertyRule:--dm--(clip|g|mask|m|f1?|s|o|blend|own|i|turns))$/;
    if (ours.test(name)) return true;
    // companions of a registered property
    if (name === ':root, :host' && registered-- > 0) return true;
    // a rule for an attribute: it must be one selector that matches
    if (!name.startsWith(':where(')) return false;
    try {
      return !!document.querySelector(rule.selectorText!);
    } catch {
      return false;
    }
  };
  const check = (rules: Iterable<AnyRule>, top: boolean, frames: boolean) => {
    for (const rule of rules) {
      const name = key(rule);
      if (!isKnown(rule, name, top)) foreign.push(`rule ${name.slice(0, 110)}`);
      if (rule.style && !frames) {
        for (const prop of rule.style) {
          if (!OURS.test(prop)) foreign.push(`property ${prop} in ${name.slice(0, 80)}`);
        }
      }
      if (rule.cssRules) {
        check(rule.cssRules, false, frames || rule.constructor.name === 'CSSKeyframesRule');
      }
    }
  };
  for (const text of window.__dmMirrorTexts) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(text);
    check(sheet.cssRules, true, false);
  }

  // the rule after the hostile one must still be mirrored, when the page itself still has it
  const present = new Set<string | undefined>();
  for (const { media, cssRules } of document.styleSheets) {
    if (media.mediaText && !matchMedia(media.mediaText).matches) continue;
    for (const rule of cssRules) present.add((rule as AnyRule).selectorText);
  }
  const lost = cases.filter(({ i, css }) => {
    if (css && !present.has(`.s${i}`)) return false;
    return getComputedStyle(document.getElementById(`s${i}`)!).color !== 'rgb(192, 199, 207)';
  });
  return {
    foreign,
    lost: lost.map(({ i }) => i),
    errors: applied.errors,
    unclosed: applied.stats.unclosed,
  };
};

test('hostile page text in 33 places: 8000 cases', async ({ browser }) => {
  test.setTimeout(240_000);
  const engine = await engineSource();
  const cases = Array.from({ length: CASES }, (_, i) => makeCase(i));
  const failed: string[] = [];
  const errors: string[] = [];
  let refused = 0;
  let next = 0;
  await onPages(browser, { colorScheme: 'dark' }, async (page) => {
    while (next < CASES) {
      const batch = cases.slice(next, (next += BATCH));
      await page.goto(pageUrl('fuzz.html'));
      await page.evaluate(buildPage, batch);
      await page.evaluate(engine);
      const result = await page.evaluate(checkPage, batch);
      refused += result.unclosed;
      errors.push(...result.errors);
      for (const { i, place, css, attr } of batch) {
        if (!result.lost.includes(i)) continue;
        failed.push(`rule after it lost, place ${place}: ${JSON.stringify(css ?? attr)}`);
      }
      if (result.foreign.length) {
        const what = JSON.stringify(result.foreign.slice(0, 3));
        failed.push(`not from the page, cases from ${batch[0]!.i}: ${what}`);
      }
    }
  });
  console.log(
    `${CASES} cases, ${failed.length} failed, ${errors.length} engine errors, ${refused} declarations or blocks refused`,
  );
  expect(failed.slice(0, 10), `${failed.length} failed`).toEqual([]);
  expect(errors).toEqual([]);
  expect(refused, 'hostile text that reached the gate').toBeGreaterThan(0);
});
