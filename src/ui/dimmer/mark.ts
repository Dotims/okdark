// The mark: a dial and 3 marks of its scale, together also a d. Without power 2 of them lie on the floor.

const circle = (x: number, y: number, r: number, sweep: 0 | 1) =>
  `M${x - r} ${y}a${r} ${r} 0 1 ${sweep} ${2 * r} 0a${r} ${r} 0 1 ${sweep} ${-2 * r} 0z`;
const ring = (x: number, y: number, r: number, hole: number) =>
  circle(x, y, r, 1) + circle(x, y, hole, 0);

/** On a grid of 64, where upright edges meet the pixels of 16, 32, 48 and 128. */
export const dial = (hole = 9) => ring(20, 44, 20, hole);
/** Their tops lie on a circle around the dial. */
export const BARS = [
  'M32 44V1.668A44 44 0 0 1 40 4.808V44z',
  'M44 44V7.122A44 44 0 0 1 52 13.801V44z',
  'M56 44V18.702A44 44 0 0 1 64 44z',
] as const;
const FLOOR = 'M44 56h8v8h-8zM56 56h8v8h-8z';

export const MARK_RED = '#ec3f34';
export const MARK_GREY = '#887f78';

/** A drawing on a square grid, and the empty pixels around it. */
type Drawing = { grid: number; margin: number; on: string; off: string };
const drawn = (hole: number, margin = 0): Drawing => ({
  grid: 64,
  margin,
  on: dial(hole) + BARS.join(''),
  off: dial(hole) + FLOOR,
});

/**
 * The icons by size: the hole of the dial meets the pixels too, and 16 is drawn by hand. The Chrome
 * Web Store asks for a drawing of 96 px in the middle of the large one.
 */
export const ICONS: Record<16 | 32 | 48 | 128, Drawing> = {
  16: {
    grid: 16,
    margin: 0,
    on: `${ring(5, 11, 5, 2)}M8 11V0h1v1h1v10zM11 11V2h1v1h1v8zM14 11V5h1v2h1v4z`,
    off: `${ring(5, 11, 5, 2)}M11 14h2v2h-2zM14 14h2v2h-2z`,
  },
  32: drawn(10),
  48: drawn(28 / 3),
  128: drawn(28 / 3, 16),
};
