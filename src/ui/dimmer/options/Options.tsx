import { type CSSProperties, useState } from 'react';
import { paramsFor } from '../../../core/settings/decide.ts';
import type { Settings } from '../../../core/settings/schema.ts';
import { extensionVersion } from '../../api.ts';
import { useHash, useStore } from '../../hooks.ts';
import { groundHex } from '../../look.ts';
import type { Store } from '../../store.ts';
import '../drawing.css';
import '../key.css';
import './options.css';
import { dimOf, inksOf } from '../inks.ts';
import { Mark } from '../Mark.tsx';
import { RockerDrawing } from '../RockerDrawing.tsx';
import { General } from './General.tsx';
import { Look } from './Look.tsx';
import { Sites } from './Sites.tsx';

export type ViewProps = { store: Store; settings: Settings };

const VIEWS = [
  { id: 'sites', label: 'Sites', View: Sites },
  { id: 'look', label: 'Look', View: Look },
  { id: 'general', label: 'General', View: General },
] as const;

/** What the hand uses is on the plate at the left, what there is to read is on the display beside it. */
export function Options({ store }: { store: Store }) {
  const settings = useStore(store);
  const hash = useHash();
  const { id, View } = VIEWS.find((view) => view.id === hash) ?? VIEWS[0];
  const [turned, setTurned] = useState(false);
  const params = paramsFor(settings);
  const ground = groundHex(params);
  const { ink } = inksOf(params, ground);
  const page = { '--page': ground, '--page-ink': ink, '--page-dim': dimOf(ground, ink) };

  function turn() {
    setTurned(true);
    scrollTo(0, 0);
  }

  return (
    <div className="options" data-view={id} style={page as CSSProperties}>
      <header>
        <p className="brand">
          <Mark on={settings.enabled} />
          okdark
        </p>
        <nav aria-label="Options">
          {VIEWS.map((view) => (
            <a
              key={view.id}
              className="key"
              href={`#${view.id}`}
              aria-current={view.id === id ? 'page' : undefined}
              onClick={turn}
            >
              <span>{view.label}</span>
            </a>
          ))}
        </nav>
        <label className="power">
          <span className="hit">
            <svg className="drawing" width="68" height="42" aria-hidden="true">
              <RockerDrawing on={settings.enabled} />
            </svg>
            <input
              type="checkbox"
              role="switch"
              aria-label="okdark on every site"
              checked={settings.enabled}
              onChange={(event) => {
                const enabled = event.currentTarget.checked;
                store.update((s) => ({ ...s, enabled }));
              }}
            />
          </span>
          Every site
        </label>
        <p id="version">Version {extensionVersion()}</p>
      </header>
      <div className="ground">
        <div />
      </div>
      <main key={id} className={id} data-turned={turned || undefined}>
        <View store={store} settings={settings} />
      </main>
    </div>
  );
}
