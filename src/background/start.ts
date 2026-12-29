import { browser } from 'wxt/browser';
import { migrate } from '../core/settings/migrate.ts';
import { isOn, withRule } from '../core/settings/site-match.ts';
import { openCache } from './cache-db.ts';
import { runCommand } from './commands.ts';
import { fetchCss } from './fetch-css.ts';
import { getImage, makeImage } from './images.ts';
import { injectInto, injectIntoFrames } from './inject.ts';
import { answer, type Handlers } from './messages.ts';
import { changeSettings, readSettings } from './settings.ts';
import { showStatus } from './status.ts';
import { sync } from './sync.ts';
import { clearVerdicts, putVerdict } from './verdicts.ts';

const MB = 1024 * 1024;

const report = (error: unknown) => console.error('okdark:', error);

/** Repairs what is stored, then registers. */
async function setUp(): Promise<void> {
  await changeSettings((settings) => settings);
  await sync();
}

/** All listeners are added at once: Chrome wakes the worker only for listeners it knows of. */
export function start(): void {
  const cache = openCache({
    origin: 2 * MB,
    total: 64 * MB,
    build: browser.runtime.getManifest().version,
    browser: Number(/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0),
  });
  const handlers: Handlers = {
    getCache: cache.get,
    putCache: cache.put,
    putVerdict,
    startFrames: injectIntoFrames,
    fetchCss: (url, origin, incognito) => fetchCss(url, origin, { incognito }),
    getImage,
    makeImage,
    showStatus,
    async setSite(host, rule) {
      await changeSettings((settings) => withRule(settings, host, rule));
      await sync();
    },
    async clearData() {
      await Promise.all([cache.clear(), clearVerdicts()]);
      return true;
    },
  };

  browser.runtime.onInstalled.addListener(({ reason }) => {
    // Another build or another browser version: no cached template is valid any more.
    cache.clear().catch(report);
    setUp()
      .then(async () => {
        if (reason !== 'install' && reason !== 'update') return;
        const settings = await readSettings();
        await injectInto((host) => isOn(settings, host));
      })
      .catch(report);
  });
  browser.runtime.onStartup.addListener(() => {
    setUp().catch(report);
  });
  browser.storage.local.onChanged.addListener(({ settings }) => {
    if (!settings) return;
    const [before, after] = [migrate(settings.oldValue), migrate(settings.newValue)];
    sync()
      .catch(report)
      .then(() => injectInto((host) => !isOn(before, host) && isOn(after, host)))
      .catch(report);
  });
  browser.commands.onCommand.addListener((command, tab) => {
    runCommand(command, tab).catch(report);
  });
  browser.runtime.onMessage.addListener((message, sender, reply) => {
    const result = answer(message, sender, browser.runtime.id, handlers);
    result?.then(reply, (error) => {
      report(error);
      reply(null);
    });
    return result !== undefined;
  });
}
