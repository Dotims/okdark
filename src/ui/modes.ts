import type { ListMode, Mode } from '../core/settings/schema.ts';

export const MODES: readonly { value: Mode; label: string }[] = [
  { value: 'smart', label: 'dark' },
  { value: 'invert', label: 'inverted' },
  { value: 'off', label: 'off' },
];

/** Mode of a site without a rule. */
export const defaultMode = (listMode: ListMode): Mode => (listMode === 'on-list' ? 'off' : 'smart');

/** The sites that the main switch is about. */
export const reachOf = (listMode: ListMode) =>
  listMode === 'on-list' ? 'chosen sites' : 'every site';

/** What putting a site on the list means. */
export const listedMode = (listMode: ListMode): Mode => (listMode === 'on-list' ? 'smart' : 'off');
