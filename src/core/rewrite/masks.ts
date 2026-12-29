import { CSS_WIDE } from '../color/parse.ts';
import { splitTop } from './tokens.ts';
import type { StyleBlock } from './types.ts';

// An icon is often a background colour that is painted through a mask: that colour is ink, also
// when the mask and the colour come from different rules (docs/REWRITE-RULES.md R46).

/** The switch is set where an element has such a mask, the helper holds the colour as ink. */
const SWITCH = '--dm--mask';
const HELPER = '--dm--m';
export const MASK_HELPERS = [SWITCH, HELPER];

/** A gradient only fades a surface out, and a shape that is stretched to its box is an edge of one. */
const SURFACE = /^none$|gradient\(|preserveAspectRatio(?:=|%3d)\\?(?:["']|%2[27])none/i;
/** More than one layer is no icon either. */
const isIcon = (mask: string) => !SURFACE.test(mask) && splitTop(mask, ',').length === 1;

/** What the mask of a block makes of a background: in this block, and as text for all others. */
export function maskOf(style: StyleBlock): { isInk: boolean; text: string } {
  // the longhand is empty when the shorthand holds var()
  const property = style.getPropertyValue('mask-image') ? 'mask-image' : 'mask';
  const value = style.getPropertyValue(property).trim();
  const important = style.getPropertyPriority(property) ? '!important' : '';
  const word = value.length < 16 ? value.toLowerCase() : '';
  const isInk = !CSS_WIDE.has(word) && isIcon(value);
  const state = isInk ? '' : CSS_WIDE.has(word) ? word : 'initial';
  return { isInk, text: `${SWITCH}:${state}${important}` };
}

/** Declarations for a background that is ink where the switch is set. */
export const maskPair = (ink: string, surface: string, important: string): string[] =>
  ink === surface
    ? [`background-color:${surface}${important}`]
    : [
        `${HELPER}:var(${SWITCH}) ${ink}${important}`,
        `background-color:var(${HELPER}, ${surface})${important}`,
      ];
