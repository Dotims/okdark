import { type CSSProperties, useId, useRef } from 'react';
import { PRESETS } from '../../../core/color/roles.ts';
import { paramsFor } from '../../../core/settings/decide.ts';
import { withParam } from '../../look.ts';
import type { Dial } from '../../look.ts';
import type { ViewProps } from './Options.tsx';

/** One number of the look. The line across its slot is where the preset has it. */
export function Fader({ dial, store, settings }: ViewProps & { dial: Dial }) {
  const { name, label, min, max, step } = dial;
  const id = useId();
  const slot = useRef<HTMLInputElement>(null);
  const held = useRef(false);
  const own = PRESETS[settings.preset][name];
  const value = paramsFor(settings)[name];

  const put = (next: number) => store.update((s) => withParam(s, name, next), `param:${name}`);

  return (
    <div className="fader">
      <label htmlFor={id}>
        {label} <small>{name}</small>
      </label>
      <span className="slot" style={{ '--own': (own - min) / (max - min) } as CSSProperties}>
        <input
          ref={slot}
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onPointerDown={() => (held.current = true)}
          onPointerUp={() => (held.current = false)}
          onPointerCancel={() => (held.current = false)}
          onChange={(event) => {
            const next = event.currentTarget.valueAsNumber;
            // in the hand it catches on the line, and that is wider than any step
            const near = held.current && Math.abs(next - own) <= (max - min) * 0.03;
            put(near ? own : next);
          }}
        />
      </span>
      <span className="value">{value}</span>
      {value !== own && (
        <button
          type="button"
          className="back"
          aria-label={`${label}: back to ${own}`}
          onClick={() => {
            put(own);
            // This button is gone now, the focus must not be.
            slot.current?.focus();
          }}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 6h6.5a3.5 3.5 0 0 1 0 7H6M3 6l3-3M3 6l3 3" />
          </svg>
        </button>
      )}
    </div>
  );
}
