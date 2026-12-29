import { type PointerEvent, useEffect, useEffectEvent, useId, useRef } from 'react';
import type { PresetName } from '../../../core/color/roles.ts';
import { box } from '../draw.ts';
import { giveKeys, keepKeys } from '../hooks.ts';
import type { Machine } from '../machine.ts';
import { LAST, NAMES, nextName } from '../scale.ts';
import { DIAL, HOME, LEADERS, elbow } from './shape.ts';

/** One click of a mouse wheel is one mark, two fingers on a touchpad pass one every 32 px. */
const CLICK = 80;
const SWIPE = 32;
/** Closer to the axis the angle of the hand means nothing. */
const AXIS = 14;

type Trail = { time: number; x: number }[];
type Hand = { id: number; angle: number; turned: number; base: number; trail: Trail };

type Props = {
  machine: Machine;
  /** The mark that is set. */
  mark: number;
  value: string;
  preset: PresetName | null;
  onMark: (mark: number) => void;
  onPreset: (preset: PresetName) => void;
  onOver: (part: string | null) => void;
};

/** Hold the dial anywhere and turn it, press a mark or a name, or use the wheel or the keys. */
export function DialControl({ machine, mark, value, preset, onMark, onPreset, onOver }: Props) {
  const grip = useRef<HTMLDivElement>(null);
  const range = useRef<HTMLInputElement>(null);
  const hand = useRef<Hand | null>(null);
  const rolled = useRef(0);
  const group = useId();
  const reach = DIAL.outer + 9;
  const name = NAMES.find((name) => name.value === preset)?.label;

  /** The hand as seen from the axis, and the mark that is under it. */
  function look(event: PointerEvent) {
    const { left, top } = grip.current!.getBoundingClientRect();
    const [x, y] = [event.clientX - left - reach, event.clientY - top - reach];
    const angle = (Math.atan2(x, -y) * 180) / Math.PI;
    const far = Math.hypot(x, y);
    const at = Math.round(angle / DIAL.step) + HOME;
    const onScale = far > DIAL.r + 3 && far < reach && at >= 0 && at <= LAST;
    return { angle, far, at: onScale ? at : null };
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (hand.current || event.button) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    giveKeys(range.current!);
    onOver(null);
    const x = machine.holdDial(onMark);
    const trail = [{ time: event.timeStamp, x }];
    hand.current = { id: event.pointerId, angle: look(event).angle, turned: 0, base: x, trail };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const { angle, far, at } = look(event);
    const held = hand.current;
    if (!held) return onOver(at === null || event.pointerType !== 'mouse' ? null : `mark${at}`);
    if (event.pointerId !== held.id) return;
    const by = angle - held.angle;
    held.angle = angle;
    if (far < AXIS) return;
    // past an end it gives a little, and on the way back it comes along at once
    const turned = held.turned + (by - 360 * Math.round(by / 360)) / DIAL.step;
    held.turned = Math.min(LAST + 3 - held.base, Math.max(-3 - held.base, turned));
    const x = held.base + held.turned;
    held.trail.push({ time: event.timeStamp, x });
    while (held.trail.length > 2 && event.timeStamp - held.trail[0]!.time > 90) held.trail.shift();
    machine.turnDial(x);
  }

  function onDrop(event: PointerEvent<HTMLDivElement>) {
    const held = hand.current;
    if (event.pointerId !== held?.id) return;
    hand.current = null;
    const { at } = look(event);
    const pressed = Math.abs(held.turned) < 0.25 && event.type === 'pointerup' ? at : null;
    const [first] = held.trail;
    const passed = held.base + held.turned - first!.x;
    const time = Math.max(16, event.timeStamp - first!.time) / 1000;
    machine.dropDial(pressed === null ? passed / time : 0);
    if (pressed !== null) onMark(pressed);
  }

  const onWheel = useEffectEvent((event: WheelEvent) => {
    // a page that scrolls, by more than a rounded pixel, keeps the wheel until the dial was taken
    const { scrollHeight, clientHeight } = document.documentElement;
    if (scrollHeight - clientHeight > 1 && document.activeElement !== range.current) return;
    event.preventDefault();
    if (hand.current) return;
    const { deltaX, deltaY } = event;
    const by = Math.abs(deltaY) > Math.abs(deltaX) ? deltaY : deltaX;
    const one = Math.abs(by) >= CLICK ? Math.abs(by) : SWIPE;
    const sum = rolled.current * by < 0 ? by : rolled.current + by;
    const marks = Math.trunc(sum / one);
    rolled.current = sum - marks * one;
    if (marks) onMark(Math.min(LAST, Math.max(0, mark + marks)));
  });
  useEffect(() => {
    const element = grip.current!;
    const listener = (event: WheelEvent) => onWheel(event);
    element.addEventListener('wheel', listener, { passive: false });
    return () => element.removeEventListener('wheel', listener);
  }, []);

  return (
    <>
      <div
        ref={grip}
        className="grip"
        style={box(-reach, -reach, 2 * reach, 2 * reach)}
        {...keepKeys}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onDrop}
        onPointerCancel={onDrop}
      />
      <div role="radiogroup" aria-label="Preset">
        {NAMES.map(({ value, label, mark }) => {
          const [x, y] = elbow(mark);
          const run = LEADERS[value];
          return (
            <span
              key={value}
              className="hit"
              style={box(x + Math.min(0, run) - 2, y - 22, Math.abs(run) + 4, 28)}
            >
              <input
                type="radio"
                name={group}
                aria-label={label}
                data-part={value}
                checked={value === preset}
                onChange={() => onPreset(value)}
              />
            </span>
          );
        })}
      </div>
      <span className="hit turn" style={box(-DIAL.r, -DIAL.r, 2 * DIAL.r, 2 * DIAL.r)}>
        <input
          ref={range}
          type="range"
          aria-label="Background darkness"
          aria-valuetext={name ? `${value}, ${name}` : value}
          min={0}
          max={LAST}
          value={mark}
          onChange={(event) => onMark(event.currentTarget.valueAsNumber)}
          onKeyDown={(event) => {
            const way = { PageUp: 1, PageDown: -1 }[event.key] as 1 | -1 | undefined;
            if (!way) return;
            event.preventDefault();
            onMark(nextName(mark, way));
          }}
        />
      </span>
    </>
  );
}
