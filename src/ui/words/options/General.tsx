import { Fragment, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { openTab } from '../../api.ts';
import { useShortcuts } from '../../hooks.ts';
import { useKept, useSettingsFile } from '../../settings-notice.ts';
import type { Notice } from '../../settings-notice.ts';
import { Switch } from '../Choice.tsx';
import { Pen } from '../Pen.tsx';
import type { ViewProps } from './Options.tsx';
import './general.css';

const SWITCHES = [
  { name: 'detectNativeDark', label: 'leave sites that are dark by themselves' },
  { name: 'processImages', label: 'pictures, icons and charts too' },
  { name: 'onlyWhenSystemDark', label: 'only when the system is dark' },
] as const;

const SHORTCUTS_PAGE = 'chrome://extensions/shortcuts';

export function General({ store, settings }: ViewProps) {
  return (
    <>
      <h1>general</h1>
      <section>
        {SWITCHES.map(({ name, label }) => (
          <div key={name} className="line">
            {label}
            <Switch
              label={label}
              name={name}
              on={settings[name]}
              onPick={(on) => store.update((s) => ({ ...s, [name]: on }))}
            />
          </div>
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
      <h2>shortcuts</h2>
      {shortcuts.map(({ name, label, keys }) => (
        <p key={name} className="line">
          {label}
          {keys ? <kbd>{keys}</kbd> : <span className="unset">not set</span>}
        </p>
      ))}
      <div className="acts">
        <button type="button" onClick={() => openTab(SHORTCUTS_PAGE)}>
          change in Chrome
        </button>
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
    <section>
      <h2>settings</h2>
      <div className="acts">
        <button type="button" onClick={file.save}>
          export
        </button>
        <button type="button" onClick={choose}>
          import
        </button>
        <button type="button" onClick={choose}>
          import from Dark Reader
        </button>
        <button ref={reset} type="button" aria-expanded={asking} onClick={() => setAsking(!asking)}>
          reset
        </button>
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
      {asking && (
        <div
          className="told"
          role="group"
          aria-label="Reset"
          onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && stopAsking()}
        >
          <p>Remove every site and go back to the defaults?</p>
          <button type="button" onClick={stopAsking}>
            keep them
          </button>
          <button
            type="button"
            onClick={() => {
              file.reset();
              stopAsking();
            }}
          >
            yes, reset
          </button>
        </div>
      )}
      <div role="status">{file.notice && <Result notice={file.notice} onUndo={file.undo} />}</div>
    </section>
  );
}

function YourData() {
  const kept = useKept();
  return (
    <section>
      <h2>your data</h2>
      <p className="kept">
        Your settings and your list of sites are saved on this computer. So that the next visit is
        quicker, okdark also keeps the names of sites that are dark by themselves, and the colours
        it has worked out for each site with the addresses of its style sheets and of some of its
        pages. None of it is sent anywhere, and nothing is kept of the pages in a private window.
      </p>
      <div className="acts">
        <button type="button" onClick={() => void kept.clear()}>
          delete what is kept
        </button>
      </div>
      <div role="status">{kept.notice && <Result notice={kept.notice} />}</div>
    </section>
  );
}

function Result({ notice, onUndo }: { notice: Notice; onUndo?: () => void }) {
  const reasons = Object.entries(Object.groupBy(notice.skipped, ({ reason }) => reason));
  return (
    <div className="told" data-bad={notice.bad || undefined}>
      {notice.bad && <Pen sign="doubt" at="" />}
      <p>{notice.text}</p>
      {notice.before && (
        <button type="button" onClick={onUndo}>
          undo
        </button>
      )}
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
