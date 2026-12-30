import { type CSSProperties, type PointerEvent, useRef, useState } from 'react';
import type { PresetName } from '../../core/color/roles.ts';
import { paramsFor } from '../../core/settings/decide.ts';
import type { Settings } from '../../core/settings/schema.ts';
import { PRESET_ORDER, groundHex } from '../look.ts';
import { LAST, MARKS, markOf, nameOf, nextName } from '../scale.ts';
import { BAND_NAMES, caught, markAt, nameAt, placeOf } from './band.ts';
import type { BandName } from './band.ts';
import './band.css';

type Props = {
  settings: Settings;
  onMark: (mark: number) => void;
  /** Without it there are no names: a press takes the dark that it meets. */
  onPreset?: (name: PresetName) => void;
};

const RAMP = `linear-gradient(90deg, ${[0, ...BAND_NAMES.map(({ mark }) => mark)]
  .map((mark) => `${MARKS[mark]!.hex} ${placeOf(mark) * 100}%`)
  .join(', ')})`;

const labelOf = (name: PresetName) => PRESET_ORDER.find(({ value }) => value === name)!.label;

/** A press gives the keys to the input. Its ring comes with the first key, as on a native control. */
function giveKeys(input: HTMLInputElement) {
  input.focus({ preventScroll: true, focusVisible: false });
  input.addEventListener('keydown', showRing, { once: true });
}

function showRing(this: HTMLInputElement) {
  this.blur();
  this.focus({ preventScroll: true, focusVisible: true });
}

/** Pixels that a hand may tremble while it presses. */
const STILL = 3;

/** Every dark there is, side by side. A press takes a name, a pull takes any dark between them. */
export function Band({ settings, onMark, onPreset }: Props) {
  const params = paramsFor(settings);
  const [mark, ground, preset] = [markOf(params.A), groundHex(params), nameOf(params)];
  const input = useRef<HTMLInputElement>(null);
  const press = useRef<number | null>(null);
  const [pulled, setPulled] = useState(false);

  // contrast has the ground of dark, so only one of them can stand in the middle
  const shown = (name: BandName) =>
    name === 'default' && settings.preset === 'contrast' ? 'contrast' : name;

  const placeAt = ({ currentTarget, clientX }: PointerEvent) => {
    const { left, width } = currentTarget.getBoundingClientRect();
    return (clientX - left) / width;
  };

  function onPointerMove(event: PointerEvent) {
    if (press.current === null) return;
    if (!pulled && Math.abs(event.clientX - press.current) <= STILL) return;
    setPulled(true);
    onMark(caught(markAt(placeAt(event))));
  }

  function letGo() {
    press.current = null;
    setPulled(false);
  }

  return (
    <div
      className="band"
      data-pulled={pulled || undefined}
      style={{ '--at': placeOf(mark), background: RAMP } as CSSProperties}
      // or else the browser takes the keys away again: the band itself cannot have them
      onMouseDown={(event) => event.preventDefault()}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        press.current = event.clientX;
        giveKeys(input.current!);
      }}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => {
        if (press.current !== null && !pulled) {
          if (onPreset) onPreset(shown(nameAt(placeAt(event))));
          else onMark(caught(markAt(placeAt(event))));
        }
        letGo();
      }}
      onPointerCancel={letGo}
    >
      <input
        ref={input}
        type="range"
        aria-label="Background darkness"
        aria-valuetext={preset ? `${ground}, ${labelOf(preset)}` : ground}
        min={0}
        max={LAST}
        value={mark}
        onChange={(event) => onMark(event.currentTarget.valueAsNumber)}
        onKeyDown={(event) => {
          const way = event.key === 'PageUp' ? 1 : event.key === 'PageDown' ? -1 : 0;
          if (!way) return;
          event.preventDefault();
          onMark(nextName(mark, way));
        }}
      />
      {onPreset ? (
        BAND_NAMES.map(({ value, place }) => (
          <span
            key={value}
            data-on={shown(value) === preset || undefined}
            style={{ left: `${place * 100}%` }}
          >
            {labelOf(shown(value))}
          </span>
        ))
      ) : (
        <span className="value">{ground}</span>
      )}
      <i />
    </div>
  );
}
