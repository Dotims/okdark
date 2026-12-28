import { type CSSProperties, useId, useState } from 'react';
import { PRESETS } from '../../src/core/color/roles.ts';
import { paramsFor } from '../../src/core/settings/decide.ts';
import type { Settings } from '../../src/core/settings/schema.ts';
import { Button } from '../../src/ui/Button.tsx';
import { Darkness } from '../../src/ui/Darkness.tsx';
import { Fold } from '../../src/ui/Fold.tsx';
import { Icon } from '../../src/ui/Icon.tsx';
import { DIALS, withParam, withPreset } from '../../src/ui/look.ts';
import type { Dial } from '../../src/ui/look.ts';
import { Presets } from '../../src/ui/Presets.tsx';
import { Slider } from '../../src/ui/Slider.tsx';
import type { Store } from '../../src/ui/store.ts';
import { Sample } from './Sample.tsx';

type Props = { store: Store; settings: Settings };

export function Look({ store, settings }: Props) {
  const [open, setOpen] = useState(false);
  // Between the columns of the table, so that the line crosses few words.
  const [cut, setCut] = useState(23.5);
  const id = useId();
  return (
    <div className="look">
      <div className="dials">
        <h1>Look</h1>
        <Presets
          settings={settings}
          onPick={(preset) => store.update((s) => withPreset(s, preset))}
        />
        <Darkness store={store} settings={settings} />
        <Button
          className="more"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          Advanced
          <Icon name="down" />
        </Button>
        <div id={id}>
          <Fold open={open}>
            {DIALS.map(({ title, dials }) => (
              <section key={title}>
                <h2>{title}</h2>
                {dials.map((dial) => (
                  <DialRow key={dial.name} dial={dial} store={store} settings={settings} />
                ))}
              </section>
            ))}
          </Fold>
        </div>
      </div>
      <div className="compare" style={{ '--cut': `${cut}%` } as CSSProperties}>
        <div className="shot" inert>
          <Sample params={null} />
        </div>
        <div className="shot after" inert>
          <Sample params={paramsFor(settings)} />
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
    </div>
  );
}

function DialRow({ dial, store, settings }: { dial: Dial } & Props) {
  const { name, label, min, max, step } = dial;
  const own = PRESETS[settings.preset][name];
  const value = paramsFor(settings)[name];
  const put = (next: number) =>
    store.update((s) => withParam(s, name, Number(next.toFixed(3))), `param:${name}`);
  return (
    <div className="dial" data-changed={value !== own || undefined}>
      <p>
        {label} <small>{name}</small>
        <Button
          className="back"
          aria-label={`${label}: back to ${own}`}
          onClick={(event) => {
            put(own);
            // This button is gone now, the focus must not be.
            event.currentTarget.closest('.dial')?.querySelector('input')?.focus();
          }}
        >
          <Icon name="undo" size={14} />
        </Button>
        <span className="value">{value}</span>
      </p>
      <Slider
        label={label}
        value={value}
        min={min}
        max={max}
        step={step}
        arrow={step}
        text={String(value)}
        mark={own}
        onChange={put}
      />
    </div>
  );
}
