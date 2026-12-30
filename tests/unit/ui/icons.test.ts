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
  // a grey icon beside a coloured one is not enough: many people see no difference in the colour
  it.each([16, 32, 48, 128])('say on and off by their shape at %i px', (size) => {
    const [on, off] = [icon('icon', size), icon('icon-off', size)];
    expect([on.width, on.height, off.width, off.height]).toEqual([size, size, size, size]);
    const [a, b] = [shape(on), shape(off)];
    const different = a.filter((filled, i) => filled !== b[i]).length;
    expect(different / a.filter(Boolean).length).toBeGreaterThan(0.3);
  });

  it.each(['icon', 'icon-off'])(
    'leave 16 px around the large one, as the store asks: %s',
    (folder) => {
      const { data } = icon(folder, 128);
      const painted = Array.from({ length: 128 * 128 }, (_, i) => i).filter((i) => data[i * 4 + 3]);
      const sides = [painted.map((i) => i % 128), painted.map((i) => Math.floor(i / 128))];
      expect(Math.min(...sides.flat())).toBeGreaterThanOrEqual(16);
      expect(Math.max(...sides.flat())).toBeLessThan(112);
      // and it does not waste the room it has
      for (const side of sides) expect(Math.max(...side) - Math.min(...side)).toBeGreaterThan(85);
    },
  );
});
