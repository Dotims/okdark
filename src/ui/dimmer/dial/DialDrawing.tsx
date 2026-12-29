import { type CSSProperties, memo, useLayoutEffect, useRef } from 'react';
import type { PresetName } from '../../../core/color/roles.ts';
import { at, cls, lune, point, segment, swept } from '../draw.ts';
import type { Machine } from '../machine.ts';
import { Disc } from '../Disc.tsx';
import { MARKS, NAMES } from '../scale.ts';
import { DIAL, LEADERS, angleOf, elbow } from './shape.ts';
import './dial.css';

const POINTER = 'M-2.75 -113.5h5.5v15.5h-5.5z';

type CellProps = { i: number; hex: string; now: boolean; near: boolean };

const Cell = memo(function Cell({ i, hex, now, near }: CellProps) {
  const d = segment(DIAL.inner, DIAL.outer, angleOf(i), DIAL.step, 2.8);
  const [x, y] = at(5, angleOf(i));
  return (
    <g
      className={cls('cell', now && 'now', near && 'near')}
      style={{ '--x': `${x}px`, '--y': `${y}px` } as CSSProperties}
    >
      <path className="edge" transform="translate(1.1 1.1)" d={d} />
      <path className="grey" fill={hex} d={d} />
    </g>
  );
});

function Name({ name, on, over }: { name: (typeof NAMES)[number]; on: boolean; over: boolean }) {
  const [x, y] = elbow(name.mark);
  const run = LEADERS[name.value];
  return (
    <g className={cls('name', on && 'on', over && 'over')}>
      <path className="tick" d={`M${point(DIAL.outer + 7, angleOf(name.mark))}L${x} ${y}`} />
      <path
        className="leader"
        style={{ transformOrigin: `${x}px ${y}px` }}
        d={`M${x} ${y}h${run}`}
      />
      <text x={x + Math.sign(run) * 6} y={y - 5} textAnchor={run < 0 ? 'end' : 'start'}>
        {name.label}
      </text>
    </g>
  );
}

type Props = {
  machine: Machine;
  /** The mark under the pointer. null: there is no power. */
  mark: number | null;
  value: string;
  preset: PresetName | null;
  over: string | null;
};

export function DialDrawing({ machine, mark, value, preset, over }: Props) {
  const shadow = useRef<SVGPathElement>(null);
  const dimple = useRef<SVGGElement>(null);
  const pointer = useRef<SVGPathElement>(null);
  const pointerShadow = useRef<SVGPathElement>(null);
  const live = mark !== null;

  useLayoutEffect(
    () =>
      machine.watch(() => {
        const angle = angleOf(machine.dial.x);
        const [x, y] = at(81, angle);
        const low = live ? (machine.dial.mode === 'held' ? 3 : 0) : DIAL.high;
        dimple.current!.style.transform = `translate(${x}px, ${y}px)`;
        pointer.current!.style.transform = `rotate(${angle}deg)`;
        pointerShadow.current!.style.transform = `rotate(${angle}deg)`;
        shadow.current!.style.transform = `translate(${-low}px, ${-low}px)`;
      }),
    [machine, live],
  );

  return (
    <>
      <path ref={shadow} className="shade shadow press" d={swept(DIAL.r, DIAL.high)} />
      {MARKS.map(({ hex }, i) => (
        <Cell key={hex} i={i} hex={hex} now={i === mark} near={over === `mark${i}`} />
      ))}
      {NAMES.map((name) => (
        <Name
          key={name.value}
          name={name}
          on={live && name.value === preset}
          over={over === name.value}
        />
      ))}
      <g transform="translate(3 3)">
        <path ref={pointerShadow} className="shade shadow" d={POINTER} />
      </g>
      <Disc r={DIAL.r} rim={2.6} />
      <g ref={dimple}>
        <path className="knob-dim" d={lune(16.5, 4.3)} />
        <path className="knob-lit" d={lune(16.5, -1.6)} />
      </g>
      <path ref={pointer} className="pointer" d={POINTER} />
      <text className="hub" y="-10" textAnchor="middle">
        Every site
      </text>
      <text className="value" y="19" textAnchor="middle">
        {value}
      </text>
    </>
  );
}
