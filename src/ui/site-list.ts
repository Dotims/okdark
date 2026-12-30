import { useMemo, useState } from 'react';
import type { Settings, SiteRule } from '../core/settings/schema.ts';
import { parseHost } from './hosts.ts';
import { defaultMode, listedMode } from './modes.ts';
import type { Store } from './store.ts';

/** What a row of the list can do. One object for all rows, so that a change of one renders one. */
export type RowActions = {
  put(host: string, change: SiteRule): void;
  remove(host: string): void;
};

/** The list of sites on the options page: search, add, change, remove and take back. */
export function useSiteList(store: Store, { sites, listMode }: Settings) {
  const [query, setQuery] = useState('');
  // Rows that were used here stay in the list: null, or the rule a removed site can come back with.
  const [kept, setKept] = useState<Record<string, SiteRule | null>>({});
  const [added, setAdded] = useState<string | null>(null);

  const [actions] = useState<RowActions>(() => ({
    put(host, change) {
      setKept((rows) => ({ ...rows, [host]: null }));
      store.setSite(host, { ...store.get().sites[host], ...change });
    },
    remove(host) {
      const rule = store.get().sites[host];
      setKept(({ [host]: _row, ...others }) => (rule ? { ...others, [host]: rule } : others));
      setAdded((added) => (added === host ? null : added));
      store.setSite(host, null);
    },
  }));

  const hosts = useMemo(() => {
    const all = new Set([...Object.keys(sites), ...Object.keys(kept)]);
    const text = query.trim().toLowerCase();
    const wanted = text && (parseHost(text) ?? text);
    return [...all].filter((host) => host.includes(wanted) || host.includes(text)).sort();
  }, [sites, kept, query]);

  const typed = parseHost(query);
  const canAdd = typed !== null && !Object.hasOwn(sites, typed);

  const rows = hosts.map((host) => {
    const rule = sites[host];
    return {
      host,
      mode: rule?.mode ?? defaultMode(listMode),
      note: rule?.forceSmart ? 'darkened anyway' : rule?.leaveNative ? 'dark by itself' : '',
      was: rule ? null : (kept[host] ?? null),
      fresh: host === added,
    };
  });

  function whyEmpty() {
    if (canAdd) return `${typed} is not on the list`;
    if (query.trim()) return 'No site matches';
    return listMode === 'on-list' ? 'No sites turned on yet' : 'No sites turned off yet';
  }

  return {
    total: Object.keys(sites).length,
    rows,
    empty: rows.length === 0 ? whyEmpty() : null,
    query,
    setQuery,
    canAdd,
    /** Puts the typed host on the list and gives it back. */
    add(): string | null {
      if (!typed || !canAdd) return null;
      actions.put(typed, { mode: listedMode(listMode) });
      setAdded(typed);
      setQuery('');
      return typed;
    },
    actions,
  };
}

export type SiteRow = ReturnType<typeof useSiteList>['rows'][number];
