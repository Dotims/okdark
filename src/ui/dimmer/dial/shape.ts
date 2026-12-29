import { DEFAULTS } from '../../../core/color/roles.ts';
import type { PresetName } from '../../../core/color/roles.ts';
import { at } from '../draw.ts';
import { markOf } from '../scale.ts';

/** The dial in px and degrees. Its axis is at 0, and it needs 180 px above and 150 px below. */
export const DIAL = { r: 106, high: 8, inner: 116, outer: 138, step: 7.5 };

/** The default look stands at the top. */
export const HOME = markOf(DEFAULTS.A);
export const angleOf = (mark: number) => (mark - HOME) * DIAL.step;

/** Every name stands on a leader line, as in a technical drawing. How far it runs, to which side. */
export const LEADERS: Record<PresetName, number> = {
  soft: -36,
  default: -59,
  contrast: 68,
  oled: 48,
};
export const elbow = (mark: number) => at(DIAL.outer + 13, angleOf(mark));
