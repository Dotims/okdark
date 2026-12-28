import type { Role } from '../color/roles.ts';
import { dynamicSlot } from '../template/slots.ts';
import type { Gate } from './gate.ts';
import { type BlockFacts, isOnInk, lineRole } from './lines.ts';
import { maskPair } from './masks.ts';
import {
  isColorToken,
  isImageToken,
  isVarToken,
  splitTop,
  stripComments,
  tidy,
  varName,
} from './tokens.ts';
import type { StyleBlock } from './types.ts';
import { type Absolutize, rewriteColor, rewriteValue } from './value.ts';

// Shorthands that hold var(): CSSOM reports their longhands as pending, with an empty value
// (docs/REWRITE-RULES.md section 6).

export type Shorthand = { property: string; value: string; important: boolean };

/** A shorthand found in the source text. `ok` keeps the answer of supports() (R25). */
export type LostEntry = Shorthand & { ok?: boolean };

const sides = (...names: string[]) => names.map((name) => `border-${name}-color`);
const BOX = sides('top', 'right', 'bottom', 'left');
const BLOCK = sides('block-start', 'block-end');
const INLINE = sides('inline-start', 'inline-end');

/** Shorthand to the colour longhands it sets. */
const LONGHANDS: Record<string, string[]> = {
  background: ['background-color', 'background-image'],
  border: BOX,
  'border-color': BOX,
  'border-top': sides('top'),
  'border-right': sides('right'),
  'border-bottom': sides('bottom'),
  'border-left': sides('left'),
  'border-block': BLOCK,
  'border-inline': INLINE,
  'border-block-color': BLOCK,
  'border-inline-color': INLINE,
  'border-block-start': sides('block-start'),
  'border-block-end': sides('block-end'),
  'border-inline-start': sides('inline-start'),
  'border-inline-end': sides('inline-end'),
  outline: ['outline-color'],
  'column-rule': ['column-rule-color'],
  'text-decoration': ['text-decoration-color'],
  '-webkit-text-stroke': ['-webkit-text-stroke-color'],
  'text-emphasis': ['text-emphasis-color'],
};
export const SHORTHANDS = Object.keys(LONGHANDS);
const INK = /^(?:text-|-webkit-)/;

/** The shorthands with var() whose text the CSSOM still knows, as long as something is pending. */
export function* readableShorthands(
  style: StyleBlock,
  gate: Gate,
  pending: ReadonlySet<string>,
): Generator<Shorthand> {
  for (const property of SHORTHANDS) {
    if (!pending.size) return;
    if (!LONGHANDS[property]!.some((longhand) => pending.has(longhand))) continue;
    const text = style.getPropertyValue(property);
    if (!/var\(/i.test(text) || !gate.closed(text, true)) continue;
    const important = !!style.getPropertyPriority(property);
    yield { property, value: tidy(stripComments(text)), important };
  }
}

export type ShorthandContext = {
  facts: () => BlockFacts;
  absolutize?: Absolutize | undefined;
};

/**
 * Declarations for the longhands of one shorthand that are still in `pending`. Those longhands are
 * taken out of `pending`: they are explained now, also when nothing is written for them.
 */
export function expandShorthand(
  { property, value, important }: Shorthand,
  pending: Set<string>,
  ctx: ShorthandContext,
): string[] {
  const all = LONGHANDS[property]!;
  const targets = all.filter((longhand) => pending.delete(longhand));
  if (!targets.length) return [];
  const out: string[] = [];
  const add = (longhand: string, text: string | null | undefined) => {
    if (text) out.push(`${longhand}:${text}${important ? '!important' : ''}`);
  };

  if (property === 'background') {
    const layers = splitTop(value, ',').map((layer) => splitTop(layer, ' '));
    if (targets.includes('background-color')) {
      // here the colour mostly stands in front
      const tokens = layers.at(-1)!.toReversed();
      const surface = lastColor(tokens, 'bg', 'bgc', ctx);
      const ink = lastColor(tokens, 'fg', null, ctx);
      if (surface && ink) for (const [name, text] of maskPair(ink, surface)) add(name, text);
    }
    if (targets.includes('background-image')) add('background-image', images(layers, ctx));
    return out;
  }

  const role = INK.test(property) ? 'fg' : 'bd';
  const tokens = splitTop(value, ' ');
  if (property.endsWith('-color')) {
    const colors = tokens.map((token) => lineColor(token, ctx));
    // 1 to 4 colours, given to the sides the way CSS does it
    all.forEach((longhand, i) => {
      if (targets.includes(longhand)) add(longhand, colors[i] ?? colors[i - 2] ?? colors[0]);
    });
    return out;
  }
  const color = lastColor(tokens, role, role === 'bd' ? 'bdc' : null, ctx);
  for (const longhand of targets) add(longhand, color);
  return out;
}

function lineColor(value: string, ctx: ShorthandContext): string {
  const role = lineRole(value, ctx.facts(), false);
  return role ? rewriteColor(value, role) : value;
}

const A_COLOR = /colou?r|clr|paint/i;
const NO_COLOR = /width|size|style|offset|thick|weight|radius|position|repeat|image|icon|url/i;

/** The variable that holds the colour: a name says it, or it is the last one. */
function colorVariable(tokens: string[]): string | undefined {
  const all = tokens.filter(isVarToken);
  const rest = all.filter((token) => !NO_COLOR.test(varName(token) ?? ''));
  return rest.findLast((token) => A_COLOR.test(varName(token)!)) ?? rest.at(-1) ?? all.at(-1);
}

/** The colour among the tokens of a shorthand (R21, R24), or null. */
function lastColor(
  tokens: string[],
  role: Role,
  whole: string | null,
  ctx: ShorthandContext,
): string | null {
  const isLine = role === 'bd';
  const literal = tokens.findLast(isColorToken);
  if (literal) return isLine ? lineColor(literal, ctx) : rewriteColor(literal, role);
  const token = colorVariable(tokens);
  const name = token && varName(token);
  if (!name) return null;
  const single = tokens.length === 1;
  const drawn = isLine && !single ? lineRole(token, ctx.facts(), false) : role;
  if (!drawn) return token;
  const color = `var(${name}--dm${drawn}, ${dynamicSlot(drawn, token)})`;
  return single && whole ? `var(${name}--dm${whole}, ${color})` : color;
}

/** The image layers of a background shorthand (R22), or null: the page's image stays. */
function images(layers: string[][], ctx: ShorthandContext): string | null {
  const found = layers.map((tokens) => tokens.find(isImageToken));
  const variables = layers.length === 1 && !found[0] ? layers[0]!.filter(isVarToken) : [];
  if (variables.length === 1) {
    // if it holds no image this is invalid, which is "none", as on the page
    const [token] = variables as [string];
    const name = varName(token);
    return name && `var(${name}--dmbgi, var(${name}--dmbg, ${token}))`;
  }
  const drawn = found.some((t) => t && /gradient\(|^url\(/i.test(t));
  const unknown = layers.some((tokens, i) => !found[i] && tokens.some(isVarToken));
  if (!drawn || unknown) return null;
  const { absolutize } = ctx;
  const onInk = isOnInk(ctx.facts());
  const how = { role: 'bg', mode: 'struct', image: true, absolutize, onInk } as const;
  return found.map((token) => (token ? rewriteValue(token, { ...how }) : 'none')).join(', ');
}
