import fs from 'node:fs';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import type { Bitmap } from '../../../src/core/images/look.ts';

export type Pixel = readonly [red: number, green: number, blue: number, alpha?: number];
type Shape = readonly [has: (x: number, y: number) => boolean, color: Pixel];

export const box =
  (left: number, top: number, right: number, bottom: number) => (x: number, y: number) =>
    x >= left && x < right && y >= top && y < bottom;
export const disc = (cx: number, cy: number, radius: number) => (x: number, y: number) =>
  Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < radius;

/** A row of signs like the letter E, 14 pixels high with strokes of 3. */
export const letters = (left: number, top: number, count: number) => (x: number, y: number) => {
  const [column, row] = [(x - left) % 13, y - top];
  if (x < left || x >= left + 13 * count || row < 0 || row >= 14 || column >= 10) return false;
  return column < 3 || row < 3 || row >= 11 || (row >= 5 && row < 8);
};

/** Every shape covers the ones before it. */
export function draw(width: number, height: number, ground: Pixel, ...shapes: Shape[]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      const [red, green, blue, alpha = 255] = shapes.findLast(([has]) => has(x, y))?.[1] ?? ground;
      data.set([red, green, blue, alpha], i);
    }
  }
  return { data, width, height };
}

export const pixelAt = ({ data, width }: Bitmap, x: number, y: number) => [
  ...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4),
];

/** A picture of the fixtures. */
export function read(file: string): Bitmap {
  const bytes = fs.readFileSync(`tests/fixtures/${file}`);
  const { data, width, height } = file.endsWith('.png')
    ? PNG.sync.read(bytes)
    : jpeg.decode(bytes, { useTArray: true });
  return { data: new Uint8ClampedArray(data), width, height };
}
