import { useLayoutEffect } from 'react';
import { flushSync } from 'react-dom';
import { isDark } from '../inks.ts';
import type { Paper } from '../inks.ts';

/** Prints the whole page on this paper. */
export function usePaper(paper: Paper) {
  const text = [
    ...Object.entries(paper).map(([name, color]) => `--${name}: ${color}`),
    // for what the browser draws itself, such as a scrollbar
    `color-scheme: ${isDark(paper) ? 'dark' : 'light'}`,
  ].join(';');
  useLayoutEffect(() => {
    document.documentElement.style.cssText = text;
  }, [text]);
}

/** A change that turns the page dark or light. The dark comes down like a blind, and goes up. */
export function sweep(way: 'down' | 'up', change: () => void) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return change();
  document.startViewTransition({ update: () => flushSync(change), types: [way] });
}
