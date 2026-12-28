// Metrics that are read from pixels.
import { PNG } from 'pngjs';
import { contrast, lightness, over } from './colour.mjs';
import { LIGHT_L } from './config.mjs';

export const decode = (png) => PNG.sync.read(png);

const lightMemo = new Map();
function isLight(r, g, b) {
  const key = (r << 16) | (g << 8) | b;
  let light = lightMemo.get(key);
  if (light === undefined) lightMemo.set(key, (light = lightness(r, g, b) > LIGHT_L));
  return light;
}

/** Share of the pixels outside the masked boxes whose lightness is above 0.75. */
export function lightShare({ width, height, data }, masks = []) {
  const skip = new Uint8Array(width * height);
  for (const box of masks) {
    const left = Math.max(0, Math.floor(box.x));
    const right = Math.min(width, Math.ceil(box.x + box.width));
    const bottom = Math.min(height, Math.ceil(box.y + box.height));
    for (let y = Math.max(0, Math.floor(box.y)); y < bottom; y++) {
      if (right > left) skip.fill(1, y * width + left, y * width + right);
    }
  }
  let light = 0;
  let seen = 0;
  for (let i = 0, p = 0; i < skip.length; i++, p += 4) {
    if (skip[i]) continue;
    seen++;
    if (isLight(data[p], data[p + 1], data[p + 2])) light++;
  }
  return seen ? light / seen : 0;
}

const text = (colours) => colours.map((c) => `rgb(${c.slice(0, 3).join(', ')})`).join(' ');

/** The painted colour at a point of a box, given as shares of its width and height. */
export function pixelAt({ width, height, data }, box, [fx, fy]) {
  const x = Math.min(width - 1, Math.max(0, Math.floor(box.x + box.width * fx)));
  const y = Math.min(height - 1, Math.max(0, Math.floor(box.y + box.height * fy)));
  const colours = [[...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3), 1]];
  return { text: text(colours), colours };
}

/** The brightest and the darkest colour painted in a box: how far a mark stands out from its ground. */
export function extremes({ width, height, data }, box) {
  const black = [0, 0, 0, 1];
  const far = { bright: [-1], dark: [Infinity] };
  const right = Math.min(width, Math.floor(box.x + box.width));
  const bottom = Math.min(height, Math.floor(box.y + box.height));
  for (let y = Math.max(0, Math.ceil(box.y)); y < bottom; y++) {
    for (let x = Math.max(0, Math.ceil(box.x)); x < right; x++) {
      const p = (y * width + x) * 4;
      const colour = [data[p], data[p + 1], data[p + 2], 1];
      const value = contrast(colour, black);
      if (value > far.bright[0]) far.bright = [value, colour];
      if (value < far.dark[0]) far.dark = [value, colour];
    }
  }
  const colours = far.bright[1] ? [far.bright[1], far.dark[1]] : [];
  return { text: text(colours), colours };
}

/**
 * Contrast of an ink on what is painted in a box: with a tenth of the ground it is worse than this.
 * Null outside of the picture, and for an ink that is not there.
 */
export function contrastOn({ width, height, data }, ink, box) {
  if (!box || !ink?.[3]) return null;
  const grounds = new Map();
  let all = 0;
  const right = Math.min(width, Math.floor(box.x + box.width));
  const bottom = Math.min(height, Math.floor(box.y + box.height));
  for (let y = Math.max(0, Math.ceil(box.y)); y < bottom; y++) {
    for (let x = Math.max(0, Math.ceil(box.x)); x < right; x++, all++) {
      const p = (y * width + x) * 4;
      const key = (data[p] << 16) | (data[p + 1] << 8) | data[p + 2];
      grounds.set(key, (grounds.get(key) ?? 0) + 1);
    }
  }
  const rows = [...grounds].map(([key, count]) => {
    const ground = [key >> 16, (key >> 8) & 255, key & 255, 1];
    return [contrast(over(ink, ground), ground), count];
  });
  let sum = 0;
  return rows.sort(([a], [b]) => a - b).find(([, count]) => (sum += count) > all / 10)?.[0] ?? null;
}

/** Share of pixels that differ by more than 8/255 in any channel. Pictures of unequal size differ as a whole. */
export function differingShare(a, b) {
  if (a.width !== b.width || a.height !== b.height) return 1;
  let differ = 0;
  for (let p = 0; p < a.data.length; p += 4) {
    if (
      Math.abs(a.data[p] - b.data[p]) > 8 ||
      Math.abs(a.data[p + 1] - b.data[p + 1]) > 8 ||
      Math.abs(a.data[p + 2] - b.data[p + 2]) > 8
    ) {
      differ++;
    }
  }
  return differ / (a.data.length / 4);
}
