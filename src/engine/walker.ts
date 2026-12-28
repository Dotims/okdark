import { companions } from '../core/rewrite/companions.ts';
import { type BlockContext, mirrorBlock } from '../core/rewrite/declarations.ts';
import { type Judge, makeGate } from '../core/rewrite/gate.ts';
import { absolutizer, declList, escapeIdent, stripComments } from '../core/rewrite/tokens.ts';
import { newStats, type Stats } from '../core/rewrite/types.ts';
import type { Render } from '../core/template/slots.ts';
import { type SourceIndex, sourceIndex } from './source-index.ts';
import { isPrintOnly, surfaceIndex } from './surface-index.ts';

/** The readable content of one style sheet. */
export type Content = {
  rules: Iterable<CSSRule>;
  /** URL that url() values are relative to. */
  base: string;
  /** Source text, when it is known. Read only when a rule has lost a shorthand. */
  source?: () => string | null | undefined;
};

export type WalkOptions = {
  judge: Judge;
  /** Renders with the current parameters: what is written is checked as it will be written. */
  render: Render;
  /** Content of an imported sheet, or null when it cannot be read (yet). */
  open: (rule: CSSImportRule) => Content | null;
  onError?: (error: unknown, rule: CSSRule) => void;
};

/** The mirror of one style sheet, with open colour slots. */
export type Template = {
  /** @namespace rules: they must stay in front of a media wrapper. */
  head: string;
  body: string;
  stats: Stats;
};

type Env = BlockContext & { options: WalkOptions; head: string[]; source: () => SourceIndex };

const supports = (property: string, value: string) => CSS.supports(property, value);

function environment(
  content: Content,
  shared: Omit<Env, 'absolutize' | 'surfaces' | 'source'>,
): Env {
  let index: SourceIndex | undefined;
  return {
    ...shared,
    absolutize: absolutizer(content.base),
    surfaces: surfaceIndex(content.rules),
    source: () => (index ??= sourceIndex(content.source?.(), shared.gate)),
  };
}

/**
 * Starts the walk over a style sheet. The returned function goes on until the time is up
 * (performance.now() clock) and gives the template when it is finished, else null.
 */
export function startWalk(
  content: Content,
  options: WalkOptions,
): (until?: number) => Template | null {
  const gate = makeGate(options.judge);
  const stats = newStats();
  const head: string[] = [];
  const env = environment(content, {
    gate,
    render: options.render,
    supports,
    stats,
    options,
    head,
  });
  const rules = Array.from(content.rules);
  let body = '';
  let next = 0;
  return (until = Infinity) => {
    while (next < rules.length) {
      body += walkRule(rules[next++]!, env);
      if (next % 16 === 0 && performance.now() > until) return null;
    }
    stats.unclosed = gate.unclosed;
    stats.asked = gate.asked;
    return { head: head.join('\n'), body, stats };
  };
}

export const walk = (content: Content, options: WalkOptions) => startWalk(content, options)()!;

/** Text of a mirror sheet from its template, inside the media list of the page's sheet. */
export function mirrorText(template: Template, media: string, options: WalkOptions): string {
  const { head, body } = template;
  if (!body || !media) return head + body;
  return isPrintOnly(media) ? '' : head + makeGate(options.judge).wrap('@media ', media, body);
}

function walkRules(rules: Iterable<CSSRule>, env: Env): string {
  let css = '';
  for (const rule of rules) css += walkRule(rule, env);
  return css;
}

function walkRule(rule: CSSRule, env: Env): string {
  try {
    const css = mirrorRule(rule, env);
    return css && `${css}\n`;
  } catch (error) {
    env.stats.errors++;
    env.options.onError?.(error, rule);
    return '';
  }
}

function mirrorRule(rule: CSSRule, env: Env): string {
  const { gate, stats } = env;
  const block = (head: string, prelude: string, rules: Iterable<CSSRule>) => {
    const inner = walkRules(rules, env);
    return inner && gate.wrap(head, prelude, inner);
  };
  switch (rule.constructor.name) {
    case 'CSSStyleRule': {
      const { selectorText, style, cssRules } = rule as CSSStyleRule;
      stats.rules++;
      const own = mirrorBlock(style, env, selectorText, () => env.source()(rule as CSSStyleRule));
      const nested = cssRules.length ? walkRules(cssRules, env) : '';
      if (!own.length && !nested) return '';
      const separator = own.length && nested ? ';' : '';
      const css = gate.wrap('', selectorText, own.join(';') + separator + nested);
      if (css) stats.mirrored++;
      return css;
    }
    case 'CSSNestedDeclarations': {
      const own = mirrorBlock((rule as CSSNestedDeclarations).style, env);
      return own.length ? `${own.join(';')};` : '';
    }
    case 'CSSMediaRule': {
      const { media, cssRules } = rule as CSSMediaRule;
      return isPrintOnly(media.mediaText) ? '' : block('@media ', media.mediaText, cssRules);
    }
    case 'CSSSupportsRule': {
      const { conditionText, cssRules } = rule as CSSSupportsRule;
      return block('@supports ', conditionText, cssRules);
    }
    case 'CSSContainerRule': {
      const { conditionText, cssRules } = rule as CSSContainerRule;
      return block('@container ', conditionText, cssRules);
    }
    case 'CSSLayerBlockRule': {
      const { name, cssRules } = rule as CSSLayerBlockRule;
      return block('@layer ', name, cssRules);
    }
    case 'CSSScopeRule': {
      const { start, end, cssRules } = rule as CSSScopeRule;
      // without a prelude it is scoped to the parent of its <style>: a constructed sheet has none
      if (start) return block('@scope ', `(${start})${end ? ` to (${end})` : ''}`, cssRules);
      stats.unscoped++;
      return '';
    }
    case 'CSSStartingStyleRule': {
      const inner = walkRules((rule as CSSStartingStyleRule).cssRules, env);
      return inner && `@starting-style{${inner}}`;
    }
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
      return imported(rule as CSSImportRule, env);
  }
  return '';
}

function registeredProperty(rule: CSSPropertyRule, { gate, render, stats, absolutize }: Env) {
  if (!rule.initialValue) return '';
  const value = stripComments(rule.initialValue);
  const { declarations } = companions(escapeIdent(rule.name), value, '', stats, absolutize);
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
  for (const frame of rule.cssRules as unknown as CSSKeyframeRule[]) {
    const mirrored = mirrorBlock(frame.style, env);
    if (mirrored.length) hasColor = true;
    const own = declList(frame.style.cssText).filter((text) => {
      if (gate.whole(text)) return true;
      gate.unclosed++;
      return false;
    });
    inner += gate.wrap('', frame.keyText, [...own, ...mirrored].join(';'));
  }
  return hasColor ? gate.wrap('@keyframes ', escapeIdent(rule.name), inner) : '';
}

function imported(rule: CSSImportRule, env: Env): string {
  const media = rule.media.mediaText;
  const content = media && isPrintOnly(media) ? null : env.options.open(rule);
  if (!content) return '';
  const { gate } = env;
  let css = walkRules(content.rules, environment(content, env));
  if (css && rule.supportsText) css = gate.wrap('@supports ', `(${rule.supportsText})`, css);
  if (css && media) css = gate.wrap('@media ', media, css);
  if (css && rule.layerName !== null) css = gate.wrap('@layer ', rule.layerName, css);
  return css;
}
