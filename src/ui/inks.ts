import { contrast, rgbOf } from '../core/color/contrast.ts';
import type { Rgb } from '../core/color/contrast.ts';
import { parseColor } from '../core/color/parse.ts';
import { literalOut } from '../core/color/roles.ts';
import type { Params } from '../core/color/roles.ts';
import { groundHex } from './look.ts';

/** What everything is printed with. dim: small words that wait. faint: large words that wait. */
export type Paper = { ground: string; ink: string; dim: string; faint: string; pen: string };

const WHITE = '#ffffff';
const NIGHT = '#121212';

/** The pen writes on every paper: a little deeper on a light one. */
export const PENS = { light: '#f0225a', dark: '#ff3d6e' } as const;

const bytes = (color: string) => rgbOf(parseColor(color)!);

/** The weakest mix of an ink with its ground that still has this contrast. */
function mixOf(ground: string, ink: string, wanted: number): string {
  const [from, to] = [bytes(ground), bytes(ink)];
  for (let share = 0.2; share < 1; share += 0.02) {
    const mix = from.map((byte, i) => Math.round(byte + (to[i]! - byte) * share)) as Rgb;
    if (contrast(from, mix) >= wanted) return `rgb(${mix.join(' ')})`;
  }
  return ink;
}

const isLight = (ground: string) =>
  contrast(bytes(ground), bytes('#000')) > contrast(bytes(ground), bytes('#fff'));

const printed = (ground: string, ink: string): Paper => ({
  ground,
  ink,
  dim: mixOf(ground, ink, 6),
  faint: mixOf(ground, ink, 3.2),
  pen: PENS[isLight(ground) ? 'light' : 'dark'],
});

/** A white page with black text, as okdark makes it. */
export const darkPaper = (params: Params): Paper =>
  printed(groundHex(params), literalOut('#000', 'fg', params)!);

/** A page with its own ground. One that ink or pen could not be read on is only light or dark. */
export function ownPaper(color: string | null, isDark = false): Paper {
  const ground = color && parseColor(color) ? color : isDark ? NIGHT : WHITE;
  const light = isLight(ground);
  const paper = printed(ground, light ? '#111111' : '#ececec');
  const [on, ink, pen] = [ground, paper.ink, paper.pen].map(bytes);
  if (contrast(on!, ink!) >= 9 && contrast(on!, pen!) >= 3) return paper;
  return printed(light ? WHITE : NIGHT, paper.ink);
}

export const isDark = ({ pen }: Paper) => pen === PENS.dark;
