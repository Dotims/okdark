import { useState } from 'react';
import { importDarkReader } from '../core/settings/dark-reader.ts';
import { DEFAULT_SETTINGS } from '../core/settings/schema.ts';
import type { Settings } from '../core/settings/schema.ts';
import * as api from './api.ts';
import { isDarkReaderFile, readSettingsFile, settingsFileText } from './settings-file.ts';
import type { Skipped } from './settings-file.ts';
import { count, num } from './status-text.ts';
import type { Store } from './store.ts';

/** What happened to the settings. before: they can be had back. */
export type Notice = { text: string; bad?: boolean; skipped: Skipped[]; before?: Settings };

/** Settings as a file: export, import, reset, and a notice about the last of them. */
export function useSettingsFile(store: Store) {
  const [notice, setNotice] = useState<Notice | null>(null);

  const say = (text: string, bad = false) => setNotice({ text, bad, skipped: [] });

  function replace(settings: Settings, what: string, skipped: Skipped[] = []) {
    const text = skipped.length > 0 ? `${what}, ${num(skipped.length)} skipped` : what;
    setNotice({ text, skipped, before: store.get() });
    store.update(() => settings);
  }

  return {
    notice,
    save: () => api.saveFile('okdark-settings.json', settingsFileText(store.get())),
    async load(chosen: File) {
      let json: unknown;
      try {
        json = JSON.parse(await chosen.text());
      } catch {
        return say('That file is not JSON', true);
      }
      if (isDarkReaderFile(json)) {
        const now = store.get();
        const { changes, imported, skipped } = importDarkReader(json);
        return replace(
          { ...now, ...changes, sites: { ...now.sites, ...changes.sites } },
          `${count(imported.length, 'site')} from Dark Reader`,
          skipped,
        );
      }
      const file = readSettingsFile(json);
      if (!file) return say('That file holds no settings', true);
      const sites = Object.keys(file.settings.sites).length;
      replace(file.settings, `Settings with ${count(sites, 'site')}`, file.skipped);
    },
    reset: () => replace(DEFAULT_SETTINGS, 'Everything is back to the defaults'),
    undo() {
      const before = notice?.before;
      if (before) store.update(() => before);
      say('Back to how it was');
    },
  };
}

const DELETED =
  'Deleted, your settings are as before. Pages that are open may save their colours again';

/** What okdark has worked out about the pages. Without it the next visits take longer, that is all. */
export function useKept() {
  const [notice, setNotice] = useState<Notice | null>(null);
  return {
    notice,
    async clear() {
      setNotice(null);
      const done = await api.clearData();
      setNotice({ text: done ? DELETED : 'It could not be deleted', bad: !done, skipped: [] });
    },
  };
}
