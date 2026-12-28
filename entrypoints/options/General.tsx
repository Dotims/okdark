import { Fragment, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent } from 'react';
import { importDarkReader } from '../../src/core/settings/dark-reader.ts';
import { DEFAULT_SETTINGS } from '../../src/core/settings/schema.ts';
import type { Settings } from '../../src/core/settings/schema.ts';
import * as api from '../../src/ui/api.ts';
import { Button } from '../../src/ui/Button.tsx';
import { Fold } from '../../src/ui/Fold.tsx';
import { Icon } from '../../src/ui/Icon.tsx';
import {
  isDarkReaderFile,
  readSettingsFile,
  settingsFileText,
} from '../../src/ui/settings-file.ts';
import type { Skipped } from '../../src/ui/settings-file.ts';
import { count, num } from '../../src/ui/status-text.ts';
import type { Store } from '../../src/ui/store.ts';
import { Switch } from '../../src/ui/Switch.tsx';

const SWITCHES = [
  { name: 'detectNativeDark', label: 'Leave sites that are already dark' },
  { name: 'processImages', label: 'Images' },
  { name: 'onlyWhenSystemDark', label: 'Only when the system is dark' },
] as const;

const SHORTCUTS_PAGE = 'chrome://extensions/shortcuts';

type Props = { store: Store; settings: Settings };

export function General({ store, settings }: Props) {
  return (
    <div className="general">
      <h1>General</h1>
      <section>
        <h2 className="hidden">Pages</h2>
        {SWITCHES.map(({ name, label }) => (
          <label key={name} className="line">
            {label}
            <Switch
              checked={settings[name]}
              onChange={(on) => store.update((s) => ({ ...s, [name]: on }))}
            />
          </label>
        ))}
      </section>
      <Shortcuts />
      <SettingsFile store={store} />
    </div>
  );
}

function Shortcuts() {
  const [shortcuts, setShortcuts] = useState<api.Shortcut[]>([]);
  useEffect(() => {
    const read = () => void api.readShortcuts().then(setShortcuts);
    read();
    // Keys are changed on a page of Chrome: read them again when this one is back in front.
    addEventListener('focus', read);
    return () => removeEventListener('focus', read);
  }, []);
  return (
    <section>
      <h2>Shortcuts</h2>
      {shortcuts.map(({ name, label, keys }) => (
        <p key={name} className="line">
          {label}
          {keys ? <kbd>{keys}</kbd> : <span className="muted">Not set</span>}
        </p>
      ))}
      <Button tone="solid" onClick={() => api.openTab(SHORTCUTS_PAGE)}>
        Change in Chrome
        <Icon name="out" size={14} />
      </Button>
    </section>
  );
}

type Notice = { text: string; bad?: boolean; skipped?: Skipped[]; before?: Settings };

function SettingsFile({ store }: { store: Store }) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [asking, setAsking] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const reset = useRef<HTMLButtonElement>(null);

  function replace(settings: Settings, text: string, skipped: Skipped[] = []) {
    setNotice({ text, skipped, before: store.get() });
    store.update(() => settings);
  }

  async function load(event: ChangeEvent<HTMLInputElement>) {
    const { files } = event.currentTarget;
    const text = await files?.[0]?.text();
    if (input.current) input.current.value = '';
    if (text === undefined) return;
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return setNotice({ text: 'That file is not JSON', bad: true });
    }
    if (isDarkReaderFile(json)) {
      const now = store.get();
      const { changes, imported, skipped } = importDarkReader(json);
      return replace(
        { ...now, ...changes, sites: { ...now.sites, ...changes.sites } },
        `${count(imported.length, 'site')} from Dark Reader`,
        skipped,
      );
    }
    const file = readSettingsFile(json);
    if (!file) return setNotice({ text: 'That file holds no settings', bad: true });
    const sites = Object.keys(file.settings.sites).length;
    replace(file.settings, `Settings with ${count(sites, 'site')}`, file.skipped);
  }

  function undo() {
    const before = notice?.before;
    if (before) store.update(() => before);
    setNotice({ text: 'Back to how it was' });
  }

  function stopAsking() {
    setAsking(false);
    reset.current?.focus();
  }

  const skipped = notice?.skipped ?? [];
  const reasons = Object.entries(Object.groupBy(skipped, ({ reason }) => reason));
  return (
    <section>
      <h2>Settings</h2>
      <div className="buttons">
        <Button
          tone="solid"
          onClick={() => api.saveFile('okdark-settings.json', settingsFileText(store.get()))}
        >
          Export
        </Button>
        <Button tone="solid" onClick={() => input.current?.click()}>
          Import
        </Button>
        <Button tone="solid" onClick={() => input.current?.click()}>
          Import from Dark Reader
        </Button>
        <input
          ref={input}
          className="hidden"
          type="file"
          accept=".json,application/json"
          aria-label="Settings file"
          tabIndex={-1}
          onChange={load}
        />
        <Button ref={reset} tone="solid" aria-expanded={asking} onClick={() => setAsking(!asking)}>
          Reset
        </Button>
      </div>
      <Fold open={asking}>
        <div
          className="ask"
          role="group"
          aria-label="Reset"
          onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && stopAsking()}
        >
          <span>Remove every site and go back to the defaults?</span>
          <Button tone="solid" onClick={stopAsking}>
            Keep
          </Button>
          <Button
            tone="lit"
            onClick={() => {
              replace(DEFAULT_SETTINGS, 'Everything is back to the defaults');
              stopAsking();
            }}
          >
            Reset
          </Button>
        </div>
      </Fold>
      <div role="status">
        <Fold open={notice !== null}>
          {notice && (
            <div className="notice" data-bad={notice.bad || undefined}>
              <p>
                <Icon name={notice.bad ? 'alert' : 'check'} />
                <span>
                  {notice.text}
                  {skipped.length > 0 && `, ${num(skipped.length)} skipped`}
                </span>
                {notice.before && <Button onClick={undo}>Undo</Button>}
              </p>
              {reasons.map(([reason, sites = []]) => (
                <Fragment key={reason}>
                  <h3>{reason}</h3>
                  <ul>
                    {sites.map(({ pattern }, i) => (
                      <li key={i}>{pattern}</li>
                    ))}
                  </ul>
                </Fragment>
              ))}
            </div>
          )}
        </Fold>
      </div>
    </section>
  );
}
