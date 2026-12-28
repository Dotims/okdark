import type { Params, PresetName } from '../color/roles.ts';

export type Mode = 'smart' | 'invert' | 'off';

/** off-list: every site is on except the listed ones. on-list: only the listed ones are on. */
export type ListMode = 'off-list' | 'on-list';

export type SiteRule = {
  mode: Mode;
  /** The user said: this site is already dark, leave it. */
  leaveNative?: boolean;
  /** The user said: detection is wrong, darken anyway. */
  forceSmart?: boolean;
  params?: Partial<Params>;
};

/** chrome.storage.local, key "settings". */
export type Settings = {
  v: 1;
  enabled: boolean;
  listMode: ListMode;
  /** Key: hostname, lower case, no port, no "www." folding. A rule covers the subdomains too. */
  sites: Record<string, SiteRule>;
  preset: PresetName;
  /** Overrides on top of the preset. */
  params: Partial<Params>;
  detectNativeDark: boolean;
  processImages: boolean;
  onlyWhenSystemDark: boolean;
};

export type Verdict = 'dark' | 'light';

/** chrome.storage.local, key "verdicts". Key: hostname of the top frame. */
export type Verdicts = Record<string, { v: Verdict; at: number }>;

export const DEFAULT_SETTINGS: Settings = {
  v: 1,
  enabled: true,
  listMode: 'off-list',
  sites: {},
  preset: 'default',
  params: {},
  detectNativeDark: true,
  processImages: true,
  onlyWhenSystemDark: false,
};
