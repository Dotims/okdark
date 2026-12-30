import { useState } from 'react';
import { PEN_BOX, SIGNS } from './pen.ts';
import type { Sign } from './pen.ts';
import './pen.css';

/**
 * A sign by hand. It is there when the page opens, and written when it comes or changes later.
 * null: no sign yet. It stays mounted then, or the next one would look like the first.
 */
export function Pen({ sign, at }: { sign: Sign | null; at: string }) {
  const now = sign && `${sign} ${at}`;
  const [first, setFirst] = useState<string | null | undefined>(now);
  if (first !== undefined && first !== now) setFirst(undefined);
  if (!sign) return null;
  return (
    <svg
      key={now}
      className="pen"
      data-fresh={first === undefined || undefined}
      viewBox={`0 0 ${PEN_BOX.w} ${PEN_BOX.h}`}
      aria-hidden="true"
    >
      {SIGNS[sign].map((d) => (
        <path key={d} d={d} pathLength={1} />
      ))}
    </svg>
  );
}
