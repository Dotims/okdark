import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { engineSettled } from '../../harness/capture.mjs';
import { launchWithExtension } from '../../harness/extension.mjs';
import { startServers } from '../../harness/server.mjs';
import { literalOut, PRESETS } from '../../src/core/color/roles.ts';

// Pages that are dark by themselves (docs/RUNTIME.md section 10), next to light ones on one site.

declare const chrome: typeof import('wxt/browser').browser;

const [WHITE, NIGHT] = ['rgb(255, 255, 255)', 'rgb(16, 18, 27)'];
const DARK = literalOut('#fff', 'bg', PRESETS.default)!;
const page = (sheet: string) =>
  `<!doctype html><title>t</title><link rel="stylesheet" href="${sheet}"><h1>Title</h1><p>Text</p>`;
/** A light ground, and on it a dark part that fills the window but for its edges. */
const framed = (rules: string) =>
  `<!doctype html><title>t</title><style>body { margin: 0; background: #fff } ${rules}
  div { margin: 8px; height: 110vh; background: ${NIGHT}; color: #eee }</style><div>Text</div>`;
const FILES = {
  'light.html': page('light.css'),
  'dark.html': page('dark.css'),
  'framed.html': framed(':root { color-scheme: dark } body { color: #eee }'),
  'hero.html': framed('body { color: #eee }'),
  'hero-ink.html': framed(':root { color-scheme: dark } body { color: #222 }'),
  'hero-half.html': framed(':root { color-scheme: dark } body { color: #eee } div { width: 50% }'),
  'light.css': 'body { background: #fff; color: #222 }',
  'dark.css':
    'body { background: rgb(16, 18, 27); color: #eee } .day body { background: #fff; color: #222 }',
};

let root: string;
let servers: Awaited<ReturnType<typeof startServers>>;
let ext: Awaited<ReturnType<typeof launchWithExtension>>;

test.beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-native-'));
  for (const [name, text] of Object.entries(FILES)) fs.writeFileSync(path.join(root, name), text);
  servers = await startServers({ root, ports: [0, 0] });
  const args = ['--host-resolver-rules=MAP *.test 127.0.0.1'];
  ext = await launchWithExtension({ args: args as never[] });
});

test.afterAll(async () => {
  await ext?.close();
  await servers?.close();
  fs.rmSync(root, { recursive: true, force: true });
});

const ground = (page: Page) => () =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const known = (host: string) => () =>
  ext.worker.evaluate(async (host) => {
    const { verdicts } = await chrome.storage.local.get('verdicts');
    return (verdicts as Record<string, { v: string }> | undefined)?.[host]?.v;
  }, host);

test('light and dark pages of one site, one after the other', async () => {
  const page = await ext.context.newPage();
  const visit = async (file: string) => {
    await page.goto(`http://both.test:${new URL(servers.a!).port}/${file}.html`);
    await engineSettled(page);
  };
  for (const _ of [1, 2]) {
    await visit('light');
    await expect.poll(ground(page)).toBe(DARK);
    await visit('dark');
    await expect.poll(known('both.test')).toBe('dark');
    expect(await ground(page)()).toBe(NIGHT);
    // the site is known as dark now, and this page of it is not
    await visit('light');
    await expect.poll(ground(page)).toBe(DARK);
    await expect.poll(known('both.test')).not.toBe('dark');
  }
  await page.close();
});

test('a dark page with a light edge around it, and light pages that begin with a dark part', async () => {
  const page = await ext.context.newPage();
  for (const name of ['framed', 'hero', 'hero-ink', 'hero-half']) {
    await page.goto(`http://${name}.test:${new URL(servers.a!).port}/${name}.html`);
    await engineSettled(page);
    const isDark = name === 'framed';
    await expect.poll(known(`${name}.test`), name).toBe(isDark ? 'dark' : undefined);
    expect(await ground(page)(), name).toBe(isDark ? WHITE : DARK);
  }
  await page.close();
});

test('a dark page that turns light, and dark again', async () => {
  const page = await ext.context.newPage();
  await page.goto(`http://turns.test:${new URL(servers.a!).port}/dark.html`);
  await expect.poll(known('turns.test')).toBe('dark');
  const day = (isDay: boolean) =>
    page.evaluate((isDay) => document.documentElement.classList.toggle('day', isDay), isDay);
  for (const _ of [1, 2]) {
    await day(true);
    await expect.poll(ground(page)).toBe(DARK);
    await day(false);
    await expect.poll(ground(page)).toBe(NIGHT);
  }
  expect(await ground(page)()).not.toBe(WHITE);
  await page.close();
});
