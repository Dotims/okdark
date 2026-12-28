import { type CSSProperties, type SubmitEvent, memo, useMemo, useRef, useState } from 'react';
import type { ListMode, Mode, Settings, SiteRule } from '../../src/core/settings/schema.ts';
import { parseHost } from '../../src/ui/hosts.ts';
import { Icon } from '../../src/ui/Icon.tsx';
import { MODES, defaultMode, listedMode } from '../../src/ui/modes.ts';
import type { Store } from '../../src/ui/store.ts';

const LIST_MODES: readonly { value: ListMode; label: string }[] = [
  { value: 'off-list', label: 'Dark everywhere except the sites I turn off' },
  { value: 'on-list', label: 'Dark only on the sites I turn on' },
];

type Props = { store: Store; settings: Settings };

export function Sites({ store, settings }: Props) {
  const { sites, listMode } = settings;
  const [query, setQuery] = useState('');
  // A row that was used here stays until the page is opened again: a removed site with its rule, so
  // that it can come back, and one that got the default mode does not vanish under the pointer.
  const [kept, setKept] = useState<Record<string, SiteRule | null>>({});
  const [added, setAdded] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);

  const rows = useMemo(() => {
    const hosts = new Set([...Object.keys(sites), ...Object.keys(kept)]);
    const text = query.trim().toLowerCase();
    const wanted = text && (parseHost(text) ?? text);
    return [...hosts].filter((host) => host.includes(wanted) || host.includes(text)).sort();
  }, [sites, kept, query]);

  const total = Object.keys(sites).length;
  const typed = parseHost(query);
  const canAdd = typed !== null && !Object.hasOwn(sites, typed);

  function add(event: SubmitEvent) {
    event.preventDefault();
    if (!typed || !canAdd) return;
    actions.put(typed, { mode: listedMode(listMode) });
    setAdded(typed);
    setQuery('');
    requestAnimationFrame(() =>
      list.current
        ?.querySelector(`[data-host="${CSS.escape(typed)}"]`)
        ?.scrollIntoView({ block: 'nearest' }),
    );
  }

  // One object for all rows, so that a change of one of 500 renders one.
  const [actions] = useState<RowActions>(() => ({
    put(host, change) {
      setKept((rows) => ({ ...rows, [host]: null }));
      store.setSite(host, { ...store.get().sites[host], ...change });
    },
    remove(host) {
      const rule = store.get().sites[host];
      setKept(({ [host]: _row, ...others }) => (rule ? { ...others, [host]: rule } : others));
      store.setSite(host, null);
    },
  }));

  return (
    <div className="sites">
      <h1>
        Sites <small>{total.toLocaleString('en-US')}</small>
      </h1>
      <fieldset
        className="choice"
        style={{ '--at': listMode === 'on-list' ? 1 : 0 } as CSSProperties}
      >
        <legend className="hidden">Where pages go dark</legend>
        {LIST_MODES.map(({ value, label }) => (
          <label key={value}>
            <input
              type="radio"
              name="list-mode"
              checked={value === listMode}
              onChange={() => store.update((s) => ({ ...s, listMode: value }))}
            />
            {label}
          </label>
        ))}
        <span className="bead" aria-hidden="true" />
      </fieldset>
      <form className="find" onSubmit={add}>
        <Icon name="search" />
        <input
          type="search"
          aria-label="Find or add a site"
          placeholder="Find or add a site"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
        <button
          className={!canAdd ? 'btn' : rows.length > 0 ? 'btn solid' : 'btn lit'}
          disabled={!canAdd}
        >
          Add
        </button>
      </form>
      {rows.length > 0 ? (
        <>
          <div className="head" aria-hidden="true">
            {MODES.map(({ value, label }) => (
              <span key={value}>{label}</span>
            ))}
          </div>
          <ul ref={list}>
            {rows.map((host) => {
              const rule = sites[host];
              return (
                <Row
                  key={host}
                  host={host}
                  mode={rule?.mode ?? defaultMode(listMode)}
                  note={
                    rule?.forceSmart ? 'Darkened anyway' : rule?.leaveNative ? 'Left as it is' : ''
                  }
                  was={rule ? null : (kept[host] ?? null)}
                  fresh={host === added}
                  actions={actions}
                />
              );
            })}
          </ul>
        </>
      ) : (
        <p className="empty">
          {canAdd
            ? `${typed} is not on the list`
            : query.trim()
              ? 'No site matches'
              : listMode === 'on-list'
                ? 'No sites turned on yet'
                : 'No sites turned off yet'}
        </p>
      )}
    </div>
  );
}

type RowActions = {
  put(host: string, change: SiteRule): void;
  remove(host: string): void;
};

type RowProps = {
  host: string;
  mode: Mode;
  note: string;
  /** The rule this site had before it was removed here. */
  was: SiteRule | null;
  fresh: boolean;
  actions: RowActions;
};

const Row = memo(function Row({ host, mode, note, was, fresh, actions }: RowProps) {
  const [back, setBack] = useState(false);
  const at = MODES.findIndex(({ value }) => value === mode);
  return (
    <li data-host={host} data-gone={was ? '' : undefined} data-fresh={fresh || undefined}>
      <div className="who">
        <span className="host" title={host}>
          <bdi>{host}</bdi>
        </span>
        {note && <span className="note">{note}</span>}
      </div>
      {was ? (
        <button
          className="btn"
          aria-label={`Undo removing ${host}`}
          autoFocus
          onClick={() => {
            setBack(true);
            actions.put(host, was);
          }}
        >
          <Icon name="undo" />
          Undo
        </button>
      ) : (
        <>
          <div
            className="beads"
            role="radiogroup"
            aria-label={host}
            style={{ '--at': at } as CSSProperties}
          >
            {MODES.map(({ value, label }) => (
              <input
                key={value}
                type="radio"
                name={`mode-${host}`}
                aria-label={label}
                title={label}
                checked={value === mode}
                onChange={() => actions.put(host, { mode: value })}
              />
            ))}
            <span className="bead" aria-hidden="true" />
          </div>
          <button
            className="btn remove"
            aria-label={`Remove ${host}`}
            autoFocus={back}
            onClick={() => actions.remove(host)}
          >
            <Icon name="close" />
          </button>
        </>
      )}
    </li>
  );
});
