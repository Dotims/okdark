import { useState } from 'react';
import { PEN_BOX, SIGNS } from './pen.ts';
import type { Sign } from './pen.ts';
import './pen.css';

/** A sign by hand. It is there when the page opens, and written when it changes later. */
export function Pen({ sign, at }: { sign: Sign; at: string }) {
  const now = `${sign} ${at}`;
  const [first, setFirst] = useState<string | null>(now);
  if (first !== null && first !== now) setFirst(null);
  return (
    <svg
      key={now}
      className="pen"
      data-fresh={first === null || undefined}
      viewBox={`0 0 ${PEN_BOX.w} ${PEN_BOX.h}`}
      aria-hidden="true"
    >
      {SIGNS[sign].map((d) => (
        <path key={d} d={d} pathLength={1} />
      ))}
    </svg>
  );
}
