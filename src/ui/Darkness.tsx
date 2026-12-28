import { PRESETS } from '../core/color/roles.ts';
import { paramsFor } from '../core/settings/decide.ts';
import type { Settings } from '../core/settings/schema.ts';
import { DARKNESS_MAX, darknessOf, groundHex, groundOf, withParam } from './look.ts';
import { Slider } from './Slider.tsx';
import type { Store } from './store.ts';

/** The one slider of the popup. Its track is the range of grounds it can give. */
export function Darkness({ store, settings }: { store: Store; settings: Settings }) {
  const params = paramsFor(settings);
  const own = PRESETS[settings.preset].A;
  const hex = groundHex(params);
  return (
    <div className="dial" data-changed={params.A !== own || undefined}>
      <p>
        Background darkness <span className="value">{hex}</span>
      </p>
      <Slider
        label="Background darkness"
        value={darknessOf(params.A)}
        min={0}
        max={DARKNESS_MAX}
        step={1}
        arrow={5}
        text={hex}
        mark={darknessOf(own)}
        track="linear-gradient(to right in oklch, oklch(0.25 0 0), oklch(0 0 0))"
        onChange={(darkness) =>
          store.update((s) => withParam(s, 'A', groundOf(darkness)), 'param:A')
        }
      />
    </div>
  );
}
