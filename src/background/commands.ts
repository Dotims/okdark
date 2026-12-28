import { browser, type Browser } from 'wxt/browser';
import { toHost } from '../core/settings/host.ts';
import type { Mode } from '../core/settings/schema.ts';
import { modeFor, withRule } from '../core/settings/site-match.ts';
import { serial } from './serial.ts';
import { changeSettings, readSettings } from './settings.ts';

const next = serial();

/** Off, or back to the mode the site had. That mode is remembered until the browser is closed. */
async function toggleSite(host: string): Promise<void> {
  const key = `was:${host}`;
  const now = modeFor(await readSettings(), host);
  let mode: Mode = 'off';
  if (now === 'off') {
    const was = (await browser.storage.session.get(key))[key];
    mode = was === 'invert' ? 'invert' : 'smart';
  } else {
    await browser.storage.session.set({ [key]: now });
  }
  await changeSettings((settings) => withRule(settings, host, { ...settings.sites[host], mode }));
}

/** The keyboard shortcuts only write settings. Everything else follows from the storage event. */
export function runCommand(command: string, tab?: Browser.tabs.Tab): Promise<void> {
  return next(async () => {
    if (command === 'toggle-global') {
      await changeSettings((settings) => ({ ...settings, enabled: !settings.enabled }));
    }
    if (command === 'toggle-site') {
      const [active] = tab
        ? [tab]
        : await browser.tabs.query({ active: true, lastFocusedWindow: true });
      const url = URL.parse(active?.url ?? '');
      const host = url && /^https?:$/.test(url.protocol) ? toHost(url.hostname) : null;
      if (host) await toggleSite(host);
    }
  });
}
