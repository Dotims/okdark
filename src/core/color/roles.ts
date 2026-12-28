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
  B1: number;
  DC: number;
  BW: number;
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
  B1: 0.34,
  DC: 0.8,
  BW: 10,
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

/** The role formulas of docs/COLOR.md section 4. Hue and alpha never change. */
export function transform(role: Role, [L, C, h]: Lch, P: Params, alpha = 1): Lch {
  if (role === 'fg') {
    const low = P.T - P.S * L;
    const above = Math.max(0, L - low);
    return [Math.max(L, low), Math.min(C, P.FC + P.FU * above), h];
  }
  const faint = faintness(alpha);
  const top = P.A + P.K * (1 - L) + P.M * C + faint;
  const cut = Math.min(1 - P.BC, Math.max(0, L - top));
  if (role === 'bg') return [Math.min(L, top), C * (1 - cut), h];
  const inverted = P.B0 - P.B1 * L;
  const vivid = Math.min(1, C * P.BW + faint);
  return [
    inverted + vivid * Math.max(0, Math.min(L, top) - inverted),
    C * (P.DC + vivid * (1 - cut - P.DC)),
    h,
  ];
}

/** True when the default bg role leaves a colour about as light as it is. Fixed numbers on purpose. */
export const stays = (color: Color) => 1.6 * color[0] - 0.5 * color[1] <= 1.032;

/** A number with at most 4 decimals. */
export const short = (x: number) => +x.toFixed(4);

export function printColor(lch: Lch, alpha: number): string {
  const [r, g, b] = oklchToBytes(lch);
  return alpha < 1 ? `rgba(${r}, ${g}, ${b}, ${short(alpha)})` : `rgb(${r}, ${g}, ${b})`;
}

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
  const [l, c, h, alpha] = color;
  return printColor(transform(role, [l, c, h], params, isStop ? 1 : alpha), alpha);
}
