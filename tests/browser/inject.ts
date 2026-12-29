import { cssForm } from '../../src/core/color/css-form.ts';
import { legacyColor } from '../../src/core/color/legacy.ts';
import { parseColor } from '../../src/core/color/parse.ts';
import { DEFAULTS, literalOut, type Params, type Role } from '../../src/core/color/roles.ts';
import { newMemo } from '../../src/core/rewrite/declarations.ts';
import { makeGate, sure } from '../../src/core/rewrite/gate.ts';
import { absolutizer } from '../../src/core/rewrite/tokens.ts';
import { newStats, type Stats } from '../../src/core/rewrite/types.ts';
import { makeRender } from '../../src/core/template/slots.ts';
import {
  BASE,
  inlineDeclarations,
  inlineRule,
  isTrackedStyle,
  PRESENTED,
  presentedRules,
  styled,
} from '../../src/engine/attributes.ts';
import { makeJudge } from '../../src/engine/judge.ts';
import { type Content, mirrorText, walk, type WalkOptions } from '../../src/engine/walker.ts';

// The product engine under the names of research/spike/ref-engine.js, for one shot per page.

type Extra = { href: string; css: string };
const page = window;
const params: Params = { ...DEFAULTS, ...page.__dmParamOverride };
const render = makeRender(params, { keeps: true });
const judge = makeJudge();
const gate = makeGate(judge);
const total = newStats();
const memo = newMemo();
const errors: string[] = [];
const blocked: (string | null)[] = [];
const texts: string[] = [];
let extra: Extra[] = [];

const count = (stats: Stats) => {
  type Count = Exclude<keyof Stats, 'layer' | 'darkFor' | 'movesAll'>;
  for (const key of Object.keys(total) as Count[]) total[key] += stats[key];
};

function open(sheet: CSSStyleSheet, text?: string): Content | null {
  const owner = sheet.ownerNode;
  const given = extra.find((x) => x.href === sheet.href)?.css;
  const source = () => text ?? (owner instanceof HTMLStyleElement ? owner.textContent : given);
  const base = sheet.href ?? document.baseURI;
  try {
    return { rules: sheet.cssRules, base, source };
  } catch {
    if (given === undefined) {
      blocked.push(sheet.href);
      return null;
    }
    const copy = new CSSStyleSheet();
    copy.replaceSync(given);
    return { rules: copy.cssRules, base, source: () => given };
  }
}

const options: WalkOptions = {
  judge,
  render,
  memo,
  open: (rule) => rule.styleSheet && open(rule.styleSheet),
  onError: (error, rule) => errors.push(`rule ${String(error)} :: ${rule.cssText.slice(0, 120)}`),
};

function walkToText(sheet: CSSStyleSheet, base?: string, text?: string): string {
  const content = open(sheet, text);
  if (!content) return '';
  const template = walk({ ...content, base: base ?? content.base }, options);
  count(template.stats);
  return render(mirrorText(template, sheet.media.mediaText, judge));
}

const mirrors = new WeakMap<CSSStyleSheet, CSSStyleSheet | null>();
const ours = new WeakSet<CSSStyleSheet>();

function make(css: string): CSSStyleSheet {
  const sheet = new CSSStyleSheet({ media: 'screen' });
  sheet.replaceSync(css);
  ours.add(sheet);
  texts.push(css);
  return sheet;
}

function mirrorOf(sheet: CSSStyleSheet): CSSStyleSheet | null {
  let mirror = mirrors.get(sheet);
  if (mirror === undefined) {
    const css = sheet.disabled ? '' : walkToText(sheet);
    mirrors.set(sheet, (mirror = css ? make(css) : null));
  }
  return mirror;
}

function roots(from: Document | ShadowRoot = document): (Document | ShadowRoot)[] {
  const inside = Array.from(from.querySelectorAll('*'), (el) => el.shadowRoot).filter((r) => !!r);
  return [from, ...inside.flatMap((root) => roots(root))];
}

page.__dmApply = (more: Extra[] = []) => {
  extra = more;
  const all = roots();
  let sheets = 0;
  for (const root of all) {
    const stats = newStats();
    const local = makeGate(judge);
    const absolutize = absolutizer(document.baseURI);
    const supports = (property: string, value: string) => CSS.supports(property, value);
    const ctx = { gate: local, render, supports, stats, memo, absolutize };
    const list: (CSSStyleSheet | null)[] = root === document ? [make(BASE)] : [];
    const presented = new Map<string, string>();
    for (const element of root.querySelectorAll(PRESENTED)) {
      presentedRules(element, presented, (key, rule) => presented.set(key, rule), ctx);
    }
    const attributes = [...presented.values()].filter(Boolean).join('\n');
    if (attributes) list.push(make(render(attributes)));
    const own = [...root.adoptedStyleSheets].filter((sheet) => !ours.has(sheet));
    for (const sheet of [...root.styleSheets, ...own]) list.push(mirrorOf(sheet));
    const inline = new Map<string, string>();
    for (const element of root.querySelectorAll<HTMLElement>('[style]')) {
      const text = element.getAttribute('style')!;
      if (inline.has(text) || !isTrackedStyle(text)) continue;
      const declarations = inlineDeclarations(element.style, ctx);
      inline.set(text, declarations && inlineRule(styled(text)!, declarations, ctx));
    }
    const rules = [...inline.values()].filter(Boolean).join('\n');
    if (rules) list.push(make(render(rules)));
    count({ ...stats, unclosed: local.unclosed, asked: local.asked });
    const adopted = list.filter((sheet) => sheet !== null);
    sheets += adopted.length;
    root.adoptedStyleSheets = [...own, ...adopted];
  }
  return { roots: all.length, sheets, stats: { ...total }, blocked: [...new Set(blocked)], errors };
};

page.__dmWalk = walkToText;
page.__dmStats = total;
page.__dmMirrorTexts = texts;
page.__dmErrors = errors;
page.__dmBlocked = blocked;
page.__dmLiteral = (text: string, role: Role) => literalOut(text, role, params);
page.__dmParse = parseColor;
page.__dmLegacy = legacyColor;
page.__dmLayer = (css) => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  return walk({ rules: sheet.cssRules, base: document.baseURI, source: () => css }, options).stats
    .layer;
};
page.__dmRCS = {
  bg: (expression, sheer) => cssForm('bg', expression, params, sheer),
  fg: (expression, sheer) => cssForm('fg', expression, params, sheer),
  bd: (expression, sheer) => cssForm('bd', expression, params, sheer),
};
page.__dmGate = { closed: gate.closed, fits: gate.fits, whole: gate.whole, sure };
