import type { ListMode, Mode } from '../core/settings/schema.ts';

export const MODES: readonly { value: Mode; label: string }[] = [
  { value: 'smart', label: 'Smart' },
  { value: 'invert', label: 'Invert' },
  { value: 'off', label: 'Off' },
];

/** Mode of a site without a rule. */
export const defaultMode = (listMode: ListMode): Mode => (listMode === 'on-list' ? 'off' : 'smart');

/** What putting a site on the list means. */
export const listedMode = (listMode: ListMode): Mode => (listMode === 'on-list' ? 'smart' : 'off');
