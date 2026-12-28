import { browser } from 'wxt/browser';
import { migrate } from '../core/settings/migrate.ts';
import type { Settings } from '../core/settings/schema.ts';
import { serial } from './serial.ts';

const next = serial();

export async function readSettings(): Promise<Settings> {
  return migrate((await browser.storage.local.get('settings')).settings);
}

/** Read, change, write. Chrome fires no storage event when the value stays the same. */
export function changeSettings(change: (settings: Settings) => Settings): Promise<void> {
  return next(async () => {
    await browser.storage.local.set({ settings: change(await readSettings()) });
  });
}
