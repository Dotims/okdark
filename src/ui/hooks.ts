import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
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

/** Gives the interface the ground that pages get, see tokens.css. */
export function useGround(A: number) {
  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--a', String(A));
  }, [A]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      document.documentElement.dataset.live = '';
    });
    return () => cancelAnimationFrame(frame);
  }, []);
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
