import { companions, type Level } from '../core/rewrite/companions.ts';
import { type BlockContext, type Memo, mirrorBlock } from '../core/rewrite/declarations.ts';
import { type Judge, makeGate } from '../core/rewrite/gate.ts';
import { absolutizer, declList, escapeIdent, stripComments } from '../core/rewrite/tokens.ts';
import { newStats, type Stats } from '../core/rewrite/types.ts';
import type { SurfaceLookup } from '../core/rewrite/lines.ts';
import type { Absolutize } from '../core/rewrite/value.ts';
import type { Render } from '../core/template/slots.ts';
import { type SourceIndex, sourceIndex } from './source-index.ts';
import { isPrintOnly, surfaceIndex } from './surface-index.ts';

type Rules = CSSRuleList | CSSRule[];

/** The rules as an array. Array.from() asks the browser for the length again before each one. */
export function listOf(rules: Rules): CSSRule[] {
  const list: CSSRule[] = [];
  for (let i = 0, n = rules.length; i < n; i++) list.push(rules[i]!);
  return list;
}

/** The readable content of one style sheet. */
export type Content = {
  rules: Rules;
  /** URL that url() values are relative to. */
  base: string;
  /** Source text, when it is known. Read only when a rule has lost a shorthand. */
  source?: () => string | null | undefined;
};

export type WalkOptions = {
  judge: Judge;
  /** Renders with the current parameters: what is written is checked as it will be written. */
  render: Render;
  /** Shared by all sheets of a document. */
  memo: Memo;
  /** What is written for the url() tokens of a sheet with this address. */
  absolutizer?: (base: string) => Absolutize;
  /** Content of an imported sheet, or null when it cannot be read. */
  open: (rule: CSSImportRule, base: string) => Content | null;
  onError?: ((error: unknown, rule: CSSRule) => void) | undefined;
};

/** What the line decisions of a sheet have looked up, kept for a sheet that is edited (R48). */
export type Track = {
  surfaces: Pick<SurfaceLookup, 'get'>;
  /** The top-level rule that is being walked. */
  rule: CSSRule | null;
  /** Selector, to the top-level rules that asked for its background. */
  asked: Map<string, Set<CSSRule>>;
};

/** The mirror of one style sheet, with open colour slots. */
export type Template = {
  /** @namespace rules: they must stay in front of a media wrapper. */
  head: string;
  /** Text of each top-level rule, '' for a rule that needs no mirror. */
  parts: string[];
  stats: Stats;
  /** See BlockContext: what is known about these names now can call for another text. */
  levels: Map<string, Level>;
};

type Env = BlockContext & {
  options: WalkOptions;
  base: string;
  /** URLs of this sheet and of the ones it is imported by. */
  chain: string[];
  head: string[];
};

/** A list of rules that is being walked. `close` writes the block around the result. */
type Frame = {
  rules: Rules;
  env: Env;
  /** Name of the cascade layer that it is in, '' outside of all. Null: only under a condition. */
  layer: string | null;
  next: number;
  out: string[];
  close: (inner: string) => string;
  /** Something in it was walked again: its text in the list around it is an old one. */
  isOld?: boolean;
};

/** A rule that is walked again when more is known. */
type Spot = {
  frame: Frame;
  /** Its place there. */
  at: number;
  /** Longhands of shorthands that only the source text still knows. */
  lost: number;
  /** The custom properties that it declares, with what was known of them. */
  names: [name: string, level: Level][];
};

/** What a second round has to know of the first one. */
type Notes = {
  spots: Spot[];
  /** Every list that was inside another one, and where its text went. The inner ones come first. */
  closed: { frame: Frame; outer: Frame; at: number }[];
};

const supports = (property: string, value: string) => CSS.supports(property, value);

/** Finds lost shorthands in the source text, if it is known when the first one is looked for. */
function finder({ source }: Content, gate: Env['gate']): Env['lost'] {
  let index: SourceIndex | undefined;
  return (rule) => (index ??= sourceIndex(source?.(), gate))(rule as CSSStyleRule);
}

function environment(
  content: Content,
  shared: Pick<Env, 'gate' | 'stats' | 'options' | 'head' | 'chain' | 'declared'>,
  recorded?: SurfaceLookup,
): Env {
  let index: SurfaceLookup | undefined = recorded;
  return {
    ...shared,
    render: shared.options.render,
    memo: shared.options.memo,
    supports,
    surfaces: () => (index ??= surfaceIndex(content.rules)),
    base: content.base,
    chain: [...shared.chain, content.base],
    absolutize: (shared.options.absolutizer ?? absolutizer)(content.base),
    lost: finder(content, shared.gate),
  };
}

const frame = (
  rules: Rules,
  env: Env,
  close: Frame['close'] = (inner) => inner,
  layer: Frame['layer'] = '',
): Frame => ({
  rules,
  env,
  layer,
  next: 0,
  out: [],
  close,
});

function blockOf({ out, close }: Frame): string {
  const inner = out.join('');
  const css = inner && close(inner);
  return css && `${css}\n`;
}

/** The note on the rule that is being walked. */
function spotOf({ spots }: Notes, frame: Frame): Spot {
  const at = frame.next - 1;
  let spot = spots.at(-1);
  if (spot?.frame !== frame || spot.at !== at) {
    spots.push((spot = { frame, at, lost: 0, names: [] }));
  }
  return spot;
}

/** Walks until everything on the stack is done (true) or the time is up (false). */
function advance(stack: Frame[], until: number, track?: Track, notes?: Notes): boolean {
  for (let steps = 1; ; steps++) {
    const top = stack.at(-1)!;
    if (top.next < top.rules.length) {
      const rule = top.rules[top.next++]!;
      if (track && stack.length === 1) track.rule = rule;
      const { stats } = top.env;
      const { lost } = stats;
      const css = walkRule(rule, top.env, stack);
      if (css !== null) top.out.push(css);
      if (notes && stats.lost > lost) spotOf(notes, top).lost = stats.lost - lost;
    } else if (stack.length === 1) {
      return true;
    } else {
      stack.pop();
      const outer = stack.at(-1)!;
      notes?.closed.push({ frame: top, outer, at: outer.out.length });
      outer.out.push(blockOf(top));
    }
    if (steps % 16 === 0 && performance.now() > until) return false;
  }
}

/** Walks single rules again and puts their texts in place, or stops when the time is up (false). */
function repeat(todo: Spot[], { closed }: Notes, until: number): boolean {
  for (let steps = 1; todo.length; steps++) {
    const { frame, at } = todo.pop()!;
    frame.out[at] = walkRule(frame.rules[at]!, frame.env, [frame])!;
    frame.isOld = true;
    if (steps % 16 === 0 && performance.now() > until) return false;
  }
  for (const { frame, outer, at } of closed) {
    if (!frame.isOld) continue;
    outer.out[at] = blockOf(frame);
    outer.isOld = true;
  }
  return true;
}

/** Mirror text of every rule in a list, in one go. */
function walkRules(rules: Rules, env: Env, track?: Track): string[] {
  const stack = [frame(rules, env)];
  advance(stack, Infinity, track);
  return stack[0]!.out;
}

export type Walk = {
  /** Goes on until the time is up (performance.now() clock). The template when it is finished. */
  run(until?: number): Template | null;
  /** Walks some top-level rules again, with everything this walk knows. One text for each. */
  again(rules: CSSRule[]): string[];
  /**
   * The source text is there now. From here on run() walks only the rules again that have lost a
   * shorthand or lack a reset by now, and all others stay as they are. Gives the number of them.
   */
  recover(): number;
};

function recorder(track: Track): SurfaceLookup {
  return {
    size: 1, // a miss is recorded too: the background may come later
    get(selector) {
      const rules = track.asked.get(selector);
      if (rules) rules.add(track.rule!);
      else track.asked.set(selector, new Set([track.rule!]));
      return track.surfaces.get(selector);
    },
  };
}

export function startWalk(content: Content, options: WalkOptions, track?: Track): Walk {
  const gate = makeGate(options.judge);
  const stats = newStats();
  const head: string[] = [];
  const levels = new Map<string, Level>();
  // a sheet that is edited is walked as a whole when its text has come
  const notes: Notes | undefined = track ? undefined : { spots: [], closed: [] };
  const declared = (name: string, level: Level, before: Level) => {
    if (level < (levels.get(name) ?? 3)) levels.set(name, level);
    if (!notes || todo) return;
    // the first one with parts says nothing about the parts that it lacks
    const complete = before < 2 && level === 2 ? 1 : level;
    spotOf(notes, stack.at(-1)!).names.push([name, complete]);
  };
  const shared = { gate, stats, options, head, declared, chain: [] };
  const env = environment(content, shared, track && recorder(track));
  const stack = [frame(listOf(content.rules), env)];
  /** What the second round still has to walk, the first rule last. */
  let todo: Spot[] | undefined;
  let counted = 0;
  const count = () => {
    stats.unclosed = gate.unclosed;
    stats.asked = gate.asked;
  };
  return {
    run(until = Infinity) {
      if (todo) {
        if (!repeat(todo, notes!, until)) return null;
        stats.rules = counted;
      } else if (!advance(stack, until, track, notes)) return null;
      count();
      return { head: head.join('\n'), parts: stack[0]!.out, stats, levels };
    },
    again(rules) {
      const texts = walkRules(rules, env, track);
      count();
      return texts;
    },
    recover() {
      const known = (name: string) => options.memo.names.get(name) ?? 0;
      // the text is of this sheet, not of one that it imports
      todo = notes!.spots.filter(
        ({ frame, lost, names }) =>
          (lost > 0 && frame.env === env) || names.some(([name, level]) => known(name) > level),
      );
      for (const { lost } of todo) stats.lost -= lost;
      for (const [name, level] of levels) if (known(name) > level) levels.set(name, known(name));
      env.lost = finder(content, gate);
      counted = stats.rules;
      todo.reverse();
      return todo.length;
    },
  };
}

export const walk = (content: Content, options: WalkOptions) => startWalk(content, options).run()!;

/** Text of a mirror sheet from its template, inside the media list of the page's sheet. */
export function mirrorText({ head, parts }: Template, media: string, judge: Judge): string {
  const body = parts.join('');
  if (!body || !media) return head + body;
  return isPrintOnly(media) ? '' : head + makeGate(judge).wrap('@media ', media, body);
}

/** Text of one rule, or null when its content was put on the stack and is still to be walked. */
function walkRule(rule: CSSRule, env: Env, stack: Frame[]): string | null {
  try {
    const css = mirrorRule(rule, env, stack);
    return css && `${css}\n`;
  } catch (error) {
    env.stats.errors++;
    env.options.onError?.(error, rule);
    return '';
  }
}

/** The full name of a layer. Notes the first one of the sheet: what is in it loses to all else. */
function enterLayer(name: string, outer: Frame['layer'], stats: Stats): Frame['layer'] {
  if (outer === null) return null;
  const full = outer && name ? `${outer}.${name}` : name;
  // a layer inside of the first one comes before the rules beside it
  if (stats.layer === undefined || full.startsWith(`${stats.layer}.`)) stats.layer = full;
  // nothing can be put into a layer without a name
  return name ? full : null;
}

/** Notes a rule that gives everything a transition: how else would so many of them start at once? */
function noteMoves(rule: CSSStyleRule, stats: Stats) {
  if (!(parseFloat(rule.style.transitionDuration) > 0)) return;
  let around = rule.parentRule;
  while (around && !(around instanceof CSSMediaRule)) around = around.parentRule;
  (stats.movesAll ??= []).push(around ? around.media.mediaText : '');
}

function styleRule(rule: CSSStyleRule, env: Env): string {
  const { gate, stats } = env;
  const { cssRules, selectorText } = rule;
  stats.rules++;
  if (selectorText.startsWith('*')) noteMoves(rule, stats);
  const own = mirrorBlock(rule.style, env, rule);
  const nested = cssRules.length ? walkRules(cssRules, env).join('') : '';
  if (!own.length && !nested) return '';
  const separator = own.length && nested ? ';' : '';
  return gate.wrap('', selectorText, own.join(';') + separator + nested);
}

function mirrorRule(rule: CSSRule, env: Env, stack: Frame[]): string | null {
  if (rule instanceof CSSStyleRule) return styleRule(rule, env);
  const { gate, stats } = env;
  const { layer } = stack.at(-1)!;
  const block = (head: string, prelude: string, inLayer: Frame['layer'] = null) => {
    const { cssRules } = rule as CSSGroupingRule;
    const close = (inner: string) => gate.wrap(head, prelude, inner);
    stack.push(frame(cssRules, env, close, inLayer));
    return null;
  };
  switch (rule.constructor.name) {
    case 'CSSNestedDeclarations': {
      const own = mirrorBlock((rule as CSSNestedDeclarations).style, env);
      return own.length ? `${own.join(';')};` : '';
    }
    case 'CSSMediaRule': {
      const media = (rule as CSSMediaRule).media.mediaText;
      return isPrintOnly(media) ? '' : block('@media ', media);
    }
    case 'CSSSupportsRule':
      return block('@supports ', (rule as CSSSupportsRule).conditionText);
    case 'CSSContainerRule':
      return block('@container ', (rule as CSSContainerRule).conditionText);
    case 'CSSLayerStatementRule':
      enterLayer((rule as CSSLayerStatementRule).nameList[0]!, layer, stats);
      return '';
    case 'CSSLayerBlockRule': {
      const { name } = rule as CSSLayerBlockRule;
      return block('@layer ', name, enterLayer(name, layer, stats));
    }
    case 'CSSScopeRule': {
      const { start, end } = rule as CSSScopeRule;
      // without a prelude it is scoped to the parent of its <style>: a constructed sheet has none
      if (start) return block('@scope ', `(${start})${end ? ` to (${end})` : ''}`);
      stats.unscoped++;
      return '';
    }
    case 'CSSStartingStyleRule':
      return block('@starting-style', '');
    case 'CSSNamespaceRule': {
      const text = rule.cssText.replace(/;\s*$/, '');
      if (gate.closed(text.replace(/^@namespace\s/, ''), true)) env.head.push(`${text};`);
      else gate.unclosed++;
      return '';
    }
    case 'CSSPropertyRule':
      return registeredProperty(rule as CSSPropertyRule, env);
    case 'CSSKeyframesRule':
      return keyframes(rule as CSSKeyframesRule, env);
    case 'CSSImportRule':
      return imported(rule as CSSImportRule, env, stack);
  }
  return '';
}

function registeredProperty(rule: CSSPropertyRule, { gate, render, absolutize }: Env) {
  if (!rule.initialValue) return '';
  const value = stripComments(rule.initialValue);
  const { declarations } = companions(escapeIdent(rule.name), value, '', { absolutize });
  if (!declarations.length) return '';
  if (declarations.every((text) => gate.whole(render(text)))) {
    return `:root,:host{${declarations.join(';')}}`;
  }
  gate.unclosed++;
  return '';
}

/** A mirror replaces the whole @keyframes, so it holds the frames' own declarations too (R37). */
function keyframes(rule: CSSKeyframesRule, env: Env): string {
  const { gate } = env;
  let hasColor = false;
  let inner = '';
  const helpers: string[] = [];
  Array.from(rule.cssRules as unknown as CSSKeyframeRule[]).forEach(({ style, keyText }, i) => {
    const suffix = `-${i}`;
    const all = mirrorBlock(style, { ...env, isFrame: true, suffix });
    if (all.length) hasColor = true;
    const isHelper = (text: string) =>
      text.startsWith('--dm--') && text.slice(0, text.indexOf(':')).endsWith(suffix);
    helpers.push(...all.filter(isHelper));
    const mirrored = all.filter((text) => !isHelper(text));
    const own = declList(style.cssText).filter((text) => {
      if (gate.whole(text)) return true;
      gate.unclosed++;
      return false;
    });
    inner += gate.wrap('', keyText, [...own, ...mirrored].join(';'));
  });
  // one value all the time: a helper with two of them jumps in the middle
  if (helpers.length) inner += gate.wrap('', 'from,to', helpers.join(';'));
  return hasColor ? gate.wrap('@keyframes ', escapeIdent(rule.name), inner) : '';
}

function imported(rule: CSSImportRule, env: Env, stack: Frame[]): string | null {
  const media = rule.media.mediaText;
  const content = isPrintOnly(media) ? null : env.options.open(rule, env.base);
  // sheets that import each other: the browser does not load the second one again either
  if (!content || env.chain.includes(content.base)) return '';
  const { gate } = env;
  const { supportsText, layerName } = rule;
  let layer = media || supportsText ? null : stack.at(-1)!.layer;
  if (layerName !== null) layer = enterLayer(layerName, layer, env.stats);
  const close = (inner: string) => {
    let css = inner;
    if (supportsText) css = gate.wrap('@supports ', `(${supportsText})`, css);
    if (css && media) css = gate.wrap('@media ', media, css);
    if (css && layerName !== null) css = gate.wrap('@layer ', layerName, css);
    return css;
  };
  stack.push(frame(content.rules, environment(content, env), close, layer));
  return null;
}
