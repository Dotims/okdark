import { parseColor } from '../color/parse.ts';
import type { Role } from '../color/roles.ts';
import { literalSlot } from '../template/slots.ts';
import {
  isColorToken,
  isImageToken,
  isOurs,
  isVarToken,
  splitTop,
  tidy,
  varName,
} from './tokens.ts';
import type { Stats } from './types.ts';
import { rewriteColor, rewriteValue } from './value.ts';

const ROLES: Role[] = ['bg', 'fg', 'bd'];

export type Companions = {
  declarations: string[];
  /** Built from numbers and our own words only: nothing of the page is in the values. */
  ours: boolean;
};

/** Companion properties of one custom property (docs/REWRITE-RULES.md R17 to R19). */
export function companions(
  name: string,
  source: string,
  important: string,
  stats: Stats,
  absolutize?: (token: string) => string,
): Companions {
  const value = tidy(source);
  const declarations: string[] = [];
  const result = { declarations, ours: false };
  const add = (suffix: string, text: string) =>
    declarations.push(`${name}--dm${suffix}:${text}${important}`);
  if (!value || isOurs(name)) return result;

  if (parseColor(value)) {
    for (const role of ROLES) add(role, literalSlot(role, value));
    stats.literal += 3;
    stats.companions++;
    return { declarations, ours: true };
  }

  const texts: string[] = [];
  for (const role of ROLES) {
    const ctx = { role, mode: 'struct' as const, stats, absolutize, changed: false };
    const text = rewriteValue(value, ctx);
    if (!ctx.changed) break;
    texts.push(text);
  }
  if (texts.length === ROLES.length) {
    ROLES.forEach((role, i) => add(role, texts[i]!));
    stats.companions++;
  }

  const layers = splitTop(value, ',');
  const last = splitTop(layers.at(-1) ?? '', ' ');
  if (layers.length === 1 && last.length === 1) {
    const alias = isVarToken(value) && varName(value);
    if (alias) for (const s of ['bgc', 'bgi', 'bdc']) add(s, `var(${alias}--dm${s})`);
    return result;
  }
  const images = layers.map((layer) => splitTop(layer, ' ').find(isImageToken));
  if (images.some(Boolean)) {
    const ctx = { role: 'bg' as const, mode: 'struct' as const, stats, absolutize };
    add('bgi', images.map((image) => (image ? rewriteValue(image, ctx) : 'none')).join(', '));
  }
  const color = last.findLast(isColorToken);
  if (color) {
    add('bgc', rewriteColor(color, 'bg', stats));
    if (layers.length === 1) add('bdc', rewriteColor(color, 'bd', stats));
  }
  return result;
}
