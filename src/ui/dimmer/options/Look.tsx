import { useId, useState, useSyncExternalStore } from 'react';
import { paramsFor } from '../../../core/settings/decide.ts';
import { DIALS, groundHex, withParam, withPreset } from '../../look.ts';
import { DialControl } from '../dial/DialControl.tsx';
import { DialDrawing } from '../dial/DialDrawing.tsx';
import { useHands, useMachine } from '../hooks.ts';
import { Key } from '../Key.tsx';
import { MARKS, markOf, nameOf } from '../scale.ts';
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
      <h1>Look</h1>
      <div className="controls">
        <Dial store={store} settings={settings} />
        <div className="buttons">
          <Key aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
            Advanced
            <svg width="12" height="8" aria-hidden="true">
              <path d="M1 1l5 5 5-5" />
            </svg>
          </Key>
        </div>
        <div id={id} className="flap" hidden={!open}>
          {DIALS.map(({ title, dials }) => (
            <section key={title}>
              <h2>{title}</h2>
              {dials.map((dial) => (
                <Fader key={dial.name} dial={dial} store={store} settings={settings} />
              ))}
            </section>
          ))}
        </div>
      </div>
      <Compare params={params} />
    </>
  );
}

/** The dial of the popup. */
function Dial({ store, settings }: ViewProps) {
  const { over, setOver, hands } = useHands();
  const params = paramsFor(settings);
  const mark = markOf(params.A);
  const preset = nameOf(params);
  const machine = useMachine({ mark, lever: 1, face: 0 }, false);
  const seen = useSyncExternalStore(machine.watch, machine.mark);
  const hex = seen === mark ? groundHex(params) : MARKS[seen]!.hex;
  return (
    <div className="bay" data-over={over ?? undefined} {...hands}>
      <svg className="drawing" viewBox="-200 -188 400 344" aria-hidden="true">
        <DialDrawing machine={machine} mark={seen} value={hex} preset={preset} over={over} />
      </svg>
      <div className="axis">
        <DialControl
          machine={machine}
          mark={mark}
          value={hex}
          preset={preset}
          onMark={(next) => store.update((s) => withParam(s, 'A', MARKS[next]!.A), 'param:A')}
          onPreset={(name) => store.update((s) => withPreset(s, name))}
          onOver={setOver}
        />
      </div>
    </div>
  );
}
