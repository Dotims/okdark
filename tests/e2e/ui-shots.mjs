// Pictures of every state of the UI, from the test build: node tests/e2e/ui-shots.mjs [folder] [name]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { COUNTS, STATUS, launchUi } from './ui-kit.mjs';
/* global chrome */

const out = process.argv[2] ?? path.join(os.homedir(), 'Pictures/okdark-ui');
const only = process.argv[3] ?? '';

const BASE = {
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
const off = (...hosts) => Object.fromEntries(hosts.map((host) => [host, { mode: 'off' }]));
const SITES = {
  ...off('app.diagrams.net', 'claude.ai', 'docs.google.com', 'figma.com', 'github.com'),
  ...off('linear.app', 'open.spotify.com', 'www.youtube.com'),
  'mail.google.com': { mode: 'smart', forceSmart: true },
  'www.rossmann.pl': { mode: 'invert' },
};
const LONG = 'release-candidate-4711.customer-portal.eu-west-1.compute.internal.example.com';
const WORST = {
  ...off('a.b', LONG, 'accounts.eu1.my-long-company-name.example.co.uk'),
  ...off('[2001:db8:85a3::8a2e:370:7334]'),
  [`mail.${LONG}`]: { mode: 'smart', leaveNative: true },
  '192.168.100.200': { mode: 'invert' },
  'x.y': { mode: 'smart', forceSmart: true },
  'xn--e1afmkfd.xn--p1ai': { mode: 'invert' },
};
const PARENT = { 'example.com': { mode: 'smart', forceSmart: true } };
const counts = (change) => ({ ...STATUS, degraded: true, counts: { ...COUNTS, ...change } });

/** name: [url, settings, status or null, what to do before the picture, mode the page stays in, its ground] */
const POPUPS = {
  smart: ['https://github.com/', {}, STATUS],
  invert: ['https://www.rossmann.pl/', { sites: SITES }, STATUS],
  off: ['https://github.com/', { sites: SITES }, STATUS],
  'dark-by-itself': [
    'https://linear.app/',
    {},
    { ...STATUS, native: true, verdict: 'dark' },
    null,
    undefined,
    '#0f1424',
  ],
  'dark-by-itself-off': ['https://linear.app/', { sites: SITES }, null, null, undefined, '#0f1424'],
  'darken-anyway': ['https://mail.google.com/', { sites: SITES }, { ...STATUS, verdict: 'dark' }],
  'rule-of-parent': ['https://docs.google.com/', { sites: off('google.com') }, STATUS],
  'own-rule': [
    'https://docs.google.com/',
    { sites: { ...off('google.com'), 'docs.google.com': { mode: 'smart' } } },
    STATUS,
  ],
  degraded: ['https://github.com/', {}, counts({ failed: 2 })],
  'degraded-more': ['https://github.com/', {}, counts({ failed: 2, lost: 31 })],
  'chrome-dark-flag': ['https://github.com/', {}, { ...STATUS, chromeFlag: true }],
  'dark-reader-too': ['https://github.com/', {}, { ...STATUS, rival: true, native: true }],
  stopped: ['https://github.com/', {}, { ...STATUS, gaveUp: true }],
  'not-changed': ['https://www.rossmann.pl/', { sites: SITES }, STATUS, null, 'smart'],
  'no-engine-yet': ['https://github.com/', {}, null],
  'chrome-page': ['chrome://version/', {}, null],
  'off-everywhere': ['https://github.com/', { enabled: false }, STATUS],
  'system-light': ['https://github.com/', { onlyWhenSystemDark: true }, STATUS],
  checked: ['https://github.com/', {}, STATUS, (popup) => check(popup)],
  oled: ['https://github.com/', { preset: 'oled' }, STATUS],
  contrast: ['https://github.com/', { preset: 'contrast' }, STATUS],
  lightest: ['https://github.com/', { params: { A: 0.25 } }, STATUS],
  'long-host': [`https://${LONG}/`, { sites: off('example.com') }, STATUS],
  'long-host-brief': ['https://accounts.eu1.my-long-company-name.example.co.uk/', {}, STATUS],
  worst: [`https://${LONG}/`, { sites: PARENT }, counts({ failed: 2, lost: 1200 })],
  'worst-flag': [`https://${LONG}/`, { sites: PARENT }, { ...STATUS, chromeFlag: true }],
};

const many = Object.fromEntries(
  Array.from({ length: 500 }, (_, i) => [
    `${['app', 'docs', 'shop', 'www', 'panel'][i % 5]}.site-${String(i).padStart(3, '0')}.example`,
    { mode: ['off', 'off', 'off', 'invert', 'smart'][i % 5] },
  ]),
);

/** name: [hash, settings, what to do before the picture, viewport] */
const OPTIONS = {
  sites: ['#sites', { sites: SITES }],
  'sites-removed': [
    '#sites',
    { sites: SITES },
    (page) => page.getByRole('button', { name: 'Remove figma.com' }).click(),
  ],
  'sites-add': [
    '#sites',
    { sites: SITES },
    (page) => page.getByRole('searchbox').fill('https://calendar.google.com/week'),
  ],
  'sites-added': [
    '#sites',
    { sites: SITES },
    async (page) => {
      await page.getByRole('searchbox').fill('calendar.google.com');
      await page.keyboard.press('Enter');
    },
  ],
  'sites-none': ['#sites', {}],
  'sites-on-list': ['#sites', { sites: SITES, listMode: 'on-list', preset: 'soft' }],
  'sites-500': ['#sites', { sites: many }, (page) => page.evaluate(() => scrollTo(0, 5000))],
  'sites-worst': ['#sites', { sites: WORST, enabled: false }],
  look: ['#look', {}],
  'look-advanced': [
    '#look',
    { preset: 'soft', params: { S: 0.45, B0: 0.5 } },
    (page) => page.getByRole('button', { name: 'fine tuning' }).click(),
  ],
  'look-oled': ['#look', { preset: 'oled' }],
  general: ['#general', {}],
  'general-import': [
    '#general',
    {},
    (page) =>
      page.locator('input[type=file]').setInputFiles({
        name: 'Dark-Reader-Settings.json',
        mimeType: 'application/json',
        buffer: Buffer.from(
          JSON.stringify({
            enabledByDefault: true,
            enabledFor: [],
            disabledFor: ['github.com', 'docs.google.com/*', '/^https:.*test/', '*.figma.com', '*'],
          }),
        ),
      }),
  ],
  'general-bad-file': [
    '#general',
    {},
    (page) =>
      page.locator('input[type=file]').setInputFiles({
        name: 'notes.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('milk, bread'),
      }),
  ],
  'general-reset': [
    '#general',
    {},
    (page) => page.locator('.acts').getByRole('button', { name: 'reset' }).click(),
  ],
  'general-deleted': [
    '#general',
    {},
    (page) => page.getByRole('button', { name: 'delete what is kept' }).click(),
  ],
  'wide-look': ['#look', { preset: 'contrast' }, null, { width: 1600, height: 900 }],
  'half-window-look': [
    '#look',
    {},
    (page) => page.getByRole('button', { name: 'fine tuning' }).click(),
    { width: 960, height: 1000 },
  ],
  'narrow-sites': ['#sites', { sites: { ...SITES, ...WORST } }, null, { width: 400, height: 860 }],
  'narrow-look': [
    '#look',
    {},
    (page) => page.getByRole('button', { name: 'fine tuning' }).click(),
    { width: 400, height: 1400 },
  ],
  'narrow-general': [
    '#general',
    {},
    (page) => page.locator('.acts').getByRole('button', { name: 'reset' }).click(),
    { width: 400, height: 860 },
  ],
};

/** Runs in the page: keys as a user has them. Chrome gives a test profile none of these two. */
const withKeys = () => {
  chrome.commands.getAll = async () => [
    {
      name: 'toggle-global',
      description: 'Switch okdark on or off everywhere',
      shortcut: 'Alt+Shift+D',
    },
    { name: 'toggle-site', description: 'Switch this site on or off', shortcut: '' },
  ];
};

async function check(popup) {
  await popup.getByRole('button', { name: 'check' }).click();
  await popup.getByText('hard to read').waitFor();
}

async function shoot(folder, minimumFont) {
  const kit = await launchUi({ scale: 2, minimumFont, colorScheme: 'light' });
  fs.mkdirSync(folder, { recursive: true });
  try {
    for (const [name, [url, settings, status, act, stays, ground]] of Object.entries(POPUPS)) {
      if (!`popup-${name}`.includes(only)) continue;
      await kit.settings({ ...BASE, ...settings });
      const { page, tab } = await kit.site(url, ground);
      const audit = { samples: 212, below3: 4, worse: 1 };
      if (status) await kit.engine(tab, { status, audit, stays });
      const popup = await kit.popup(tab);
      await popup.waitForTimeout(stays || (!status && url.startsWith('https')) ? 2000 : 150);
      await act?.(popup);
      await popup.waitForTimeout(350);
      await popup.locator('.popup').screenshot({ path: path.join(folder, `popup-${name}.png`) });
      await popup.close();
      await page.close();
    }
    for (const [name, [hash, settings, act, size]] of Object.entries(OPTIONS)) {
      if (!`options-${name}`.includes(only)) continue;
      await kit.settings({ ...BASE, ...settings });
      const page = await kit.options(hash, size, withKeys);
      await page.waitForTimeout(150);
      await act?.(page);
      await page.mouse.move(2, 2);
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(folder, `options-${name}.png`) });
      await page.close();
    }
  } finally {
    await kit.close();
  }
}

await shoot(out, 0);
await shoot(path.join(out, 'minimum-font-14'), 14);
console.log(`pictures in ${out}`);
