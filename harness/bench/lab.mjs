/* global chrome */
// One browser for a bench, with a build of the extension in it and with two kinds of hosts. Under on.test the
// extension runs. Under off.test it is switched off in its settings, so not even its scripts are registered there:
// that is the page alone, in the same browser and in the same minute. A new host is a new origin, of which the
// extension has kept nothing, and it gets a process of its own.
import { watchProcessor } from '../capture.mjs';
import { readProbe } from '../probe.mjs';
import { startServers } from '../server.mjs';
import { openVariant } from '../variants.mjs';
import { PAGES } from './pages.mjs';
import { watchTexts } from './source.mjs';

const VIEWPORT = { width: 1280, height: 900 };
const PATIENCE = 20_000;

/** Runs in the worker of the extension. */
const change = (more) =>
  chrome.storage.local
    .get('settings')
    .then(({ settings }) => chrome.storage.local.set({ settings: { ...settings, ...more } }));
const isRegistered = async () => {
  const scripts = await chrome.scripting.getRegisteredContentScripts();
  return scripts.length > 0 && scripts.every(({ excludeMatches }) => excludeMatches?.length);
};

export async function openLab(extension) {
  const servers = await startServers({ ports: [0, 0], pages: PAGES });
  const args = ['--host-resolver-rules=MAP *.test 127.0.0.1'];
  const browser = await openVariant('okdark', { extension, args }).catch(async (error) => {
    await servers.close();
    throw error;
  });
  const { port } = new URL(servers.a);
  let hosts = 0;
  const lab = {
    ...browser,
    changeSettings: (more) => browser.worker.evaluate(change, more),
    /** An origin that nobody has visited. */
    origin: (kind = 'on') => `http://h${++hosts}.${kind}.test:${port}`,
    close: () => Promise.all([browser.close(), servers.close()]),
  };
  await lab.changeSettings({ sites: { 'off.test': { mode: 'off' } } });
  const end = Date.now() + PATIENCE;
  while (!(await browser.worker.evaluate(isRegistered))) {
    if (Date.now() > end) throw new Error('the site list did not get to the browser');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return lab;
}

/** A new tab for as long as `use` runs. */
export async function withPage(lab, use) {
  const page = await lab.context.newPage();
  try {
    await page.setViewportSize(VIEWPORT);
    return await use(page);
  } finally {
    await page.close();
  }
}

/** The report of the engine as soon as every sheet is done. */
export async function reportOf(page, isDone = () => true) {
  const end = Date.now() + PATIENCE;
  while (Date.now() < end) {
    const probe = await readProbe(page);
    const { rules, pending } = probe?.status.counts ?? {};
    if (rules && !pending && isDone(probe)) return probe;
    await page.waitForTimeout(40);
  }
  throw new Error(`no report of the engine for ${new URL(page.url()).pathname}`);
}

/** How long a page has to stay open until the engine has kept what it has written for its sheets. */
export const STAY = 2500;
export const stay = (lab, url) =>
  withPage(lab, async (page) => {
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(STAY);
  });

/**
 * One visit: the report of the engine, the texts of the style sheets of the page, and the share of the clock in which
 * the scripts had the processor: a time by the clock times this is about the time on the processor.
 */
export const visit = (lab, url) =>
  withPage(lab, async (page) => {
    const share = await watchProcessor(lab.context, page);
    const texts = watchTexts(page);
    await page.goto(url, { waitUntil: 'load' });
    const report = await reportOf(page);
    return { ...report, ...(await texts()), share: await share() };
  });
