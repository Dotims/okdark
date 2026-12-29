import { Fragment, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { openTab } from '../../api.ts';
import { useShortcuts } from '../../hooks.ts';
import { useKept, useSettingsFile } from '../../settings-notice.ts';
import type { Notice } from '../../settings-notice.ts';
import { Key } from '../Key.tsx';
import type { ViewProps } from './Options.tsx';
import { Toggle } from './Toggle.tsx';
import './general.css';

const SWITCHES = [
  { name: 'detectNativeDark', label: 'Leave sites that are already dark' },
  { name: 'processImages', label: 'Images' },
  { name: 'onlyWhenSystemDark', label: 'Only when the system is dark' },
] as const;

const SHORTCUTS_PAGE = 'chrome://extensions/shortcuts';

export function General({ store, settings }: ViewProps) {
  return (
    <>
      <h1>General</h1>
      <section>
        <h2 className="hidden">Pages</h2>
        <div className="head" aria-hidden="true">
          <span>On</span>
          <span />
          <span>Off</span>
        </div>
        {SWITCHES.map(({ name, label }) => (
          <label key={name} className="line">
            <span className="hit lever">
              <Toggle at={settings[name] ? -1 : 1} />
              <input
                type="checkbox"
                role="switch"
                checked={settings[name]}
                onChange={(event) => {
                  const on = event.currentTarget.checked;
                  store.update((s) => ({ ...s, [name]: on }));
                }}
              />
            </span>
            {label}
          </label>
        ))}
      </section>
      <Shortcuts />
      <SettingsFile store={store} />
      <YourData />
    </>
  );
}

function Shortcuts() {
  const shortcuts = useShortcuts();
  return (
    <section>
      <h2>Shortcuts</h2>
      {shortcuts.map(({ name, label, keys }) => (
        <p key={name} className="line">
          {label}
          {keys ? <kbd>{keys}</kbd> : <span className="unset">Not set</span>}
        </p>
      ))}
      <div className="buttons">
        <Key onClick={() => openTab(SHORTCUTS_PAGE)}>Change in Chrome</Key>
      </div>
    </section>
  );
}

function SettingsFile({ store }: Pick<ViewProps, 'store'>) {
  const file = useSettingsFile(store);
  const [asking, setAsking] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const reset = useRef<HTMLButtonElement>(null);

  function stopAsking() {
    setAsking(false);
    reset.current?.focus();
  }
  const choose = () => input.current?.click();

  return (
    <section className="beside">
      <h2>Settings</h2>
      <div className="buttons">
        <Key onClick={file.save}>Export</Key>
        <Key onClick={choose}>Import</Key>
        <Key onClick={choose}>Import from Dark Reader</Key>
        <Key ref={reset} aria-expanded={asking} onClick={() => setAsking(!asking)}>
          Reset
        </Key>
        <input
          ref={input}
          className="hidden"
          type="file"
          accept=".json,application/json"
          aria-label="Settings file"
          tabIndex={-1}
          onChange={(event) => {
            const [chosen] = event.currentTarget.files ?? [];
            if (chosen) void file.load(chosen);
            event.currentTarget.value = '';
          }}
        />
      </div>
      <div className="answer">
        {asking && (
          <div
            className="ask"
            role="group"
            aria-label="Reset"
            onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && stopAsking()}
          >
            <p>Remove every site and go back to the defaults?</p>
            <Key onClick={stopAsking}>Keep</Key>
            <Key
              onClick={() => {
                file.reset();
                stopAsking();
              }}
            >
              Reset
            </Key>
          </div>
        )}
        <div role="status">{file.notice && <Result notice={file.notice} onUndo={file.undo} />}</div>
      </div>
    </section>
  );
}

function YourData() {
  const kept = useKept();
  return (
    <section className="beside">
      <h2>Your data</h2>
      <div className="buttons">
        <Key onClick={() => void kept.clear()}>Delete what is kept</Key>
      </div>
      <div className="answer">
        <p className="kept">
          Your settings and your list of sites are saved on this computer. So that the next visit is
          quicker, okdark also keeps the names of sites that are dark by themselves, and the colours
          it has worked out for each site with the addresses of its style sheets and of some of its
          pages. None of it is sent anywhere, and nothing is kept of the pages in a private window.
        </p>
        <div role="status">{kept.notice && <Result notice={kept.notice} />}</div>
      </div>
    </section>
  );
}

function Result({ notice, onUndo }: { notice: Notice; onUndo?: () => void }) {
  const reasons = Object.entries(Object.groupBy(notice.skipped, ({ reason }) => reason));
  return (
    <div className="notice" data-bad={notice.bad || undefined}>
      <p>{notice.text}</p>
      {notice.before && <Key onClick={onUndo}>Undo</Key>}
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
  );
}
