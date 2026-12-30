import { type SubmitEvent, useRef } from 'react';
import type { ListMode } from '../../../core/settings/schema.ts';
import { useSiteList } from '../../site-list.ts';
import { Pen } from '../Pen.tsx';
import type { ViewProps } from './Options.tsx';
import { SiteItem } from './SiteItem.tsx';
import './sites.css';

const LIST_MODES: readonly { value: ListMode; label: string }[] = [
  { value: 'off-list', label: 'dark everywhere, except the sites I turn off' },
  { value: 'on-list', label: 'dark only on the sites I turn on' },
];

export function Sites({ store, settings }: ViewProps) {
  const { listMode } = settings;
  const list = useSiteList(store, settings);
  const items = useRef<HTMLUListElement>(null);

  function onSubmit(event: SubmitEvent) {
    event.preventDefault();
    const host = list.add();
    if (!host) return;
    requestAnimationFrame(() =>
      items.current
        ?.querySelector(`[data-host="${CSS.escape(host)}"]`)
        ?.scrollIntoView({ block: 'nearest' }),
    );
  }

  return (
    <>
      <h1>
        sites <small>{list.total.toLocaleString('en-US')}</small>
      </h1>
      <div className="lists" role="radiogroup" aria-label="Where pages go dark">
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
        <Pen sign="ok" at={listMode} />
      </div>
      <form className="find" onSubmit={onSubmit}>
        <input
          type="search"
          aria-label="Find or add a site"
          placeholder="find or add a site"
          autoComplete="off"
          spellCheck={false}
          value={list.query}
          onChange={(event) => list.setQuery(event.currentTarget.value)}
        />
        <button type="submit" disabled={!list.canAdd}>
          add
        </button>
      </form>
      {list.empty ? (
        <p className="empty">{list.empty}</p>
      ) : (
        <ul ref={items}>
          {list.rows.map((row) => (
            <SiteItem key={row.host} {...row} actions={list.actions} />
          ))}
        </ul>
      )}
    </>
  );
}
