import { type CSSProperties, useSyncExternalStore } from 'react';
import { paramsFor } from '../../src/core/settings/decide.ts';
import { Mark } from '../../src/ui/dimmer/Mark.tsx';
import { extensionVersion } from '../../src/ui/api.ts';
import { useGround, useStore } from '../../src/ui/hooks.ts';
import type { Store } from '../../src/ui/store.ts';
import { Switch } from '../../src/ui/Switch.tsx';
import { General } from './General.tsx';
import { Look } from './Look.tsx';
import { Sites } from './Sites.tsx';

const VIEWS = [
  { id: 'sites', label: 'Sites', View: Sites },
  { id: 'look', label: 'Look', View: Look },
  { id: 'general', label: 'General', View: General },
] as const;

function useHash() {
  return useSyncExternalStore(
    (listener) => {
      addEventListener('hashchange', listener);
      return () => removeEventListener('hashchange', listener);
    },
    () => location.hash.slice(1),
  );
}

export function App({ store }: { store: Store }) {
  const settings = useStore(store);
  const hash = useHash();
  const at = Math.max(
    0,
    VIEWS.findIndex(({ id }) => id === hash),
  );
  const { id, View } = VIEWS[at]!;
  useGround(paramsFor(settings).A);

  return (
    <div className="options">
      <aside>
        <div className="brand">
          <Mark on={settings.enabled} size={24} />
          <span>okdark</span>
          <Switch
            label="okdark on every site"
            checked={settings.enabled}
            onChange={(enabled) => store.update((s) => ({ ...s, enabled }))}
          />
        </div>
        <nav aria-label="Options" style={{ '--n': VIEWS.length, '--at': at } as CSSProperties}>
          {VIEWS.map((view, i) => (
            <a key={view.id} href={`#${view.id}`} aria-current={i === at ? 'page' : undefined}>
              {view.label}
            </a>
          ))}
          <div className="lit" aria-hidden="true">
            {VIEWS.map((view) => (
              <span key={view.id}>{view.label}</span>
            ))}
          </div>
        </nav>
        <p id="version">Version {extensionVersion()}</p>
      </aside>
      <main key={id}>
        <View store={store} settings={settings} />
      </main>
    </div>
  );
}
