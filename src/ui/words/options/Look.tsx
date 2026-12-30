import { useId, useState } from 'react';
import { paramsFor } from '../../../core/settings/decide.ts';
import { DIALS, PRESET_ORDER, withParam, withPreset } from '../../look.ts';
import { MARKS, nameOf } from '../../scale.ts';
import { Band } from '../Band.tsx';
import { Choice } from '../Choice.tsx';
import { Compare } from './Compare.tsx';
import { Fader } from './Fader.tsx';
import type { ViewProps } from './Options.tsx';
import './look.css';

export function Look({ store, settings }: ViewProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const params = paramsFor(settings);
  return (
    <>
      <h1>look</h1>
      <Choice
        label="How dark"
        name="preset"
        of={PRESET_ORDER}
        value={nameOf(params)}
        onPick={(name) => store.update((s) => withPreset(s, name))}
      />
      <Band
        settings={settings}
        onMark={(next) => store.update((s) => withParam(s, 'A', MARKS[next]!.A), 'param:A')}
      />
      <Compare params={params} />
      <button
        type="button"
        className="tuning"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        fine tuning
      </button>
      <div id={id} className="faders" hidden={!open}>
        {DIALS.map(({ title, dials }) => (
          <section key={title}>
            <h2>{title}</h2>
            {dials.map((dial) => (
              <Fader key={dial.name} dial={dial} store={store} settings={settings} />
            ))}
          </section>
        ))}
      </div>
    </>
  );
}
