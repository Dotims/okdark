// Colour maths on bytes: [r, g, b] or [r, g, b, a] with 0..255 channels and alpha 0..1.
const LINEAR = Float64Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/** OKLCH lightness of an sRGB colour, 0 to 1 (docs/COLOR.md section 1). */
export function lightness(r, g, b) {
  const lr = LINEAR[r];
  const lg = LINEAR[g];
  const lb = LINEAR[b];
  return (
    0.2104542553 * Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb) +
    0.793617785 * Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb) -
    0.0040720468 * Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  );
}

const luminance = ([r, g, b]) => {
  const at = (v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * at(r) + 0.7152 * at(g) + 0.0722 * at(b);
};

export const over = (top, under) => {
  const a = top[3] ?? 1;
  return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1);
};

/** WCAG contrast of two opaque colours, two decimals like the tables in research/README.md. */
export function contrast(a, b) {
  const x = luminance(a);
  const y = luminance(b);
  return +((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)).toFixed(2);
}

/** Largest difference of two colours over the four channels, in 1/255. */
export const distance = (a, b) =>
  Math.max(
    ...[0, 1, 2].map((i) => Math.abs(a[i] - b[i])),
    Math.abs((a[3] ?? 1) - (b[3] ?? 1)) * 255,
  );

const clamp = (v) => Math.min(255, Math.max(0, v));
/** An opaque colour as `invert(1) hue-rotate(180deg)` paints it, the filter of invert mode. */
export function inverted([r, g, b]) {
  const [x, y, z] = [255 - r, 255 - g, 255 - b];
  // half a turn: twice the luminance that the filter counts with, less the colour itself
  const grey = 2 * (0.213 * x + 0.715 * y + 0.072 * z);
  return [grey - x, grey - y, grey - z].map(clamp).concat(1);
}
