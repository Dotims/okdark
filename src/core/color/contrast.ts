import { oklchToBytes } from './oklch.ts';
import type { Color } from './parse.ts';

// Contrast as WCAG 2 counts it.

export type Rgb = [r: number, g: number, b: number];

export const rgbOf = ([l, c, h]: Color): Rgb => oklchToBytes([l, c, h]);

/** What is seen of a colour that lies on another one. */
export function over(color: Color, under: Rgb): Rgb {
  const [rgb, alpha] = [rgbOf(color), color[3]];
  const mix = (i: 0 | 1 | 2) => rgb[i] * alpha + under[i] * (1 - alpha);
  return [mix(0), mix(1), mix(2)];
}

const linear = (byte: number) =>
  byte <= 10.31475 ? byte / 3294.6 : ((byte / 255 + 0.055) / 1.055) ** 2.4;

const luminance = ([r, g, b]: Rgb) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

export function contrast(one: Rgb, other: Rgb): number {
  const [a, b] = [luminance(one) + 0.05, luminance(other) + 0.05];
  return Math.max(a, b) / Math.min(a, b);
}
