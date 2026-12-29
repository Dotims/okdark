import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';

const icon = (folder: string, size: number) =>
  PNG.sync.read(
    fs.readFileSync(path.resolve(import.meta.dirname, `../../../public/${folder}/${size}.png`)),
  );
const shape = (png: PNG) =>
  Array.from({ length: png.width * png.height }, (_, i) => png.data[i * 4 + 3]! > 127);

describe('the toolbar icons', () => {
  it.each([16, 32, 48, 128])('say on and off by their shape at %i px', (size) => {
    const [on, off] = [icon('icon', size), icon('icon-off', size)];
    expect([on.width, on.height, off.width, off.height]).toEqual([size, size, size, size]);
    const [a, b] = [shape(on), shape(off)];
    const different = a.filter((filled, i) => filled !== b[i]).length;
    expect(different / a.filter(Boolean).length).toBeGreaterThan(0.3);
  });

  it.each([
    [16, 0],
    [32, 0],
    [48, 0],
    [128, 16],
  ])('have upright edges on the pixels at %i px', (size, margin) => {
    // across the second mark of the scale and the gaps beside it
    const png = icon('icon', size);
    const at = (x: number) => margin + Math.round(((size - 2 * margin) * x) / 64);
    const row = (at(44) - 1) * size;
    const alphas = Array.from(
      { length: at(56) - at(41) },
      (_, i) => png.data[(row + at(41) + i) * 4 + 3],
    );
    expect(new Set(alphas)).toEqual(new Set([0, 255]));
  });

  it.each(['icon', 'icon-off'])(
    'leave 16 px around the large one, as the store asks: %s',
    (folder) => {
      const filled = shape(icon(folder, 128)).flatMap((on, i) => (on ? [i] : []));
      const [xs, ys] = [filled.map((i) => i % 128), filled.map((i) => Math.floor(i / 128))];
      expect([Math.min(...xs), Math.max(...xs), Math.max(...ys)]).toEqual([16, 111, 111]);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(16);
    },
  );
});
