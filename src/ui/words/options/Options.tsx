import { useState } from 'react';
import { paramsFor } from '../../../core/settings/decide.ts';
import type { Settings } from '../../../core/settings/schema.ts';
import { extensionVersion } from '../../api.ts';
import { useHash, useStore } from '../../hooks.ts';
import { darkPaper, ownPaper } from '../../inks.ts';
import { reachOf } from '../../modes.ts';
import { markOf } from '../../scale.ts';
import type { Store } from '../../store.ts';
import { usePaper } from '../paper.ts';
import { Words } from '../Words.tsx';
import { General } from './General.tsx';
import { Look } from './Look.tsx';
import { Sites } from './Sites.tsx';
import './options.css';

export type ViewProps = { store: Store; settings: Settings };

const VIEWS = [
  { id: 'sites', View: Sites },
  { id: 'look', View: Look },
  { id: 'general', View: General },
] as const;

/** The same two words as in the popup, here for every site. The page itself is the first to follow. */
export function Options({ store }: { store: Store }) {
  const settings = useStore(store);
  const hash = useHash();
  const { id, View } = VIEWS.find((view) => view.id === hash) ?? VIEWS[0];
  const [turned, setTurned] = useState(false);
  const params = paramsFor(settings);
  const reach = reachOf(settings.listMode);
  usePaper(settings.enabled ? darkPaper(params) : ownPaper(null));

  function turn() {
    setTurned(true);
    scrollTo(0, 0);
  }

  return (
    <div className="options">
      <header>
        <p>{reach}</p>
        <Words
          label={`okdark on ${reach}`}
          dark={settings.enabled}
          sign="ok"
          mark={markOf(params.A)}
          onDark={(enabled) => store.update((s) => ({ ...s, enabled }))}
        />
        <nav aria-label="Options">
          {VIEWS.map((view) => (
            <a
              key={view.id}
              className="marked"
              href={`#${view.id}`}
              aria-current={view.id === id ? 'page' : undefined}
              onClick={turn}
            >
              {view.id}
            </a>
          ))}
        </nav>
        <p id="version">Version {extensionVersion()}</p>
      </header>
      <main key={id} className={id} data-turned={turned || undefined}>
        <View store={store} settings={settings} />
      </main>
    </div>
  );
}
