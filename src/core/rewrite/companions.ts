import { COLOR_WORDS, CSS_WIDE, parseColor } from '../color/parse.ts';
import type { Role } from '../color/roles.ts';
import { literalSlot } from '../template/slots.ts';
import { darkFilter } from './filters.ts';
import { type Line, rewriteLines } from './shadows.ts';
import {
  isColorToken,
  isImageToken,
  isOurs,
  isVarToken,
  splitTop,
  tidy,
  varName,
} from './tokens.ts';
import { type Absolutize, rewriteColor, rewriteValue } from './value.ts';

const ROLES: Role[] = ['bg', 'fg', 'bd'];
/** Of a variable that holds a whole shorthand value: its background colour, image and line colour. */
const PARTS = ['bgc', 'bgi', 'bdc'] as const;
const LINE_STYLE = /^(?:solid|dashed|dotted|double|groove|ridge)$/i;
const IMAGE = /(?:url|gradient|image|image-set|cross-fade)\(/i;
/** What a relative address means is only known where the variable is used. */
const FULL_URL = /^url\(\s*["']?https?:/i;

/** Which companions a name has: none, one per role, or also those for the parts of a shorthand. */
export type Level = 0 | 1 | 2;

export type Companions = {
  declarations: string[];
  level: Level;
  /** Built from numbers and our own words only: nothing of the page is in the values. */
  ours: boolean;
};

export type CompanionContext = {
  absolutize?: Absolutize | undefined;
  /** What another definition of the name has. Without a value of its own it would be inherited. */
  known?: Level | undefined;
};

/** Companion properties of one custom property (docs/REWRITE-RULES.md R17 to R19). */
export function companions(
  name: string,
  source: string,
  important: string,
  { absolutize, known = 0 }: CompanionContext = {},
): Companions {
  const value = tidy(source);
  const declarations: string[] = [];
  if (isOurs(name) || (!value && !known)) return { declarations, level: 0, ours: false };
  const missing = new Set<string>(PARTS);
  const add = (suffix: string, text: string) => {
    missing.delete(suffix);
    declarations.push(`${name}--dm${suffix}:${text}${important}`);
  };
  const result = (level: Level, ours: boolean): Companions => {
    const none = CSS_WIDE.has(value) ? value : 'initial';
    if (known === 2) for (const part of missing) add(part, none);
    return { declarations, level, ours };
  };

  if (parseColor(value)) {
    for (const role of ROLES) add(role, literalSlot(role, value));
    return result(1, true);
  }

  // one function alone is a part of a filter: what the others do is not known
  const filter =
    /\)\s+[a-z-]+\(/i.test(value) &&
    darkFilter(value, (rest) => rewriteValue(rest, { role: 'bg', mode: 'struct', absolutize }));
  if (filter) {
    declarations.push(...filter.helpers.map((one) => one + important));
    add('bg', filter.text);
    return result(1, false);
  }

  const texts: string[] = [];
  for (const role of ROLES) {
    const ctx = { role, mode: 'struct' as const, absolutize, changed: false };
    // what it is drawn on is not known here
    const roleOf = ({ isInset, isRing }: Line) => (isInset && !isRing ? role : 'bd');
    const text =
      (role === 'bg' && rewriteLines(value, ctx, roleOf, false)) || rewriteValue(value, ctx);
    if (!ctx.changed) break;
    texts.push(text);
  }
  if (!texts.length) {
    // no colour in it: the companions follow, where the name has some
    if (known || COLOR_WORDS.has(value.toLowerCase())) texts.push(value, value, value);
    else if (!FULL_URL.test(value) && !(/\s/.test(value) && IMAGE.test(value))) {
      return result(0, false);
    }
  }
  texts.forEach((text, i) => add(ROLES[i]!, text));

  const layers = splitTop(value, ',');
  const last = splitTop(layers.at(-1) ?? '', ' ');
  const isOne = layers.length === 1 && last.length === 1;
  if (isOne && !FULL_URL.test(value)) {
    const alias = isVarToken(value) && varName(value);
    if (alias) for (const part of PARTS) add(part, `var(${alias}--dm${part})`);
    return result(declarations.length ? 1 : 0, false);
  }
  const images = layers.map((layer) => splitTop(layer, ' ').find(isImageToken));
  const hasImage = images.some(Boolean);
  if (hasImage) {
    const ctx = { role: 'bg' as const, mode: 'struct' as const, absolutize };
    add('bgi', images.map((image) => (image ? rewriteValue(image, ctx) : 'none')).join(', '));
  }
  const color = last.findLast(isColorToken);
  // without a colour it is the last variable, if the value is a background or a line at all
  const variable = color ? undefined : last.findLast(isVarToken);
  const ground = color ?? (hasImage ? variable : undefined);
  if (ground) add('bgc', rewriteColor(ground, 'bg'));
  if (layers.length === 1) {
    const line = color ?? (last.some((token) => LINE_STYLE.test(token)) ? variable : undefined);
    if (line) add('bdc', rewriteColor(line, 'bd'));
  }
  return result(missing.size < PARTS.length ? 2 : 1, false);
}
