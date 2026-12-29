import { CSS_WIDE, KEEP, parseColor } from '../color/parse.ts';
import type { Role } from '../color/roles.ts';
import { literalSlot, type Render } from '../template/slots.ts';
import { companions, type Level } from './companions.ts';
import { darkFilter } from './filters.ts';
import type { Gate } from './gate.ts';
import {
  type BlockFacts,
  blockFacts,
  INK,
  isOnInk,
  lineRole,
  shadowRole,
  SIZE,
  type SurfaceLookup,
  TURN,
} from './lines.ts';
import { maskOf, maskPair } from './masks.ts';
import { otherPaints, PAINTS } from './paints.ts';
import { mayHaveLine, rewriteLines } from './shadows.ts';
import { expandShorthand, type LostEntry, readableShorthands } from './shorthands.ts';
import { escapeIdent, stripComments } from './tokens.ts';
import type { Stats, StyleBlock, StyleOwner } from './types.ts';
import { type Absolutize, type Rewrite, rewriteColor, rewriteValue } from './value.ts';

/** How a property is mirrored: a role for one colour, or one of the special cases. */
type Kind = Role | 'surface' | 'struct' | 'image' | 'clip' | 'scheme' | 'blend' | 'all' | 'custom';

/** Set on pictures: the blend mode that they have on a dark page. */
export const BLEND = '--dm--blend';

const KINDS = new Map<string, Kind | number>();
const kinds = (kind: Kind | number, properties: string) => {
  for (const property of properties.split(' ')) KINDS.set(property, kind);
};
kinds('surface', 'background-color');
kinds('bg', 'accent-color');
kinds(
  'fg',
  'color -webkit-text-fill-color -webkit-text-stroke-color caret-color text-decoration-color ' +
    'text-emphasis-color fill stroke stop-color flood-color lighting-color',
);
kinds(
  'bd',
  'border-top-color border-right-color border-bottom-color border-left-color ' +
    'border-block-start-color border-block-end-color border-inline-start-color ' +
    'border-inline-end-color outline-color column-rule-color',
);
kinds('struct', 'box-shadow text-shadow scrollbar-color filter');
kinds('image', 'background-image');
kinds('clip', 'background-clip -webkit-background-clip');
kinds('scheme', 'color-scheme');
/** A colour scheme that is dark for everybody, or not known. */
export const ONLY_DARK = /^(?!.*light).*dark|var\(/i;
kinds('blend', 'mix-blend-mode');
kinds('all', 'all');
// not mirrored, but the role of a line depends on them
const MASK = 8;
kinds(SIZE, 'width height');
kinds(TURN, 'transform rotate');
kinds(MASK, 'mask-image');

/** `all` in a block: the same word for everything that has a mirror (R59). */
const everything = (word: string, important: string) =>
  [...KINDS].flatMap(([property, kind]) => {
    if (typeof kind === 'number' || kind === 'clip' || kind === 'all') return [];
    // what a page starts from is light, except the text, which follows the scheme
    const value = kind === 'scheme' && word === 'initial' ? 'dark' : word;
    return `${property}:${value}${important}`;
  });

const kindOf = (property: string) => (property.startsWith('--') ? 'custom' : KINDS.get(property));

/** What one declaration becomes, and how much of it the gate has refused. */
type Made = { texts: string[]; unclosed: number };
export type Memo = {
  /** By property and role, then by value: a style sheet says the same thing many times. */
  tables: Map<string, Map<string, Made>>;
  size: number;
  /** Custom properties that have companions somewhere in the document. */
  names: Map<string, Level>;
  /** Counts what is learned about names. */
  raises: number;
};

/** A filter with one of these can need another text. */
const TELLING = /shadow|invert|(?:brightness|contrast)\(0(?![.\d])/i;
/** With a dark ground these make a picture dark too. A variable mostly holds one of them. */
const DARKENS = /multiply|darken|burn|var\(/i;

const MEMO_LIMIT = 20_000;
/** Forgetting a name costs a reset, so only a page that makes them without end gets here. */
const NAMES_LIMIT = 100_000;
export const newMemo = (): Memo => ({ tables: new Map(), size: 0, names: new Map(), raises: 0 });

/** Notes that a name has companions. */
export function learn(memo: Memo, name: string, level: Level) {
  if (level <= (memo.names.get(name) ?? 0)) return;
  if (memo.names.size >= NAMES_LIMIT) memo.names.clear();
  memo.names.set(name, level);
  memo.raises++;
}

export type BlockContext = {
  gate: Gate;
  /** Renders with the current parameters: a declaration is checked as it will be written. */
  render: Render;
  /** Does the browser accept this text as this declaration? */
  supports: (property: string, value: string) => boolean;
  stats: Stats;
  memo: Memo;
  absolutize?: Absolutize | undefined;
  surfaces?: (() => SurfaceLookup) | undefined;
  /** The block of a keyframe: a helper property would jump there instead of changing smoothly. */
  isFrame?: boolean;
  /** Behind the names of paint helpers: every frame has its own, so none of them changes (R37). */
  suffix?: string;
  /** The block of a style="" attribute. */
  isInline?: boolean;
  /**
   * Told of every custom property that is declared, with the level up to which what is written for
   * it has resets. When the document knows a higher one by now it would be another text. `before`:
   * the level that was known until then.
   */
  declared?: ((name: string, level: Level, before: Level) => void) | undefined;
  /** Shorthands of a rule that only the source text still knows (R25). */
  lost?: ((owner: StyleOwner) => LostEntry[]) | undefined;
};

const NOTHING: string[] = [];

/** Kinds with a value that is one colour. */
const COLORS = new Set<Kind>(['surface', 'bg', 'fg', 'bd']);

/** One literal colour, for a property without a helper. */
function plain(property: string, kind: Kind, role: Role, value: string, important: string) {
  const slot = literalSlot(role, value);
  if (kind !== 'surface' || role === 'fg') return [`${property}:${slot}${important}`];
  return maskPair(literalSlot('fg', value), slot, important);
}

/** The declarations for one declaration of the page, whole or not at all. */
function rewrite(
  property: string,
  kind: Kind,
  role: Role | null,
  value: string,
  important: string,
  ctx: BlockContext,
  { onInk = false, facts }: { onInk?: boolean; facts?: () => BlockFacts } = {},
): string[] {
  const { gate, absolutize } = ctx;
  const checked = (...texts: string[]) => {
    if (texts.every((text) => gate.whole(ctx.render(text)))) return texts;
    gate.unclosed++;
    return NOTHING;
  };
  if (kind === 'custom') {
    const { memo } = ctx;
    const known = memo.names.get(property) ?? 0;
    const made = companions(escapeIdent(property), value, important, { absolutize, known });
    learn(memo, property, made.level);
    return made.ours ? made.declarations : checked(...made.declarations);
  }
  const declare = (text: string) => `${property}:${text}${important}`;
  const word = value.toLowerCase();
  if (KEEP.has(word)) return [declare(word)];
  if (kind === 'blend') {
    return checked(declare(DARKENS.test(value) ? `var(${BLEND}, ${value})` : value));
  }
  if (property === 'filter' && !ctx.isFrame) {
    const how: Rewrite = { role: 'bg', mode: 'struct', absolutize };
    const dark = darkFilter(value, (rest) => rewriteValue(rest, how) || 'none');
    if (dark) return checked(...dark.helpers.map((one) => one + important), declare(dark.text));
  }
  if (facts) {
    const how: Rewrite = { role: 'bg', mode: 'struct', absolutize };
    const text = rewriteLines(value, how, (line) => shadowRole(line, facts()));
    if (text) return checked(declare(text));
  }
  if (kind === 'struct' || kind === 'image') {
    const as = (role: Role): [string, boolean] => {
      const how: Rewrite = { role, mode: 'struct', absolutize, image: kind === 'image', onInk };
      return [rewriteValue(value, how), !!how.changed];
    };
    const [text, changed] = as('bg');
    if (kind === 'struct' || !changed || !/gradient\(/i.test(value)) return checked(declare(text));
    // an element with background-clip: text gets the ink variant (R27)
    return checked(
      `--dm--g:var(--dm--clip) ${as('fg')[0]}${important}`,
      declare(`var(--dm--g, ${text})`),
    );
  }
  const color = role && parseColor(value);
  const helper = PAINTS.get(property);
  if (color && !helper) return plain(property, kind, role, value, important);
  if (kind === 'surface' && role !== 'fg') {
    const surface = role ? rewriteColor(value, role) : value;
    return checked(...maskPair(rewriteColor(value, 'fg'), surface, important));
  }
  if (!color || !helper) return checked(declare(role ? rewriteColor(value, role) : value));
  const out: string[] = [];
  let text = literalSlot(role, value);
  otherPaints(property, color).forEach(([toggle, other], i) => {
    const name = helper + (i || '') + (ctx.suffix ?? '');
    out.push(`${name}:var(${toggle}) ${other ? literalSlot(other, value) : value}${important}`);
    text = `var(${name}, ${text})`;
  });
  return checked(...out, declare(text));
}

/** The declarations for a colour that does not come from a declaration block. */
export const declarationsFor = (property: string, role: Role, value: string, ctx: BlockContext) =>
  rewrite(property, role, role, value, '', ctx);

/** The same, answered from the memo when this declaration was seen before. */
function rewritten(
  property: string,
  kind: Kind,
  role: Role | null,
  value: string,
  important: string,
  ctx: BlockContext,
): string[] {
  // most values are a keyword or a literal, which are written faster than looked up
  if (kind !== 'custom' && KEEP.has(value)) return [`${property}:${value}${important}`];
  if (role && COLORS.has(kind) && parseColor(value) && !PAINTS.has(property)) {
    return plain(property, kind, role, value, important);
  }
  const { gate, memo } = ctx;
  // what a custom property becomes depends on what is known about its name
  const how = kind === 'custom' ? (memo.names.get(property) ?? 0) : role;
  const slot = `${property}|${how}${important}${ctx.suffix ?? ''}`;
  let table = memo.tables.get(slot);
  if (!table) memo.tables.set(slot, (table = new Map()));
  let made = table.get(value);
  if (made) {
    gate.unclosed += made.unclosed;
    return made.texts;
  }
  const before = gate.unclosed;
  const texts = rewrite(property, kind, role, value, important, ctx);
  made = { texts, unclosed: gate.unclosed - before };
  // the same relative url means another file in another sheet
  if (/url\(/i.test(value)) return texts;
  if (memo.size++ >= MEMO_LIMIT) {
    memo.tables.clear();
    memo.size = 0;
  } else table.set(value, made);
  return texts;
}

/** The mirror of one declaration block, as template text per declaration. */
export function mirrorBlock(style: StyleBlock, ctx: BlockContext, owner?: StyleOwner): string[] {
  const names: string[] = [];
  const how: Kind[] = [];
  let has = 0;
  // every access goes through the browser: nothing is read twice
  for (let i = 0, n = style.length; i < n; i++) {
    const property = style[i]!;
    let kind = kindOf(property);
    if (kind === undefined) continue;
    if (kind === 'surface' && ctx.isFrame) kind = 'bg';
    if (typeof kind === 'number') has |= kind;
    else {
      names.push(property);
      how.push(kind);
    }
  }
  if (!names.length && (ctx.isFrame || !(has & MASK))) return NOTHING;
  if (names.includes('color')) has |= INK;

  const out: string[] = [];
  let pending: Set<string> | undefined;
  let known: BlockFacts | undefined;
  const facts = () => (known ??= blockFacts(style, owner, ctx.surfaces, has));
  let clip = false;
  const mask = has & MASK ? maskOf(style) : null;
  // the 4 sides of a border mostly have one colour
  let line = '';
  let lineIs: Role | null = null;

  for (let i = 0; i < names.length; i++) {
    const property = names[i]!;
    const kind = how[i]!;
    // beside other declarations only a property that nobody sets still says the word of "all"
    const asked = kind === 'all' ? 'math-depth' : property;
    const value = stripComments(style.getPropertyValue(asked));
    if (value === '' && kind !== 'custom') {
      (pending ??= new Set()).add(property);
      continue;
    }
    if (kind === 'clip') {
      clip ||= /\btext\b/.test(value);
      continue;
    }
    if (property === 'filter' && (ctx.isFrame || ctx.isInline)) {
      // nothing else competes with these blocks, and a copy would stop an animation
      if (!(ctx.isFrame ? /shadow/i : TELLING).test(value)) continue;
    }
    const important = style.getPropertyPriority(property) ? '!important' : '';
    if (kind === 'all') {
      if (CSS_WIDE.has(value)) out.push(...everything(value, important));
      continue;
    }
    if (kind === 'scheme') {
      if (ONLY_DARK.test(value)) (ctx.stats.darkFor ??= []).push(owner?.selectorText ?? ':root');
      // a CSS-wide keyword is copied: it must still beat the mirror of an earlier rule (R30)
      const isCopied = CSS_WIDE.has(value) && value !== 'initial';
      out.push(`${property}:${isCopied ? value : 'dark'}${important}`);
      continue;
    }
    if (kind === 'image' && /svg/i.test(value) && isOnInk(facts())) {
      out.push(...rewrite(property, kind, 'bg', value, important, ctx, { onInk: true }));
      continue;
    }
    if (property === 'box-shadow' && mayHaveLine(value)) {
      out.push(...rewrite(property, kind, 'bg', value, important, ctx, { facts }));
      continue;
    }
    let role: Role | null = 'bg';
    if (kind === 'fg') role = 'fg';
    else if (kind === 'bd') {
      if (value !== line) lineIs = lineRole((line = value), facts(), false);
      role = lineIs;
    } else if (property === 'background-color') {
      if (mask?.isInk) role = 'fg';
      else if (has & SIZE && facts().thin) role = lineRole(value, facts(), true);
    }
    const before = kind === 'custom' ? (ctx.memo.names.get(property) ?? 0) : 0;
    out.push(...rewritten(property, kind, role, value, important, ctx));
    if (kind === 'custom') ctx.declared?.(property, ctx.memo.names.get(property) ?? 0, before);
  }

  // a longhand that no shorthand explains may only be known from the source text
  pending?.delete('background-clip');
  pending?.delete('color-scheme');
  if (pending?.size) explain(style, pending, facts, out, ctx, owner);
  if (clip) out.push('--dm--clip:');
  if (mask && !ctx.isFrame) out.push(mask.text);
  return out;
}

/** Declarations for the longhands whose value sits in a shorthand with var(). */
function explain(
  style: StyleBlock,
  pending: Set<string>,
  facts: () => BlockFacts,
  out: string[],
  ctx: BlockContext,
  owner?: StyleOwner,
) {
  const { gate, absolutize } = ctx;
  const add = (texts: string[]) => {
    for (const text of texts) {
      if (gate.whole(ctx.render(text))) out.push(text);
      else gate.unclosed++;
    }
  };
  for (const shorthand of readableShorthands(style, gate, pending)) {
    add(expandShorthand(shorthand, pending, { facts, absolutize }));
  }
  const entries = pending.size && owner && ctx.lost ? ctx.lost(owner) : [];
  // the last one in the block wins
  for (const entry of entries.toReversed()) {
    if (!pending.size) break;
    if (!(entry.ok ??= ctx.supports(entry.property, entry.value))) continue;
    add(expandShorthand(entry, pending, { facts, absolutize }));
  }
  if (pending.size) ctx.stats.lost++;
}
