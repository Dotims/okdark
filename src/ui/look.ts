import { DEFAULTS, PRESETS, literalOut } from '../core/color/roles.ts';
import type { Params, PresetName } from '../core/color/roles.ts';
import type { Settings } from '../core/settings/schema.ts';

export type ParamName = keyof Params;

/** From the lightest ground to the darkest, the same way the darkness slider runs. */
export const PRESET_ORDER: readonly { value: PresetName; label: string }[] = [
  { value: 'soft', label: 'Soft' },
  { value: 'default', label: 'Default' },
  { value: 'contrast', label: 'Contrast' },
  { value: 'oled', label: 'OLED' },
];

/** The slider counts darkness in thousandths: 0 is a ground of 0.25, 250 is black. */
export const DARKNESS_MAX = 250;
export const darknessOf = (A: number) => DARKNESS_MAX - Math.round(A * 1000);
export const groundOf = (darkness: number) => (DARKNESS_MAX - darkness) / 1000;

/** The parameters that make the presets differ. */
const OWN = (Object.keys(DEFAULTS) as ParamName[]).filter(
  (name) => new Set(Object.values(PRESETS).map((preset) => preset[name])).size > 1,
);

const without = (params: Partial<Params>, names: readonly ParamName[]) =>
  Object.fromEntries(
    Object.entries(params).filter(([name]) => !names.includes(name as ParamName)),
  ) as Partial<Params>;

/** A preset takes back the parameters it stands for. Other overrides stay. */
export const withPreset = (settings: Settings, preset: PresetName): Settings => ({
  ...settings,
  preset,
  params: without(settings.params, OWN),
});

/** One parameter set by hand. The preset's own value is no override. */
export function withParam(settings: Settings, name: ParamName, value: number): Settings {
  const params = without(settings.params, [name]);
  if (value !== PRESETS[settings.preset][name]) params[name] = value;
  return { ...settings, params };
}

/** The background a white page gets, as #rrggbb. */
export function groundHex(params: Params): string {
  const bytes = literalOut('#fff', 'bg', params)!.match(/\d+/g)!;
  return `#${bytes.map((byte) => Number(byte).toString(16).padStart(2, '0')).join('')}`;
}

export type Dial = { name: ParamName; label: string; min: number; max: number; step: number };

/** Every parameter of docs/COLOR.md section 3 but A, by the role it belongs to. */
export const DIALS: readonly { title: string; dials: readonly Dial[] }[] = [
  {
    title: 'Backgrounds',
    dials: [
      { name: 'K', label: 'Grey surfaces', min: 0, max: 1, step: 0.01 },
      { name: 'M', label: 'Vivid surfaces', min: 0, max: 1, step: 0.01 },
      { name: 'BC', label: 'Colour kept', min: 0, max: 1, step: 0.01 },
    ],
  },
  {
    title: 'Text',
    dials: [
      { name: 'T', label: 'Brightness', min: 0.7, max: 1, step: 0.005 },
      { name: 'S', label: 'Grey text dimmer', min: 0, max: 0.6, step: 0.01 },
      { name: 'FC', label: 'Colour limit', min: 0, max: 0.4, step: 0.005 },
      { name: 'FU', label: 'Limit release', min: 0, max: 20, step: 0.5 },
    ],
  },
  {
    title: 'Borders',
    dials: [
      { name: 'B0', label: 'Dark lines', min: 0.3, max: 0.9, step: 0.01 },
      { name: 'B1', label: 'Light lines dimmer', min: 0, max: 0.6, step: 0.01 },
      { name: 'DC', label: 'Colour kept', min: 0, max: 1, step: 0.01 },
      { name: 'BW', label: 'Vivid lines', min: 0, max: 20, step: 0.5 },
    ],
  },
];

/** What a parameter can be set to by hand. */
export const RANGES = Object.fromEntries([
  ['A', { min: 0, max: DARKNESS_MAX / 1000 }],
  ...DIALS.flatMap(({ dials }) => dials.map((dial) => [dial.name, dial])),
]) as Record<ParamName, { min: number; max: number }>;
