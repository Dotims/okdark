import { DEFAULTS, PRESETS } from '../../core/color/roles.ts';
import type { Params, PresetName } from '../../core/color/roles.ts';
import { DARKNESS_MAX, PRESET_ORDER, PRESET_PARAMS, groundHex } from '../look.ts';

/** One mark of the scale: a grey that pages can have, and the parameter A that gives it. */
export type ScaleMark = { hex: string; A: number };

const hexOf = (A: number) => groundHex({ ...DEFAULTS, A });

/** Of all A that give one grey: the one of a preset, or else the middle, seen from the default. */
function pick(thousandths: number[]): number {
  const preset = Object.values(PRESETS).find(({ A }) => thousandths.includes(Math.round(A * 1000)));
  if (preset) return preset.A;
  const home = DEFAULTS.A * 1000;
  const way = (thousandths[0]! + thousandths.at(-1)!) / 2 - home;
  return (home + Math.sign(way) * Math.round(Math.abs(way))) / 1000;
}

/** Every grey that can be told from the next one, from the lightest ground to black. */
export const MARKS: readonly ScaleMark[] = [
  ...Map.groupBy(
    Array.from({ length: DARKNESS_MAX + 1 }, (_, i) => DARKNESS_MAX - i),
    (thousandths) => hexOf(thousandths / 1000),
  ),
].map(([hex, all]) => ({ hex, A: pick(all) }));

export const LAST = MARKS.length - 1;

/** The mark nearest to a ground. A file can bring one that is lighter than the scale. */
export const markOf = (A: number) =>
  Math.max(
    0,
    MARKS.findIndex(({ hex }) => hex === hexOf(A)),
  );

/** The names on the scale. Contrast has the ground of Default, so both stand at one mark. */
export const NAMES = PRESET_ORDER.map((name) => ({ ...name, mark: markOf(PRESETS[name.value].A) }));
export type ScaleName = (typeof NAMES)[number];

/** The preset that the look is now, whatever it was made from. */
export const nameOf = (params: Params): PresetName | null =>
  NAMES.find(({ value, mark }) =>
    PRESET_PARAMS.every((name) =>
      name === 'A' ? mark === markOf(params.A) : PRESETS[value][name] === params[name],
    ),
  )?.value ?? null;

/** The next named mark on a way, for the keys that take a big step. */
export function nextName(mark: number, way: 1 | -1): number {
  const ahead = NAMES.map((name) => name.mark).filter((other) => (other - mark) * way > 0);
  return ahead.length === 0 ? mark : way > 0 ? Math.min(...ahead) : Math.max(...ahead);
}
