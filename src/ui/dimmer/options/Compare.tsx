import { type CSSProperties, useState } from 'react';
import type { Params } from '../../../core/color/roles.ts';
import { Sample } from './Sample.tsx';
import './compare.css';

/** One page in two states: as it was up to the line, as okdark makes it behind it. */
export function Compare({ params }: { params: Params }) {
  // Between the columns of the table, so that the line crosses few words.
  const [cut, setCut] = useState(23.5);
  return (
    <div className="compare" style={{ '--cut': `${cut}%` } as CSSProperties}>
      <div className="shot" inert>
        <Sample params={null} />
      </div>
      <div className="shot after" inert>
        <Sample params={params} />
      </div>
      <span className="cut" aria-hidden="true" />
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
