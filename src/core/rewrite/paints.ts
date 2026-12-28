import type { Color } from '../color/parse.ts';
import type { Role } from '../color/roles.ts';

// Which role the paints of a drawing take (docs/REWRITE-RULES.md R43 to R45).

export const isPale = (c: Color) => c[3] >= 0.5 && c[0] >= 0.8 && c[1] < 0.05;
export const isVivid = (c: Color) => c[0] >= 0.5 && c[1] >= 0.1;
export const isDark = (c: Color) => c[3] >= 0.5 && c[0] < 0.6 && !isVivid(c);

/** With more colours than this that are not vivid a drawing is a picture. */
export const MAX_COLORS = 3;
export const isPicture = (colors: Color[]) =>
  colors.filter((color) => !isVivid(color)).length > MAX_COLORS;

/**
 * Role of each paint of an icon, null for one that stays. `black`: it also has currentColor or
 * shapes without a paint. `onInk`: it lies on a surface in the colour of the text.
 */
export function iconRoles(colors: Color[], black: boolean, onInk = false) {
  const isMixed = black || colors.length > 1;
  // dark and pale paints together: the pale ones go dark, so the icon keeps its inner contrast
  const flips = onInk || black || colors.some(isDark);
  return (color: Color): Role | null => {
    if (isPale(color)) return flips ? 'bg' : 'fg';
    // a logo keeps its colour, an icon in one colour is ink like a link
    return isMixed && isVivid(color) ? null : 'fg';
  };
}

/** The paint properties, and the helper property that holds another colour of each. */
export const PAINTS = new Map([
  ['fill', '--dm--f'],
  ['stroke', '--dm--s'],
  ['stop-color', '--dm--o'],
]);
/** A dark fill has two other colours. */
export const HELPERS = [...PAINTS.values(), '--dm--f1'];

/**
 * In an inline SVG a paint is ink unless the root of its drawing asks for another colour: the
 * switches that ask, and the role of that colour. Null: the colour of the page.
 */
export function otherPaints(property: string, color: Color): [string, Role | null][] {
  const isLine = property === 'stroke';
  if (isPale(color)) return [['--dm--flip', isLine ? 'bd' : 'bg']];
  if (isVivid(color)) return [['--dm--mixed', null]];
  if (isLine) return [['--dm--line', null]];
  const isGrey = property === 'fill' && isDark(color) && color[1] < 0.06;
  return isGrey
    ? [
        ['--dm--keep', null],
        ['--dm--bar', 'bd'],
      ]
    : [['--dm--keep', null]];
}
