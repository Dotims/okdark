import { type CSSProperties, type KeyboardEvent, useRef } from 'react';

type Props = {
  label: string;
  value: number;
  min: number;
  max: number;
  /** How far an arrow key goes. A drag can stop at every step in between. */
  arrow: number;
  step: number;
  /** The value in words for a screen reader. */
  text: string;
  /** A value worth coming back to: a small line under the track, and a drag catches on it. */
  mark?: number;
  track?: string;
  onChange: (value: number) => void;
};

const ARROWS: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };

export function Slider(props: Props) {
  const { label, value, min, max, arrow, step, text, mark, track, onChange } = props;
  const dragging = useRef(false);
  const at = (x: number) => ({ '--at': (x - min) / (max - min) }) as CSSProperties;

  function onKeyDown(event: KeyboardEvent) {
    const by = ARROWS[event.key];
    if (!by) return;
    event.preventDefault();
    const next = Math.min(max, Math.max(min, value + by * arrow));
    if (next !== value) onChange(next);
  }

  function onInput(next: number) {
    const near = mark !== undefined && Math.abs(next - mark) <= (max - min) * 0.016;
    onChange(near && dragging.current ? mark : next);
  }

  return (
    <div className="slider">
      <div className="track" style={track ? { background: track } : undefined} />
      {mark !== undefined && <div className="mark" style={at(mark)} />}
      <div className="thumb" style={at(value)} />
      <input
        type="range"
        aria-label={label}
        aria-valuetext={text}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onInput(event.currentTarget.valueAsNumber)}
        onKeyDown={onKeyDown}
        onPointerDown={() => (dragging.current = true)}
        onPointerUp={() => (dragging.current = false)}
      />
    </div>
  );
}
