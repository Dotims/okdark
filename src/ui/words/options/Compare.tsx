import { type CSSProperties, useState } from 'react';
import type { Params } from '../../../core/color/roles.ts';
import { Sample } from './Sample.tsx';
import './compare.css';

/** One page in two states: as it was up to the line, as okdark makes it behind it. */
export function Compare({ params }: { params: Params }) {
  // Between the columns of the table, so that the line crosses few words.
  const [cut, setCut] = useState(36);
  return (
    <div className="compare" style={{ '--cut': `${cut}%` } as CSSProperties}>
      <div className="shot" inert>
        <Sample params={null} />
      </div>
      <div className="shot after" inert>
        <Sample params={params} />
      </div>
      <svg className="cut" viewBox="0 0 10 100" preserveAspectRatio="none" aria-hidden="true">
        <path d="M5.6 1C4.2 22 6.2 47 4.6 68C4 79 5.4 90 5 99" />
      </svg>
      <input
        type="range"
        aria-label="Part of the sample page shown before okdark"
        aria-valuetext={`${Math.round(cut)}%`}
        min={0}
        max={100}
        step={0.5}
        value={cut}
        onChange={(event) => setCut(event.currentTarget.valueAsNumber)}
      />
    </div>
  );
}
