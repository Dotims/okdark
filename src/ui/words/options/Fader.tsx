import { type CSSProperties, useId, useRef } from 'react';
import { PRESETS } from '../../../core/color/roles.ts';
import { paramsFor } from '../../../core/settings/decide.ts';
import { withParam } from '../../look.ts';
import type { Dial } from '../../look.ts';
import type { ViewProps } from './Options.tsx';

/** One number of the look. The mark on its line is where the preset has it. */
export function Fader({ dial, store, settings }: ViewProps & { dial: Dial }) {
  const { name, label, min, max, step } = dial;
  const id = useId();
  const line = useRef<HTMLInputElement>(null);
  const held = useRef(false);
  const own = PRESETS[settings.preset][name];
  const value = paramsFor(settings)[name];

  const put = (next: number) => store.update((s) => withParam(s, name, next), `param:${name}`);

  return (
    <div className="fader">
      <label htmlFor={id}>
        {label} <small>{name}</small>
      </label>
      <span className="line" style={{ '--own': (own - min) / (max - min) } as CSSProperties}>
        <input
          ref={line}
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
            line.current?.focus();
          }}
        >
          back
        </button>
      )}
    </div>
  );
}
