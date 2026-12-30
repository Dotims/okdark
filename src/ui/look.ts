import { DEFAULTS, PRESETS, literalOut } from '../core/color/roles.ts';
import type { Params, PresetName } from '../core/color/roles.ts';
import type { Settings } from '../core/settings/schema.ts';

export type ParamName = keyof Params;

/** From the lightest ground to the darkest. */
export const PRESET_ORDER: readonly { value: PresetName; label: string }[] = [
  { value: 'soft', label: 'soft' },
  { value: 'default', label: 'dark' },
  { value: 'contrast', label: 'contrast' },
  { value: 'oled', label: 'black' },
];

/** The lightest ground that can be set here. */
export const LIGHTEST = 0.25;

/** The parameters that make the presets differ. */
export const PRESET_PARAMS = (Object.keys(DEFAULTS) as ParamName[]).filter(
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
  params: without(settings.params, PRESET_PARAMS),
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
    title: 'backgrounds',
    dials: [
      { name: 'K', label: 'grey surfaces', min: 0, max: 1, step: 0.01 },
      { name: 'M', label: 'vivid surfaces', min: 0, max: 1, step: 0.01 },
      { name: 'BC', label: 'colour kept', min: 0, max: 1, step: 0.01 },
    ],
  },
  {
    title: 'text',
    dials: [
      { name: 'T', label: 'brightness', min: 0.75, max: 1, step: 0.005 },
      { name: 'S', label: 'grey text dimmer', min: 0, max: 0.5, step: 0.01 },
      { name: 'FC', label: 'colour limit', min: 0, max: 0.4, step: 0.005 },
      { name: 'FU', label: 'limit release', min: 0, max: 20, step: 0.5 },
    ],
  },
  {
    title: 'lines',
    dials: [
      { name: 'B0', label: 'dark lines', min: 0.4, max: 1, step: 0.01 },
      { name: 'B3', label: 'grey lines', min: 0.4, max: 1.5, step: 0.01 },
      { name: 'B2', label: 'white lines', min: 0, max: 0.4, step: 0.01 },
    ],
  },
];
