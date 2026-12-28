// What the UI tests and the UI pictures share: a browser with the built extension, made-up sites and
// a stand-in for the engine that answers the popup's messages.
/* global chrome */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';

const BUILD = path.resolve(import.meta.dirname, '../../.output/test/chrome-mv3');

const COMMANDS = {
  'toggle-site': {
    suggested_key: { default: 'Alt+Shift+A' },
    description: 'Switch this site on or off',
  },
  'toggle-global': {
    suggested_key: { default: 'Alt+Shift+D' },
    description: 'Switch okdark on or off',
  },
};

export const COUNTS = {
  ok: 11,
  empty: 1,
  pending: 0,
  failed: 0,
  lost: 0,
  unscoped: 0,
  unclosed: 0,
  asked: 0,
  rules: 2140,
  roots: 1,
  mirrorChars: 48210,
  errors: 0,
};

export const STATUS = {
  mode: 'smart',
  native: false,
  verdict: 'light',
  chromeFlag: false,
  degraded: false,
  gaveUp: false,
  counts: COUNTS,
};

/** A copy of the build whose manifest names the shortcuts, if the build does not do it yet. */
function extensionCopy(root) {
  const copy = path.join(root, 'extension');
  fs.cpSync(BUILD, copy, { recursive: true });
  const file = path.join(copy, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  manifest.commands ??= COMMANDS;
  fs.writeFileSync(file, JSON.stringify(manifest));
  return copy;
}

/**
 * minimumFont is the setting of chrome://settings/fonts, which the owner has at 14.
 * @param {{ minimumFont?: number, scale?: number, colorScheme?: 'light' | 'dark' }} [options]
 */
export async function launchUi({ minimumFont = 0, scale = 1, ...options } = {}) {
  if (!fs.existsSync(path.join(BUILD, 'manifest.json'))) throw new Error(`no build in ${BUILD}`);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-ui-'));
  const extension = extensionCopy(root);
  const profile = path.join(root, 'profile');
  fs.mkdirSync(path.join(profile, 'Default'), { recursive: true });
  fs.writeFileSync(
    path.join(profile, 'Default/Preferences'),
    JSON.stringify({
      webkit: { webprefs: { minimum_font_size: minimumFont, default_font_size: 17 } },
    }),
  );
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    deviceScaleFactor: scale,
    args: [
      '--mute-audio',
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
    ],
    ...options,
  });
  await context.route(/^https?:/, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><title>${new URL(route.request().url()).hostname}</title><p>A page</p>`,
    }),
  );
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const origin = `chrome-extension://${new URL(worker.url()).host}`;

  const kit = {
    context,
    worker,
    origin,
    /** Replaces the stored settings. Without an argument the extension is as after installing. */
    settings: (settings) =>
      worker.evaluate(
        (value) =>
          value
            ? chrome.storage.local.set({ settings: value })
            : chrome.storage.local.remove('settings'),
        settings,
      ),
    stored: () =>
      worker.evaluate(async () => (await chrome.storage.local.get('settings')).settings),
    /** Opens a made-up site and gives its tab id. */
    async site(url) {
      const page = await context.newPage();
      await page.goto(url);
      const tab = await worker.evaluate(async () => {
        const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        return active.id;
      });
      return { page, tab };
    },
    engine: (tab, answers) => worker.evaluate(startEngine, { tab, answers }),
    /** before runs in the page ahead of its own scripts. */
    async popup(tab, before = () => {}) {
      const page = await context.newPage();
      await page.addInitScript(before);
      await page.setViewportSize({ width: 340, height: 600 });
      await page.goto(`${origin}/popup.html?tab=${tab}`);
      await page.locator('.popup').waitFor();
      return page;
    },
    async options(hash = '', size = { width: 1280, height: 860 }, before = () => {}) {
      const page = await context.newPage();
      await page.addInitScript(before);
      await page.setViewportSize(size);
      await page.goto(`${origin}/options.html${hash}`);
      await page.locator('main').waitFor();
      return page;
    },
    async close() {
      await context.close();
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
  return kit;
}

/** Runs in the service worker. The page then answers like a document with an engine in it. */
async function startEngine({ tab, answers }) {
  await chrome.scripting.executeScript({
    target: { tabId: tab },
    args: [answers],
    func: (first) => {
      if (globalThis.okdarkFake) return void Object.assign(globalThis.okdarkFake, first);
      const fake = (globalThis.okdarkFake = { ...first });
      const modeNow = async () => {
        const { settings = {} } = await chrome.storage.local.get('settings');
        if (settings.enabled === false) return 'off';
        const labels = location.hostname.split('.');
        for (let i = 0; i < labels.length; i++) {
          const rule = settings.sites?.[labels.slice(i).join('.')];
          if (rule) return rule.mode;
        }
        return settings.listMode === 'on-list' ? 'off' : 'smart';
      };
      chrome.runtime.onMessage.addListener((message, _sender, reply) => {
        if (message.t === 'status.get' && fake.status) {
          void modeNow().then((mode) => reply({ ...fake.status, mode }));
          return true;
        }
        if (message.t === 'audit.run' && fake.audit) reply(fake.audit);
        return false;
      });
    },
  });
}
