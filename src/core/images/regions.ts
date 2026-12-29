import {
  type Bitmap,
  CLEAR,
  DARK,
  LIGHT,
  luminance,
  NEAR,
  type Rgb,
  SOLID,
  VIVID_SPREAD,
} from './look.ts';

// Which parts of a drawing keep their colours: what lies on a coloured area of the drawing was
// chosen for that colour, not for the page (docs/REWRITE-RULES.md section 18).

/** What to do with a pixel: change it, leave it, or only take the plate out of it. */
export const ADAPT = 0;
export const KEEP = 1;
export const LIFT = 2;

/** Kinds of pixels. The first one is what lies between two others: the soft edge of a shape. */
const [EDGE, GROUND, INK, COLOR, PALE] = [0, 1, 2, 3, 4];
/** An edge is no wider than this. */
const SOFT = 2;

/** Can this be a pixel of the plate? */
export const isPlate = (plate: Rgb | null, r: number, g: number, b: number) =>
  plate !== null &&
  Math.max(Math.abs(r - plate[0]), Math.abs(g - plate[1]), Math.abs(b - plate[2])) < NEAR;

function kindsOf({ data, width, height }: Bitmap, plate: Rgb | null): Uint8Array {
  const kinds = new Uint8Array(width * height);
  for (let p = 0, i = 0; p < kinds.length; p++, i += 4) {
    const [r, g, b, a] = [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!];
    if (a < CLEAR || (a >= SOLID && isPlate(plate, r, g, b))) kinds[p] = GROUND;
    else if (a < SOLID) kinds[p] = EDGE;
    else if (Math.max(r, g, b) - Math.min(r, g, b) >= VIVID_SPREAD) kinds[p] = COLOR;
    else {
      const light = luminance(r, g, b);
      if (light < DARK) kinds[p] = INK;
      else if (light > LIGHT) kinds[p] = PALE;
    }
  }
  return kinds;
}

/** Pixels in a row of one kind. `next`: where they belong to, themselves for the first of a region. */
type Run = { from: number; to: number; row: number; kind: number; next: number };

function regionsOf(kinds: Uint8Array, width: number, height: number) {
  const runs: Run[] = [];
  const labels = new Int32Array(kinds.length);
  const root = (i: number): number => {
    let at = i;
    while (runs[at]!.next !== at) at = runs[at]!.next = runs[runs[at]!.next]!.next;
    return at;
  };
  let above = 0;
  for (let row = 0; row < height; row++) {
    const first = runs.length;
    for (let x = 0; x < width;) {
      const from = x;
      const kind = kinds[row * width + x]!;
      while (x < width && kinds[row * width + x] === kind) x++;
      const own = runs.length;
      runs.push({ from, to: x, row, kind, next: own });
      labels.fill(own, row * width + from, row * width + x);
      for (; above < first && runs[above]!.to <= from; above++);
      for (let i = above; i < first && runs[i]!.from < x; i++) {
        if (runs[i]!.kind === kind) runs[root(i)]!.next = root(own);
      }
    }
    above = first;
  }
  return { runs, labels, root };
}

type Region = {
  kind: number;
  /** Pixels in it, and the box around it. */
  area: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** How long its outline is, and which part of it other regions share with it. */
  outline: number;
  beside: Map<Region, number>;
  /** It reaches the border of the image. */
  isOpen: boolean;
  /** The part of its outline where it is hard to tell from its neighbour. */
  vague: number;
};

/** A coloured line is thinner than this, a coloured area is not. */
const thickness = (width: number, height: number) => Math.max(3.2, 0.008 * Math.min(width, height));
/** A letter or a sign is no larger than this part of the image, and of the area it lies on. */
const MAX_SIGN = 0.15;
const MAX_ON_AREA = 0.4;
/** Two parts of a drawing can be told apart from this contrast on. */
const TOLD_APART = 1.8;
/** The square of its outline in relation to its area: a disc has 20, a letter has more. */
const ROUND = 26;

function measure({ data, width, height }: Bitmap, kinds: Uint8Array) {
  const { runs, labels, root } = regionsOf(kinds, width, height);
  const regions = new Map<number, Region>();
  const regionAt = (i: number) => regions.get(root(i))!;
  runs.forEach(({ from, to, row, kind }, i) => {
    const at = root(i);
    const known = regions.get(at);
    if (known) {
      known.area += to - from;
      known.left = Math.min(known.left, from);
      known.right = Math.max(known.right, to);
      known.bottom = row + 1;
      return;
    }
    const box = { left: from, right: to, top: row, bottom: row + 1 };
    const rest = { outline: 0, beside: new Map(), isOpen: false, vague: 0 };
    regions.set(at, { kind, area: to - from, ...box, ...rest });
  });
  const lightAt = (p: number) => 0.05 + luminance(data[p * 4]!, data[p * 4 + 1]!, data[p * 4 + 2]!);
  /** Goes along a row or a column, and notes what meets what. */
  const follow = (start: number, step: number, length: number) => {
    let before: Region | null = null;
    let light = 0;
    for (let n = 0; n < length;) {
      const kind = kinds[start + n * step]!;
      const from = n;
      while (n < length && kinds[start + n * step] === kind) n++;
      // a soft edge, or a line that is no wider than one
      if ((kind === EDGE || kind === PALE) && n - from <= SOFT) continue;
      const now = regionAt(labels[start + from * step]!);
      const nowLight = lightAt(start + ((from + n) >> 1) * step);
      if (from === 0 || n === length) {
        now.isOpen = true;
        now.outline++;
      }
      if (before && before !== now) {
        for (const [a, b] of [
          [before, now],
          [now, before],
        ] as const) {
          a.outline++;
          a.beside.set(b, (a.beside.get(b) ?? 0) + 1);
        }
        const isGround = kind === GROUND || before.kind === GROUND;
        if (!isGround && Math.max(light, nowLight) < TOLD_APART * Math.min(light, nowLight)) {
          before.vague++;
          now.vague++;
        }
      }
      [before, light] = [now, nowLight];
    }
  };
  for (let y = 0; y < height; y++) follow(y * width, 1, width);
  for (let x = 0; x < width; x++) follow(x, width, height);
  return { runs, regions: [...regions.values()], regionAt };
}

type Found = ReturnType<typeof measure>;

/** Which regions keep their colours. */
function choose(regions: Region[], { width, height }: Bitmap, plate: Rgb | null): Set<Region> {
  const thick = thickness(width, height);
  const isSoft = (r: Region) => (r.kind === EDGE || r.kind === PALE) && r.area <= r.outline;
  /** Which part of the outline lies at regions like that. Soft edges are looked through. */
  const share = (region: Region, test: (other: Region) => boolean) => {
    let sum = 0;
    for (const [other, length] of region.beside) {
      if (test(other)) sum += length;
      else if (isSoft(other)) {
        let [hits, all] = [0, 0];
        for (const [next, part] of other.beside) {
          if (next === region) continue;
          all += part;
          if (test(next)) hits += part;
        }
        if (all) sum += (length * hits) / all;
      }
    }
    return sum / (region.outline || 1);
  };
  /** A band, a badge: no line, and no letter. */
  const isArea = (r: Region) =>
    r.kind === COLOR &&
    2 * r.area >= thick * r.outline &&
    r.area >= 0.5 * (r.right - r.left) * (r.bottom - r.top);
  /** In the colour of the plate, but it can be a sign on a coloured area. */
  const isSign = (r: Region) =>
    r.kind === GROUND &&
    plate !== null &&
    !r.isOpen &&
    r.area <= MAX_SIGN * width * height &&
    // a field of a chart reaches its frame
    share(r, ({ kind, isOpen }) => kind === INK || (kind === GROUND && isOpen)) < 0.005;
  const isLetter = (r: Region) =>
    r.kind === GROUND
      ? // or the next field, behind a thin line
        r.outline ** 2 > ROUND * r.area && share(r, ({ kind }) => kind === GROUND) < 0.05
      : r.vague < 0.5 * r.outline;
  // holes in letters are round, and fields between bars are rectangles
  const isFar = (r: Region) =>
    r.outline ** 2 > 1.7 * ROUND * r.area &&
    r.area < 0.85 * (r.right - r.left) * (r.bottom - r.top);
  const areaOf = (list: Region[]) => list.reduce((sum, r) => sum + r.area, 0);

  /** What lies on a coloured area. */
  const uppers = regions.filter(
    (r) =>
      (r.kind === INK || r.kind === PALE || isSign(r)) &&
      share(r, isArea) >= (r.kind === INK ? 0.6 : 0.5),
  );
  const kept = new Set<Region>();
  for (const band of regions.filter(isArea)) {
    const all = uppers.filter((r) => band.beside.has(r) && r.area <= MAX_ON_AREA * band.area);
    for (const kind of [GROUND, INK, PALE]) {
      // what is alike on one area is treated alike: most of it decides
      const same = all.filter((r) => r.kind === kind);
      const letters = same.filter(isLetter);
      if (!letters.length || areaOf(letters) < 0.5 * areaOf(same)) continue;
      if (kind === GROUND && !letters.some(isFar)) continue;
      for (const region of same) kept.add(region);
    }
  }
  // and the area itself
  for (const region of regions) {
    const isBearing = region.kind === COLOR && region.outline >= 6;
    if (isBearing && share(region, (r) => kept.has(r) && r.kind !== COLOR) >= 0.05) {
      kept.add(region);
    }
  }
  return kept;
}

/** A flat colour has one lightness from end to end. */
const FLAT = 1.15;
/** So much of a tile has marks on it: more than dirt, and less than what it could be a frame of. */
const [MIN_MARKED, MAX_MARKED] = [0.01, 0.5];
/** A tile fills its box, at least as a disc does, and it is no letter and no dot. */
const FILLED = 0.74;
const MIN_TILE = 16;

/**
 * Tiles: one flat dark colour with lighter marks on it, as a flag or the sign of an app has. The
 * runs of a region that is one are given, each from its first pixel in a row to its last.
 */
function tilesOf({ runs, regionAt }: Found, { data, width }: Bitmap, kinds: Uint8Array) {
  const lightAt = (p: number) => 0.05 + luminance(data[p * 4]!, data[p * 4 + 1]!, data[p * 4 + 2]!);
  const spans = new Map<Region, Run[]>();
  runs.forEach((run, i) => {
    const region = regionAt(i);
    const { kind, area, left, right, top, bottom } = region;
    const [wide, high] = [right - left, bottom - top];
    if (kind !== COLOR || Math.min(wide, high) < MIN_TILE || area < 0.5 * wide * high) return;
    const own = spans.get(region) ?? [];
    const last = own.at(-1);
    if (last?.row === run.row) last.to = run.to;
    else own.push({ ...run });
    spans.set(region, own);
  });
  return [...spans].flatMap(([{ left, right, top, bottom }, own]) => {
    const box = (right - left) * (bottom - top);
    let [flat, marked] = [0, 0];
    const lights = own.map(({ from, to, row }) => {
      const at = row * width;
      const inset = Math.min(SOFT, (to - from - 1) >> 1);
      return [lightAt(at + from + inset), lightAt(at + to - 1 - inset)] as const;
    });
    const ground = lights.map(([left]) => left).sort((a, b) => a - b)[lights.length >> 1]!;
    if (ground >= 0.05 + DARK) return [];
    const isGround = (light: number) => light < FLAT * ground && ground < FLAT * light;
    own.forEach(({ from, to, row }, i) => {
      if (!lights[i]!.every(isGround)) return;
      for (let p = row * width + from; p < row * width + to; p++) {
        if (kinds[p] === GROUND) return;
        const light = lightAt(p);
        if (isGround(light)) flat++;
        else if (light >= TOLD_APART * ground) marked++;
      }
    });
    const isMarked = marked >= MIN_MARKED * flat && marked < MAX_MARKED * box;
    return isMarked && flat + marked >= FILLED * box ? own : [];
  });
}

/**
 * The parts that keep their colours, as KEEP and LIFT for each pixel. Null when there are none.
 * `plate`: the colour of the plate that the drawing lies on, if it has one.
 */
export function keptIn(bitmap: Bitmap, plate: Rgb | null): Uint8Array | null {
  const { width, height } = bitmap;
  const kinds = kindsOf(bitmap, plate);
  const found = measure(bitmap, kinds);
  const { runs, regions, regionAt } = found;
  const kept = choose(regions, bitmap, plate);
  const tiles = tilesOf(found, bitmap, kinds);
  if (!kept.size && !tiles.length) return null;

  const mask = new Uint8Array(kinds.length);
  /** Gives the pixels around a run a mark, where `test` says so. */
  const around = ({ from, to, row }: Run, mark: number, test: (p: number) => boolean) => {
    for (let y = Math.max(0, row - SOFT); y <= Math.min(height - 1, row + SOFT); y++) {
      const [first, last] = [Math.max(0, from - SOFT), Math.min(width, to + SOFT)];
      for (let p = y * width + first; p < y * width + last; p++) if (test(p)) mask[p] = mark;
    }
  };
  runs.forEach((run, i) => {
    if (!kept.has(regionAt(i))) return;
    const first = run.row * width;
    mask.fill(KEEP, first + run.from, first + run.to);
    if (run.kind !== COLOR) around(run, KEEP, (p) => kinds[p] === EDGE || kinds[p] === COLOR);
  });
  for (const run of tiles) {
    mask.fill(KEEP, run.row * width + run.from, run.row * width + run.to);
    around(run, KEEP, (p) => kinds[p] === EDGE);
  }
  runs.forEach((run, i) => {
    if (run.kind === GROUND && !kept.has(regionAt(i))) around(run, LIFT, (p) => mask[p] === KEEP);
  });
  return mask;
}

const keyOf = (r: number, g: number, b: number) => (r << 16) | (g << 8) | b;

/**
 * The same as an answer for a colour, for a drawing whose shapes have one colour each. The plate
 * itself does not count.
 */
export function keptColors(
  bitmap: Bitmap,
  plate: Rgb | null,
): (r: number, g: number, b: number) => boolean {
  const mask = keptIn(bitmap, plate);
  /** More pixels that keep the colour than pixels that do not: above 0. */
  const votes = new Map<number, number>();
  const { data } = bitmap;
  for (let p = 0, i = 0; mask && p < mask.length; p++, i += 4) {
    const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
    const isKept = mask[p] !== ADAPT;
    if (data[i + 3] !== 255 || (!isKept && isPlate(plate, r, g, b))) continue;
    const key = keyOf(r, g, b);
    votes.set(key, (votes.get(key) ?? 0) + (isKept ? 1 : -1));
  }
  return (r, g, b) => (votes.get(keyOf(r, g, b)) ?? 0) > 0;
}
