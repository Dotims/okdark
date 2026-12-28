import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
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
