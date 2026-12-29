import type { Role } from '../color/roles.ts';
import { isColorToken, isVarToken, splitTop } from './tokens.ts';
import { type Rewrite, rewriteValue } from './value.ts';

// A thin shadow without blur is a line: around a box, or along one side of it (R28).

/** In px. What is wider is a ground of its own, or a film over the rest of the page. */
const THIN = 4;
const LENGTH = /^[-+]?(\d+(?:\.\d+)?|\.\d+)([a-z%]*)$/i;
const NUMBERS = /(?<![\w.-])\d*\.?\d+[a-z%]*/gi;
/** 2 lengths that no third one stands before, and then a zero or none. */
const UNBLURRED =
  /(?<![\w.%-]|[\d.][a-z%]*\s+)[-+]?[\d.]+[a-z]*\s+[-+]?[\d.]+[a-z]*(?:\s+0(?:px)?(?![\w.])|\s+[^\d\s.+-]|\s*$)/i;

/** Can a value have a line in it? */
export const mayHaveLine = (value: string) => UNBLURRED.test(value);

/** A length in px without its sign, or null. Of an expression it is the largest one in it. */
function sizeOf(token: string): number | null {
  if (/^(?:calc|min|max|clamp)\(/i.test(token)) {
    const sizes = (token.match(NUMBERS) ?? []).map((one) => sizeOf(one)!);
    return sizes.reduce((most, size) => Math.max(most, size), 0);
  }
  const m = LENGTH.exec(token);
  if (!m) return null;
  const size = parseFloat(m[1]!);
  const unit = m[2]!.toLowerCase();
  return size && size * (!unit || unit === 'px' ? 1 : /^r?em$/.test(unit) ? 16 : Infinity);
}

export type Line = { color: string; isInset: boolean; isRing: boolean };

/** What one layer draws when it is a line. `isSure`: it is known to be a part of a box-shadow. */
function lineIn(layer: string, isSure: boolean): Line | null {
  const all = splitTop(layer, ' ');
  const color = all.findLast(isColorToken) ?? all.findLast(isVarToken);
  const tokens = all.filter((token) => token !== color && !/^inset$/i.test(token));
  const at = tokens.findIndex((token) => sizeOf(token) !== null);
  if (!color || at < 0) return null;
  const [x, y, blur = 0, spread] = tokens.slice(at, at + 4).map(sizeOf);
  if (typeof x !== 'number' || typeof y !== 'number' || blur !== 0) return null;
  // a text-shadow has no spread
  if (spread === undefined && !isSure) return null;
  const isRing = !x && !y;
  // null: it is in a variable
  if (isRing && (spread === undefined || spread === 0)) return null;
  if (Math.max(x, y, spread ?? 0) > THIN) return null;
  return { color, isInset: all.some((token) => /^inset$/i.test(token)), isRing };
}

/**
 * The value of a shadow with a line in it, null: it has none. `roleOf` tells the role of a line,
 * null: it is copied.
 */
export function rewriteLines(
  value: string,
  ctx: Rewrite,
  roleOf: (line: Line) => Role | null,
  isSure = true,
): string | null {
  if (!mayHaveLine(value)) return null;
  let isFound = false;
  const layers = splitTop(value, ',').map((layer) => {
    const line = lineIn(layer, isSure);
    const role = line ? roleOf(line) : ctx.role;
    isFound ||= role !== ctx.role;
    if (!role) return layer;
    const how: Rewrite = { ...ctx, role, isSolid: role !== ctx.role };
    const text = rewriteValue(layer, how);
    ctx.changed ||= !!how.changed;
    return text;
  });
  return isFound ? layers.join(', ') : null;
}
