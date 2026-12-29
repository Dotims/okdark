import type { Color } from './parse.ts';

/** Lightness 0..1, chroma, hue in radians. */
export type Lch = readonly [l: number, c: number, h: number];

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** sRGB channels 0..1, gamma encoded, to OKLCH (docs/COLOR.md section 1). */
export function rgbToOklch(red: number, green: number, blue: number): Lch {
  const r = toLinear(red);
  const g = toLinear(green);
  const b = toLinear(blue);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}

/** The lightness of a grey after invert(1). */
export const inverted = (lightness: number) => Math.cbrt(toLinear(1 - toGamma(lightness ** 3)));

/** OKLCH to sRGB bytes. Clamped per channel on linear values, the way the browser does it. */
export function oklchToBytes(lch: Lch | Color): [r: number, g: number, b: number] {
  const L = lch[0];
  const a = lch[1] * Math.cos(lch[2]);
  const b = lch[1] * Math.sin(lch[2]);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const byte = (x: number) => Math.round(toGamma(clamp01(x)) * 255);
  return [
    byte(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    byte(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    byte(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}
