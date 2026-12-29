import { type PointerEvent, useId, useLayoutEffect, useRef } from 'react';
import type { Mode } from '../../../core/settings/schema.ts';
import { MODES } from '../../modes.ts';
import { Disc } from '../Disc.tsx';
import { box, cls } from '../draw.ts';
import { giveKeys, keepKeys } from '../hooks.ts';
import type { Machine } from '../machine.ts';
import { LEVER } from './layout.ts';

const { x, y, r } = LEVER;
/** Seen from the side it leans away from: round at the root, wider at the tip. */
const STEM = `M-6 0a6 6 0 0 1 12 0L${r - 2} ${LEVER.throw}H${2 - r}z`;

type DrawingProps = {
  machine: Machine;
  /** null: it cannot be used, so it lies back in the plate. */
  mode: Mode | null;
  over: string | null;
  flat: boolean;
};

export function LeverDrawing({ machine, mode, over, flat }: DrawingProps) {
  const tip = useRef<SVGGElement>(null);
  const up = useRef<SVGPathElement>(null);
  const down = useRef<SVGPathElement>(null);
  const tipShadow = useRef<SVGCircleElement>(null);
  const stemShadow = useRef<SVGPathElement>(null);

  useLayoutEffect(
    () =>
      machine.watch(() => {
        const lean = machine.lever.x - 1;
        const far = lean * LEVER.throw;
        const high = flat ? 0 : 13 - 2 * Math.abs(lean);
        tip.current!.style.transform = `translateY(${far}px)`;
        for (const stem of [up, down]) stem.current!.style.transform = `scaleY(${lean})`;
        up.current!.style.opacity = lean < 0 ? '1' : '0';
        down.current!.style.opacity = lean > 0 ? '1' : '0';
        tipShadow.current!.style.transform = `translate(${high}px, ${far + high}px)`;
        const skew = [1, 0, high / LEVER.throw, (far + high) / LEVER.throw, 0, 0];
        stemShadow.current!.style.transform = `matrix(${skew.join()})`;
      }),
    [machine, flat],
  );

  return (
    <>
      {MODES.map(({ value, label }, i) => (
        <text
          key={value}
          className={cls('word', value === mode && 'on', over === value && 'over')}
          x={LEVER.words}
          y={y + 5.5 + (i - 1) * LEVER.throw}
        >
          {label}
        </text>
      ))}
      <g className={cls('lever', mode === null && 'locked')} transform={`translate(${x} ${y})`}>
        <circle className="edge" cx="1.2" cy="1.2" r="22" />
        <circle className="shade" r="22" />
        <g className="shade shadow">
          <path ref={stemShadow} d={`M-6 0h12L${r - 1} ${LEVER.throw}H${1 - r}z`} />
          <circle ref={tipShadow} r={r} />
        </g>
        <circle className="hole" r="14" />
        <path ref={up} className="knob-low" d={STEM} />
        <path ref={down} className="knob-lit" d={STEM} />
        <g ref={tip}>
          <Disc r={r} rim={1.8} />
        </g>
      </g>
    </>
  );
}

type ControlProps = {
  machine: Machine;
  label: string;
  mode: Mode;
  onChange: (mode: Mode) => void;
};

/** Take the lever along, press above or below it, or press a word. */
export function LeverControl({ machine, label, mode, onChange }: ControlProps) {
  const name = useId();
  const words = useRef<HTMLDivElement>(null);
  const hand = useRef<{ id: number; from: number; far: number; base: number } | null>(null);
  const at = MODES.findIndex(({ value }) => value === mode);
  const giveKeysTo = (i: number) => giveKeys(words.current!.querySelectorAll('input')[i]!);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (hand.current || event.button) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    giveKeysTo(at);
    hand.current = { id: event.pointerId, from: event.clientY, far: 0, base: at };
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const held = hand.current;
    if (event.pointerId !== held?.id) return;
    held.far = event.clientY - held.from;
    machine.moveLever(held.base + held.far / LEVER.throw);
  }
  function onDrop(event: PointerEvent<HTMLDivElement>) {
    const held = hand.current;
    if (event.pointerId !== held?.id) return;
    hand.current = null;
    const top = event.currentTarget.getBoundingClientRect().top;
    const pressed = Math.floor((held.from - top) / LEVER.throw);
    const dragged = Math.round(held.base + held.far / LEVER.throw);
    const to = Math.abs(held.far) < 3 ? pressed : dragged;
    const next = Math.min(2, Math.max(0, to));
    machine.dropLever(next);
    giveKeysTo(next);
    if (next !== at) onChange(MODES[next]!.value);
  }

  return (
    <div ref={words} role="radiogroup" aria-label={label}>
      <div
        className="hit stick"
        style={box(x - 26, y - 1.5 * LEVER.throw, 56, 3 * LEVER.throw)}
        {...keepKeys}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onDrop}
        onPointerCancel={onDrop}
      />
      {MODES.map(({ value, label }, i) => (
        <span
          key={value}
          className="hit"
          style={box(LEVER.words - 6, y - 13 + (i - 1) * LEVER.throw, 58, 26)}
        >
          <input
            type="radio"
            name={name}
            aria-label={label}
            data-part={value}
            checked={value === mode}
            onChange={() => onChange(value)}
          />
        </span>
      ))}
    </div>
  );
}
