// What the pen writes: one path for each stroke, in the order a hand makes them, in a box of 92 by 72.

export const PEN_BOX = { w: 92, h: 72 } as const;

export const SIGNS = {
  ok: [
    'M35 33C24 25 7 34 7 50C7 63 19 69 28 63C39 56 41 40 33 32',
    'M61 6C58 24 54 46 53 66',
    'M80 32C74 41 65 48 55 50C64 51 70 59 84 64',
  ],
  /** Not as it was asked for. */
  doubt: ['M44 23C45 8 59 3 70 7C85 12 83 28 71 35C62 40 59 43 59 50', 'M57.5 65.5l.6 -.2'],
} as const;

export type Sign = keyof typeof SIGNS;

/** The toolbar icon: the sign alone, taller than elsewhere, on a grid of 64. */
export const ICON = [
  'M22.5 28C15 22.5 4 29 4 42.5C4 53.5 13 58.5 20 54C28 48.5 29.5 35 22 27.5',
  'M41.5 4.5C40 20 37.5 40 36.5 58.5',
  'M58.5 25.5C53 34 46.5 40.5 38.5 43C47 44 51 53 60 58',
] as const;

/** Heavy where okdark is at work, thin and grey where it is not. */
export const ICON_STROKES = { on: 8, off: 5 } as const;
export const ICON_GREY = '#909090';
