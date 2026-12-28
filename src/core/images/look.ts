// What a bitmap is to a dark page, from its pixels alone (docs/REWRITE-RULES.md section 18).
// When in doubt it is a picture, and a picture is left alone.

export type Bitmap = {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
};
export type Rgb = readonly [red: number, green: number, blue: number];

export type Look =
  /** A drawing in dark ink with nothing behind it. `flips`: its dark lines lie on light fills. */
  | { kind: 'ink'; flips: boolean }
  /** A drawing on a light plate. */
  | { kind: 'plate'; plate: Rgb }
  /** Light from edge to edge without anything in it: a texture. */
  | { kind: 'surface' }
  /** A light picture. `level`: how light its light parts are, 0 to 1. */
  | { kind: 'light'; level: number }
  | { kind: 'picture' };

/** Alpha below which there is nothing, and from which a pixel has a colour of its own. */
export const CLEAR = 20;
export const SOLID = 128;
/** A pixel of the plate differs from its colour by no more than this. */
export const NEAR = 12;
/** A colour is no grey when its channels are this far apart. */
export const VIVID_SPREAD = 60;
/** More pixels than this are not needed to know what an image is. */
const ENOUGH = 250_000;

const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
export const luminance = (r: number, g: number, b: number) =>
  0.2126 * LINEAR[r]! + 0.7152 * LINEAR[g]! + 0.0722 * LINEAR[b]!;

/** Less than 3 to 1 on the dark ground of the default preset. */
export const DARK = 0.118;
export const LIGHT = 0.6;

type Rim = {
  /** The colour that most of the outermost pixels have, if they are the edge of a plate. */
  plate: Rgb | null;
  /** How much of the border is clear. */
  clear: number;
};

/** `least`: which part of the outermost pixels has to have one colour. */
function rimOf({ data, width, height }: Bitmap, least: number): Rim {
  const seen = new Map<number, number[]>();
  let [solid, clear, all] = [0, 0, 0];
  /** Notes the first pixel from the border that is there. Where it is, or -1. */
  const line = (start: number, step: number, length: number) => {
    all++;
    if (data[start + 3]! < CLEAR) clear++;
    for (let n = 0, i = start; n < length; n++, i += step) {
      if (data[i + 3]! < SOLID) continue;
      const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      const sum = seen.get(key) ?? [0, 0, 0, 0];
      seen.set(key, [sum[0]! + 1, sum[1]! + r, sum[2]! + g, sum[3]! + b]);
      solid++;
      return i;
    }
    return -1;
  };
  const [row, last] = [width * 4, (width * height - 1) * 4];
  let [inside, holes] = [0, 0];
  for (let y = 0; y < height; y += Math.ceil(height / 256)) {
    const from = line(y * row, 4, width);
    const to = line(y * row + row - 4, -4, width);
    for (let i = from; from >= 0 && i <= to; i += 4) {
      inside++;
      if (data[i + 3]! < CLEAR) holes++;
    }
  }
  for (let x = 0; x < width; x += Math.ceil(width / 256)) {
    line(x * 4, row, height);
    line(last - x * 4, -row, height);
  }
  const [most] = [...seen.values()].sort((a, b) => b[0]! - a[0]!);
  // light letters have gaps between them, a plate has none
  const isPlate = most && most[0]! > least * solid && holes < 0.05 * inside;
  const mean = (i: number) => Math.round(most![i]! / most![0]!);
  return { plate: isPlate ? [mean(1), mean(2), mean(3)] : null, clear: clear / all };
}

/** Counts of pixels, or of pairs of neighbours. */
type Stats = {
  all: number;
  clear: number;
  plate: number;
  /** Pixels of the plate that have its colour to the last bit but one: a lossy file has few. */
  exact: number;
  /** Everything that is not clear and not the plate. */
  ink: number;
  /** Ink in grey lines of at most 5 pixels with the plate on both sides. */
  thin: number;
  /** Changes along a row from ink to what is not ink. */
  edges: number;
  dark: number;
  darkGrey: number;
  light: number;
  vivid: number;
  /** Neighbours with one colour, with nearly one colour, and with another colour. */
  flat: number;
  close: number;
  far: number;
  /** Changes along a row from a dark grey to a light one, and from a dark grey to nothing. */
  inside: number;
  outside: number;
  /** Colours that make up 9 tenths of the ink. */
  colors: number;
  /** Pixels by lightness, in 32 steps. */
  levels: number[];
};

function statsOf({ data, width, height }: Bitmap, plate: Rgb | null): Stats {
  const s: Stats = {
    ...{ all: 0, clear: 0, plate: 0, exact: 0, ink: 0, thin: 0, edges: 0 },
    ...{ dark: 0, darkGrey: 0, light: 0, vivid: 0 },
    ...{ flat: 0, close: 0, far: 0, inside: 0, outside: 0, colors: 0 },
    levels: new Array<number>(32).fill(0),
  };
  const colors = new Map<number, number>();
  const step = Math.ceil((width * height) / ENOUGH);
  for (let y = 0; y < height; y += step) {
    // the pixel before: is it ink of an exact colour? the last solid thing: is it ink? and the last
    // grey that was met: 1 dark, 2 light, 0 nothing
    let [isInk, wasInk] = [false, false];
    let grey = 0;
    // how long the grey line is that began at the plate, -1 for none
    let line = -1;
    for (let i = y * width * 4, end = i + width * 4; i < end; i += 4) {
      s.all++;
      const [r, g, b, a] = [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!];
      const distance =
        plate && a >= CLEAR
          ? Math.max(Math.abs(r - plate[0]), Math.abs(g - plate[1]), Math.abs(b - plate[2]))
          : NEAR;
      if (a < CLEAR || distance < NEAR) {
        if (a < CLEAR) {
          s.clear++;
          line = -1;
        } else {
          s.plate++;
          if (distance <= 1) s.exact++;
          if (line > 0 && line <= 5) s.thin += line;
          line = 0;
        }
        if (grey === 1) s.outside++;
        if (wasInk) s.edges++;
        grey = 0;
        isInk = wasInk = false;
        continue;
      }
      if (a < SOLID) {
        isInk = false;
        line = -1;
        continue;
      }
      s.ink++;
      wasInk = true;
      const light = luminance(r, g, b);
      s.levels[Math.min(31, Math.floor(Math.cbrt(light) * 32))]!++;
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      line = line >= 0 && spread < 48 ? line + 1 : -1;
      if (spread > 90) s.vivid++;
      let now = -1;
      if (light < DARK) {
        s.dark++;
        if (spread < 48) {
          s.darkGrey++;
          now = 1;
        }
      } else if (light > LIGHT) {
        s.light++;
        if (spread < 48) now = 2;
      }
      if (now > 0) {
        if (now + grey === 3) s.inside++;
        else if (now === 1 && !grey) s.outside++;
        grey = now;
      }
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      colors.set(key, (colors.get(key) ?? 0) + 1);
      // the colour of a soft edge is not exact
      if (a < 250) {
        isInk = false;
        continue;
      }
      if (isInk) {
        const change = Math.max(
          Math.abs(r - data[i - 4]!),
          Math.abs(g - data[i - 3]!),
          Math.abs(b - data[i - 2]!),
        );
        if (change <= 1) s.flat++;
        else if (change <= 20) s.close++;
        else s.far++;
      }
      isInk = true;
    }
  }
  let covered = 0;
  for (const count of [...colors.values()].sort((a, b) => b - a)) {
    if (covered >= 0.9 * s.ink) break;
    covered += count;
    s.colors++;
  }
  return s;
}

/** 1 dark, 1 light, 3 dark, 1 light, 1 dark: a mark in a corner of a QR code. */
function isMark(runs: number[]): boolean {
  const unit = runs.reduce((sum, run) => sum + run, 0) / 7;
  return (
    runs.length === 5 &&
    runs.every((run, i) => Math.abs(run - (i === 2 ? 3 : 1) * unit) <= unit / 2)
  );
}

/** A code to scan, QR or bars: what reads it expects dark on light. */
function isCode({ data, width, height }: Bitmap): boolean {
  const step = Math.ceil(height / 256);
  let [rows, marked, equal] = [0, 0, 0];
  let before = '';
  for (let y = 0; y < height; y += step) {
    // how long each dark run and each gap is, from the first dark pixel to the last
    const runs: number[] = [];
    let wasInk = false;
    for (let i = y * width * 4, end = i + width * 4; i < end; i += 4) {
      const light = luminance(data[i]!, data[i + 1]!, data[i + 2]!);
      const isInk = data[i + 3]! >= SOLID && light < DARK;
      if (isInk !== wasInk) runs.push(0);
      if (runs.length) runs[runs.length - 1]!++;
      wasInk = isInk;
    }
    if (!wasInk) runs.pop();
    rows++;
    if (isMark(runs.slice(0, 5)) && isMark(runs.slice(-5))) marked++;
    const now = String(runs);
    if (runs.length > 40 && now === before) equal++;
    before = now;
  }
  return marked >= 3 || equal > rows / 2;
}

/** Lightness below which this share of the pixels lies. */
function percentile({ levels, ink }: Stats, share: number): number {
  let sum = 0;
  for (let i = 0; i < levels.length; i++) {
    sum += levels[i]!;
    if (sum >= share * ink) return (i + 0.5) / levels.length;
  }
  return 1;
}

export type Use = {
  /** The page calls it a logo, so a little noise in the file does not make it a photo. */
  isLogo?: boolean;
  /** It lies behind the content of an element. */
  isGround?: boolean;
};

export function lookAt(bitmap: Bitmap, { isLogo = false, isGround = false }: Use = {}): Look {
  // the letters of a logo can touch the border
  const rim = rimOf(bitmap, isLogo ? 0.35 : 0.5);
  const isLight = rim.plate !== null && Math.min(...rim.plate) >= 225;
  const s = statsOf(bitmap, isLight ? rim.plate : null);
  const pairs = s.flat + s.close + s.far || 1;
  const noise = s.close / pairs;
  const share = (count: number) => count / (s.ink || 1);
  const isClear = rim.clear >= 0.3 || s.clear >= 0.1 * s.all;
  // letters and thin lines on nothing, or one hue, where nothing could turn into its negative
  const isLetters = isClear && s.colors <= 12 && share(s.edges) >= 0.06;
  const isSimple = isLogo || isLetters || (share(s.vivid) >= 0.9 && s.colors <= 3);
  // a photo changes a little from pixel to pixel, a drawing not at all or a lot
  const isDrawing = isSimple
    ? noise <= (isLogo ? 0.6 : 0.5)
    : noise <= 0.25 && (s.close <= s.far || noise <= 0.12 || s.colors <= 12);
  // thin grey lines and letters on a clean plate: a chart, whatever is drawn in it
  const isChart =
    noise <= 0.55 &&
    ((s.exact >= 0.92 * s.plate && share(s.thin) >= 0.02) ||
      (s.exact >= 0.88 * s.plate && share(s.thin) >= 0.3));
  const solid = s.ink + s.plate;

  if (isLight && s.plate >= 0.3 * solid) {
    const isEmpty = s.ink < 0.002 * s.all;
    if (isGround && isEmpty && s.clear < 0.02 * s.all) return { kind: 'surface' };
    // only shades of white: a white thing, which would be gone without its shadows
    const isPale = share(s.light) >= 0.9;
    const isPlate = (isDrawing && s.colors <= (isLogo ? 110 : 70)) || (isChart && s.colors <= 200);
    if (isPlate && !isEmpty && !isPale) {
      if (share(s.dark) >= 0.8 && isCode(bitmap)) return { kind: 'picture' };
      return { kind: 'plate', plate: rim.plate! };
    }
  }
  if (isClear) {
    // the more colours it has, the more of it can be seen as it is
    const isDark =
      share(s.dark) >= (s.colors <= (isLogo ? 12 : 5) ? 0.15 : 0.5) &&
      s.colors <= (isLogo ? 24 : 12);
    if (!isDrawing || !isDark) return { kind: 'picture' };
    const flips = share(s.light) >= 0.1 && share(s.darkGrey) >= 0.1 && s.inside > 0.8 * s.outside;
    return { kind: 'ink', flips };
  }
  if (s.clear > 0.02 * s.all) return { kind: 'picture' };
  // from here on it covers what is behind it
  if (isLight) s.levels[31]! += s.plate;
  const whole = { ...s, ink: solid };
  const isPale = percentile(whole, 0.03) >= 0.85 && s.vivid === 0;
  if (isGround && isPale) return { kind: 'surface' };
  if (percentile(whole, 0.5) >= 0.72) return { kind: 'light', level: percentile(whole, 0.9) };
  return { kind: 'picture' };
}
