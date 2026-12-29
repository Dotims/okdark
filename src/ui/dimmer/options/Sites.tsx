import { type SubmitEvent, useRef } from 'react';
import type { ListMode } from '../../../core/settings/schema.ts';
import { MODES } from '../../modes.ts';
import { useSiteList } from '../../site-list.ts';
import { Key } from '../Key.tsx';
import type { ViewProps } from './Options.tsx';
import { SiteItem } from './SiteItem.tsx';
import { Toggle } from './Toggle.tsx';
import './sites.css';

const LIST_MODES: readonly { value: ListMode; label: string }[] = [
  { value: 'off-list', label: 'Dark everywhere except the sites I turn off' },
  { value: 'on-list', label: 'Dark only on the sites I turn on' },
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
        Sites <small>{list.total.toLocaleString('en-US')}</small>
      </h1>
      <fieldset className="choice">
        <legend className="hidden">Where pages go dark</legend>
        <Toggle at={listMode === 'on-list' ? 1 : -1} upright />
        {LIST_MODES.map(({ value, label }) => (
          <label key={value} data-on={value === listMode || undefined}>
            <span className="hit">
              <input
                type="radio"
                name="list-mode"
                checked={value === listMode}
                onChange={() => store.update((s) => ({ ...s, listMode: value }))}
              />
            </span>
            {label}
          </label>
        ))}
      </fieldset>
      <form className="find" onSubmit={onSubmit}>
        <div className="head" aria-hidden="true">
          {MODES.map(({ value, label }) => (
            <span key={value}>{label}</span>
          ))}
        </div>
        <input
          type="search"
          aria-label="Find or add a site"
          placeholder="Find or add a site"
          autoComplete="off"
          spellCheck={false}
          value={list.query}
          onChange={(event) => list.setQuery(event.currentTarget.value)}
        />
        <Key type="submit" disabled={!list.canAdd}>
          Add
        </Key>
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
