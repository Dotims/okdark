import { KEEP, parseColor } from '../color/parse.ts';
import { FAINT, type Role } from '../color/roles.ts';
import { alphaSlot, dynamicSlot, literalSlot, stopSlot } from '../template/slots.ts';
import { recolourSvg } from './svg-data.ts';
import { COLOR_FUNCTIONS, ESCAPE, isOurs, matchParen, nameIn, tidy, topComma } from './tokens.ts';

/** Makes the URL of a whole url() token absolute (R11). */
export type Absolutize = (token: string) => string;

export type Rewrite = {
  role: Role;
  /** pure: the value is one colour. struct: colours sit inside a larger value. */
  mode: 'pure' | 'struct';
  absolutize?: Absolutize | undefined;
  /** The value of background-image: a top level var() may hold an image (R14). */
  image?: boolean;
  /** Its colours are no part of a fade, although they sit inside a larger value. */
  isSolid?: boolean;
  /** Its icons lie on a surface in the colour of the text (R45). */
  onInk?: boolean | undefined;
  /** Set when a colour, a var() or an icon was found. */
  changed?: boolean;
};

const MAX_DEPTH = 64;
const NAME = String.raw`(?:[\w-]|[^\x00-\x7f]|${ESCAPE})*`;
/** 1: copied as it is (a string, a number with its unit). 2: a hash. 3: an identifier. */
const TOKEN = new RegExp(
  String.raw`("(?:[^"\\]|\\[\s\S])*"?|'(?:[^'\\]|\\[\s\S])*'?|(?:\d|\.\d)[\d.]*[a-zA-Z%]*)` +
    String.raw`|(#${NAME})|((?:[a-zA-Z_]|[^\x00-\x7f]|${ESCAPE}|-(?=[\w\\-]|[^\x00-\x7f])(?!\d))${NAME})`,
  'g',
);
/** rgb() with literal channels and a variable alpha (R9). */
const ALPHA_VAR =
  /^rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)\s*[,/]\s*(var\([^()]*(?:\([^()]*\)[^()]*)?\))\s*\)$/i;

/** Template text of a value: every colour becomes a slot (docs/REWRITE-RULES.md R6 to R16). */
export function rewriteValue(text: string, ctx: Rewrite, depth = 0): string {
  if (depth > MAX_DEPTH) return text;
  let out = '';
  let i = 0;
  for (;;) {
    TOKEN.lastIndex = i;
    const m = TOKEN.exec(text);
    if (!m) return out + text.slice(i);
    const token = m[0];
    out += text.slice(i, m.index);
    i = m.index + token.length;
    if (m[1] !== undefined) out += token;
    else if (text[i] !== '(' || m[2] !== undefined || token.includes('\\')) {
      out += literal(token, ctx) ?? token;
    } else {
      const end = matchParen(text, i);
      out += rewriteCall(token, text.slice(i + 1, end), text.slice(m.index, end + 1), ctx, depth);
      i = end + 1;
    }
  }
}

const isFade = ({ mode, isSolid }: Rewrite) => mode === 'struct' && !isSolid;

function literal(text: string, ctx: Rewrite): string | null {
  const color = parseColor(text);
  if (!color) return null;
  ctx.changed = true;
  const isFading = isFade(ctx) && ctx.role !== 'fg' && color[3] < FAINT;
  return (isFading ? stopSlot : literalSlot)(ctx.role, text);
}

function rewriteCall(name: string, inner: string, full: string, ctx: Rewrite, depth: number) {
  const low = name.toLowerCase();
  if (low === 'var') return rewriteVar(inner, ctx, depth);
  if (low === 'url') {
    const icon = recolourSvg(full, { onInk: ctx.onInk, isGround: ctx.image });
    if (!icon) return ctx.absolutize?.(full) ?? full;
    ctx.changed = true;
    return icon;
  }
  if (!COLOR_FUNCTIONS.has(low)) return `${name}(${rewriteValue(inner, ctx, depth + 1)})`;
  const done = literal(full, ctx);
  if (done) return done;
  ctx.changed = true;
  // the page has a line for a dark ground, and the inverted line would make a dark one light
  if (ctx.role === 'bd' && /light-dark\(/i.test(full)) return full;
  const alpha = ALPHA_VAR.exec(full);
  const color = alpha && `rgb(${alpha[1]} ${alpha[2]} ${alpha[3]})`;
  if (color && parseColor(color)) return alphaSlot(ctx.role, color, alpha[4]!);
  return dynamicSlot(ctx.role, full, isFade(ctx));
}

function rewriteVar(inner: string, ctx: Rewrite, depth: number): string {
  const original = `var(${inner})`;
  const name = nameIn(inner);
  if (!name || isOurs(name)) return original;
  ctx.changed = true;
  const companion = `${name}--dm${ctx.role}`;
  if (ctx.mode === 'pure' && depth === 0) {
    return `var(${companion}, ${dynamicSlot(ctx.role, original)})`;
  }
  const comma = topComma(inner);
  const keep =
    comma < 0
      ? original
      : `var(${name}, ${rewriteValue(tidy(inner.slice(comma + 1)), ctx, depth + 1)})`;
  const value = `var(${companion}, ${keep})`;
  return ctx.image && depth === 0 ? `var(${name}--dmbgi, ${value})` : value;
}

/** The value of a pure colour property. */
export function rewriteColor(value: string, role: Role): string {
  // most values are a literal colour and nothing else
  if (parseColor(value)) return literalSlot(role, value);
  return KEEP.has(value.toLowerCase()) ? value : rewriteValue(value, { role, mode: 'pure' });
}
