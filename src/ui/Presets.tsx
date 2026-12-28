import { type CSSProperties, useId } from 'react';
import { literalOut } from '../core/color/roles.ts';
import type { PresetName } from '../core/color/roles.ts';
import { paramsFor } from '../core/settings/decide.ts';
import type { Settings } from '../core/settings/schema.ts';
import { PRESET_ORDER, withPreset } from './look.ts';

type Props = { settings: Settings; onPick: (preset: PresetName) => void };

/** Every choice is drawn in the colours it gives to a white page with dark text. */
export function Presets({ settings, onPick }: Props) {
  const name = useId();
  const at = PRESET_ORDER.findIndex(({ value }) => value === settings.preset);
  return (
    <div
      className="presets"
      role="radiogroup"
      aria-label="Preset"
      style={{ '--n': PRESET_ORDER.length, '--at': at } as CSSProperties}
    >
      {PRESET_ORDER.map(({ value, label }) => {
        const params = paramsFor(withPreset(settings, value));
        return (
          <label
            key={value}
            style={{
              background: literalOut('#fff', 'bg', params)!,
              color: literalOut('#222', 'fg', params)!,
            }}
          >
            <input
              type="radio"
              name={name}
              checked={value === settings.preset}
              onChange={() => onPick(value)}
              // The current one again takes back what was changed by hand.
              onClick={() => value === settings.preset && onPick(value)}
            />
            {label}
          </label>
        );
      })}
      <span className="ring" aria-hidden="true" />
    </div>
  );
}
