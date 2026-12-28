import { type Lch, oklchToBytes } from '../color/oklch.ts';
import { type Params, transform } from '../color/roles.ts';
import { readDrawing, repaint } from '../rewrite/svg-data.ts';
import type { Bitmap, Look } from './look.ts';
import { inkOf } from './recolour.ts';
import { isPlate, keptColors } from './regions.ts';

const MAX = 256 * 1024;
const BLACK: Lch = [0, 0, 0];

const hex = (byte: number) => Math.round(byte).toString(16).padStart(2, '0');

/**
 * An SVG file with the colours it has on a dark page: it stays a drawing and so stays sharp. What
 * it is was found from its pixels, `bitmap`. Null: it stays as it is.
 */
export function recolourSvgFile(
  svg: string,
  bitmap: Bitmap,
  look: Look,
  params: Params,
): string | null {
  // one that has colours for a dark page already, or one with a photo in it
  if (svg.length > MAX || /prefers-color-scheme\s*:\s*dark|<image\b/i.test(svg)) return null;
  const drawing = readDrawing(svg);
  if (!drawing) return null;
  const plate = look.kind === 'plate' ? look.plate : null;
  const isKept = look.kind === 'surface' ? () => false : keptColors(bitmap, plate);
  // the plate is a shape like all others here: it goes dark, and so does what is as light
  const flips = !!plate || (look.kind === 'ink' && look.flips);
  let isPlateNext = !!plate;
  return repaint(drawing, (color) => {
    const [l, c, h, alpha] = color ?? [...BLACK, 1];
    const [r, g, b] = oklchToBytes([l, c, h]);
    // the first shape in its colour is the plate, the others can be letters in that colour
    const isThePlate = isPlateNext && isPlate(plate, r, g, b);
    if (isThePlate) isPlateNext = false;
    else if (isKept(r, g, b)) return null;
    const made =
      look.kind === 'surface'
        ? transform('bg', [l, c, h], params)
        : inkOf([l, c, h], flips, params);
    return `#${[...oklchToBytes(made), alpha * 255].map(hex).join('')}`;
  });
}
