import { type Lch, oklchToBytes, rgbToOklch } from '../color/oklch.ts';
import { DEFAULTS, type Params, transform } from '../color/roles.ts';
import { type Bitmap, type Look, NEAR, type Rgb } from './look.ts';
import { ADAPT, KEEP, keptIn } from './regions.ts';

// The colours that a drawing gets on a dark page (docs/REWRITE-RULES.md section 18).

/** Below the first chroma a colour is grey, above the second it is a colour of its own. */
const GREY = 0.04;
const VIVID = 0.11;
/** A dark colour that is no grey is lifted less than text, so that it stays that colour. */
const LIFTED = 0.74;

/** From 0 for a grey to 1 for a colour, by chroma. */
const vividness = (chroma: number) => {
  const x = Math.min(1, Math.max(0, (chroma - GREY) / (VIVID - GREY)));
  return x * x * (3 - 2 * x);
};

/** Luminance as WCAG counts it, and 0.05 more. */
const bright = (lightness: number) => lightness ** 3 + 0.05;

/** Light grey goes dark. On any ground it has the contrast with white that it has by default. */
function flip(l: number, { A, T }: Params): number {
  const byDefault = T - (T - DEFAULTS.A) * l;
  return Math.min(T, Math.cbrt((bright(A) / bright(DEFAULTS.A)) * bright(byDefault) - 0.05));
}

/** Ink: grey as text, a colour only as light as it has to be. `flips`: light grey goes dark. */
export function inkOf([l, c, h]: Lch, flips: boolean, P: Params): Lch {
  const vivid = vividness(c);
  const grey = flips ? flip(l, P) : Math.max(l, P.T - P.S * l);
  const own = Math.max(l, LIFTED - P.S * l);
  return [grey + vivid * (own - grey), c, h];
}

const toLch = ([r, g, b]: Rgb) => rgbToOklch(r / 255, g / 255, b / 255);

/**
 * The colour that has to lie over the plate to look like this, and how much of it: the plate is
 * taken out, as if the drawing had been made on nothing. Grey can be a thin black, a colour of
 * which half would be enough is solid.
 */
function liftOff(color: Rgb, plate: Rgb): [color: Rgb, alpha: number] {
  let alpha = 0;
  for (let i = 0; i < 3; i++) {
    const [now, under] = [color[i]!, plate[i]!];
    if (now < under) alpha = Math.max(alpha, 1 - now / under);
    // a little lighter than the plate is noise
    else if (now - under >= NEAR) alpha = Math.max(alpha, (now - under) / (255 - under));
  }
  if (alpha < 0.02) return [plate, 0];
  alpha = Math.min(1, alpha / (1 - 0.5 * vividness(toLch(color)[1])));
  const over = (i: number) =>
    Math.min(255, Math.max(0, (color[i]! - (1 - alpha) * plate[i]!) / alpha));
  return [[over(0), over(1), over(2)], alpha];
}

/** Writes the new colours of a bitmap over the old ones. */
export function recolour(bitmap: Bitmap, look: Look, params: Params) {
  const { data } = bitmap;
  const plate = look.kind === 'plate' ? look.plate : null;
  const kept = look.kind === 'surface' ? null : keptIn(bitmap, plate);
  const make = (color: Rgb, isAdapted: boolean): number => {
    const [lifted, alpha] = plate ? liftOff(color, plate) : [color, 1];
    const lch = toLch(lifted);
    // a card that is lighter than the plate is a surface too
    const isCard = plate && Math.min(...color) > Math.max(...plate);
    const adapted = () =>
      look.kind === 'surface' || isCard
        ? transform('bg', lch, params)
        : inkOf(lch, look.kind === 'ink' && look.flips, params);
    const [red, green, blue] = isAdapted ? oklchToBytes(adapted()) : lifted.map(Math.round);
    return ((red! << 24) | (green! << 16) | (blue! << 8) | Math.round(alpha * 255)) >>> 0;
  };
  const memo = new Map<number, number>();
  for (let i = 0; i < data.length; i += 4) {
    const mark = kept ? kept[i / 4]! : ADAPT;
    if (!data[i + 3] || mark === KEEP) continue;
    const key = (mark << 24) | (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!;
    let made = memo.get(key);
    if (made === undefined) {
      memo.set(key, (made = make([data[i]!, data[i + 1]!, data[i + 2]!], mark === ADAPT)));
    }
    data[i] = made >>> 24;
    data[i + 1] = (made >>> 16) & 255;
    data[i + 2] = (made >>> 8) & 255;
    data[i + 3] = (data[i + 3]! * (made & 255)) / 255;
  }
}
