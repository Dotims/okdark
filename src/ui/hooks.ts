import { useEffect, useState, useSyncExternalStore } from 'react';
import { readShortcuts } from './api.ts';
import type { Shortcut } from './api.ts';
import type { Line } from './status-text.ts';
import type { Store } from './store.ts';

export const useStore = (store: Store) => useSyncExternalStore(store.subscribe, store.get);

export function useSystemDark(): boolean {
  return useSyncExternalStore(
    (listener) => {
      const query = matchMedia('(prefers-color-scheme: dark)');
      query.addEventListener('change', listener);
      return () => query.removeEventListener('change', listener);
    },
    () => matchMedia('(prefers-color-scheme: dark)').matches,
  );
}

/** The part of the address after the #, which names a view of the options page. */
export function useHash(): string {
  return useSyncExternalStore(
    (listener) => {
      addEventListener('hashchange', listener);
      return () => removeEventListener('hashchange', listener);
    },
    () => location.hash.slice(1),
  );
}

export function useShortcuts(): Shortcut[] {
  const [shortcuts, setShortcuts] = useState<Shortcut[]>([]);
  useEffect(() => {
    const read = () => void readShortcuts().then(setShortcuts);
    read();
    // Keys are changed on a page of Chrome: read them again when this one is back in front.
    addEventListener('focus', read);
    return () => removeEventListener('focus', read);
  }, []);
  return shortcuts;
}

const NOTICEABLE = 250;

/** Most waits are too short to read about: a busy line replaces the one before it only when it lasts. */
export function useSteady(line: Line): Line {
  const [shown, setShown] = useState(line);
  const { tone, text } = line;
  const busy = tone === 'busy';
  if (!busy && shown.text !== text) setShown(line);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setShown({ tone: 'busy', text }), NOTICEABLE);
    return () => clearTimeout(timer);
  }, [busy, text]);
  return busy ? shown : line;
}
