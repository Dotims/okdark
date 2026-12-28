/** Colour parameters, docs/COLOR.md section 3. */
export type Params = {
  A: number;
  K: number;
  M: number;
  BC: number;
  T: number;
  S: number;
  FC: number;
  FU: number;
  B0: number;
  B1: number;
  DC: number;
  BW: number;
};

export const DEFAULTS: Params = {
  A: 0.182,
  K: 0.6,
  M: 0.5,
  BC: 0.8,
  T: 0.93,
  S: 0.3,
  FC: 0.17,
  FU: 10,
  B0: 0.62,
  B1: 0.34,
  DC: 0.8,
  BW: 10,
};

export const PRESETS = {
  default: DEFAULTS,
  oled: { ...DEFAULTS, A: 0 },
  soft: { ...DEFAULTS, A: 0.22 },
  contrast: { ...DEFAULTS, M: 0.3 },
} as const satisfies Record<string, Params>;

export type PresetName = keyof typeof PRESETS;
