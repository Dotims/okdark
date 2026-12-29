import type { Rgb } from './contrast.ts';
import { type Lch, oklchToBytes } from './oklch.ts';
import { type Color, parseColor } from './parse.ts';

/** bg: backgrounds. fg: text and other ink. bd: borders and lines. */
export type Role = 'bg' | 'fg' | 'bd';

/** Colour parameters, docs/COLOR.md section 3. */
export type Params = {
  A: number;
  K: number;
  M: number;
  BC: number;
  T: number;
  S: number;
  FC: number;
  FU: number;
  B0: number;
  /** There was a B1 with another meaning: a stored one must not count. */
  B2: number;
  B3: number;
};

export const DEFAULTS: Params = {
  A: 0.182,
  K: 0.6,
  M: 0.5,
  BC: 0.8,
  T: 0.93,
  S: 0.3,
  FC: 0.17,
  FU: 10,
  B0: 0.62,
  B2: 0.17,
  B3: 0.9,
};

export const PRESETS = {
  default: DEFAULTS,
  oled: { ...DEFAULTS, A: 0 },
  soft: { ...DEFAULTS, A: 0.22 },
  contrast: { ...DEFAULTS, M: 0.3 },
} as const satisfies Record<string, Params>;

export type PresetName = keyof typeof PRESETS;

/**
 * Up to this alpha a light surface or line is a highlight on something darker, and stays. A little
 * above 0.3, because 30% written as a hex byte is 0.302.
 */
export const FAINT = 0.305;
/** Lifts the ceiling of a faint colour out of the way. */
export const faintness = (alpha: number) => Math.max(0, 1000 * (FAINT - alpha));

/** A line over the lightness of the source: `white` for white, `rise` more for black. */
type Line = { white: number; rise: number };
type Greys = readonly [pale: Line, middle: Line];
const at = ({ white, rise }: Line, L: number) => white + rise * (1 - L);

/** Asked for with every colour, worked out once for a parameter set. */
const known = new WeakMap<Params, Greys>();

/**
 * How dark a pale grey may get: as far as the lower one of two lines. Right below white it keeps
 * the step in contrast that it had beside white, from there on it goes to the grey that stays.
 */
export function greysOf(P: Params): Greys {
  const before = known.get(P);
  if (before) return before;
  const { A, K } = P;
  // luminance as WCAG counts it: the cube of the lightness, and 0.05 more
  const ground = A ** 3 + 0.05;
  const stays = (DEFAULTS.A + K) / (1 + K);
  const pale = Math.cbrt((1.05 * ground) / (0.9 ** 3 + 0.05) - 0.05);
  const rise = Math.max(0, stays - pale) / (0.9 - stays);
  const greys: Greys = [
    { white: A, rise: ground / (1.05 * Math.max(A, 0.08) ** 2) },
    { white: stays - rise * (1 - stays), rise },
  ];
  known.set(P, greys);
  return greys;
}

/** Another ground than the default one is for what is about white. Other colours do not follow it. */
export const glow = ({ A }: Params) => DEFAULTS.A - A;

/** How light a line may get that is hardly there. A solid one ends at B0. */
export const SHEER_LINE = 0.9;
/** A line with so much chroma or more is as light as a fill, unless it is very dark. */
export const VIVID_LINE = 0.2;
/** How light a white line gets: on a lighter ground it needs more to be seen as well. */
export const whiteLine = ({ A, B2 }: Params) => B2 + 5 * A ** 3;

/** The role formulas of docs/COLOR.md section 4. Hue and alpha never change. */
export function transform(role: Role, lch: Lch | Color, P: Params, alpha = 1): Lch {
  const L = lch[0];
  const C = lch[1];
  const h = lch[2];
  if (role === 'fg') {
    const low = P.T - P.S * L;
    const above = Math.max(0, L - low);
    return [Math.max(L, low), Math.min(C, P.FC + P.FU * above), h];
  }
  const faint = faintness(alpha);
  const line = P.A + P.K * (1 - L) + P.M * C + glow(P) * Math.min(1, 10 * C + 5 * (1 - L)) + faint;
  const greys = greysOf(P);
  const top = Math.max(line, Math.min(at(greys[0], L), at(greys[1], L)));
  const cut = Math.min(1 - P.BC, Math.max(0, L - line));
  const ground = Math.min(L, top);
  const limit = SHEER_LINE - (SHEER_LINE - P.B0) * alpha;
  const inverted = Math.min(limit, whiteLine(P) + P.B3 * (1 - L) - Math.min(C, VIVID_LINE));
  return [role === 'bg' ? ground : Math.max(ground, inverted), C * (1 - cut), h];
}

/** True when the default bg role leaves a colour about as light as it is. Fixed numbers on purpose. */
export const stays = (color: Color) => 1.6 * color[0] - 0.5 * color[1] <= 1.032;

/** A number with at most 4 decimals. */
export const short = (x: number) => +x.toFixed(4);

/** The way that the browser writes a colour. */
export function printBytes(rgb: Rgb, alpha: number): string {
  const text = `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`;
  return alpha < 1 ? `rgba(${text}, ${short(alpha)})` : `rgb(${text})`;
}

export const printColor = (lch: Lch | Color, alpha: number) => printBytes(oklchToBytes(lch), alpha);

/**
 * A literal colour text transformed for a role, or null when it is not a literal. `isStop`: it is
 * a stop of a gradient or the colour of a shadow, where a low alpha is part of a fade.
 */
export function literalOut(
  text: string,
  role: Role,
  params: Params,
  isStop = false,
): string | null {
  const color = parseColor(text);
  if (!color) return null;
  return printColor(transform(role, color, params, isStop ? 1 : color[3]), color[3]);
}
