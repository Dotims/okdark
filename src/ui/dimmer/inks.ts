import { contrast, rgbOf } from '../../core/color/contrast.ts';
import type { Rgb } from '../../core/color/contrast.ts';
import { parseColor } from '../../core/color/parse.ts';
import { literalOut } from '../../core/color/roles.ts';
import type { Params } from '../../core/color/roles.ts';

const bytes = (color: string) => rgbOf(parseColor(color)!);

/** Black and dark grey text of a white page. The grey is given up where it could not be read. */
export function inksOf(params: Params, ground: string) {
  const [ink, quiet] = ['#000', '#222'].map((color) => literalOut(color, 'fg', params)!);
  return { ink: ink!, quiet: contrast(bytes(ground), bytes(quiet!)) < 4.5 ? ink! : quiet! };
}

/** The dimmest mix of an ink with its ground that can still be read without effort. */
export function dimOf(ground: string, ink: string): string {
  const [from, to] = [bytes(ground), bytes(ink)];
  for (let share = 0.4; share < 1; share += 0.02) {
    const mix = from.map((byte, i) => Math.round(byte + (to[i]! - byte) * share)) as Rgb;
    if (contrast(from, mix) >= 6) return `rgb(${mix.join(' ')})`;
  }
  return ink;
}
