// Loads one page in one browser and brings back everything the metrics need.
import os from 'node:os';
import { distance } from './colour.mjs';
import { LIGHT_FRAME } from './config.mjs';
import { measureFrame, settled } from './page.mjs';
import { decode, extremes, lightShare, pixelAt } from './pixels.mjs';
import { readProbe } from './probe.mjs';

const PATIENCE = 8000;
// the engine writes its report 250 ms after its last work
const REPORT_DELAY = 300;
// neither light nor dark, so a frame of the page before the navigation never counts
const START = '<title>start</title><style>html{background:rgb(91, 60, 196)}</style>';
const START_COLOUR = [91, 60, 196, 1];

/** Errors of the page and of the extension's isolated world, which Playwright does not report. */
async function watchErrors(page, cdp) {
  const errors = [];
  const add = (text) => {
    const line = String(text).split('\n')[0].slice(0, 300);
    if (!errors.includes(line)) errors.push(line);
  };
  page.on('console', (message) => message.type() === 'error' && add(message.text()));
  page.on('pageerror', (error) => add(`${error.name}: ${error.message}`));
  const isolated = new Set();
  cdp.on('Runtime.executionContextCreated', ({ context }) => {
    if (context.auxData?.type === 'isolated') isolated.add(context.id);
  });
  cdp.on('Runtime.consoleAPICalled', ({ type, args, executionContextId }) => {
    if (type === 'error' && isolated.has(executionContextId)) {
      add(args.map((arg) => arg.value ?? arg.description ?? arg.type).join(' '));
    }
  });
  cdp.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => {
    add(d.exception?.description ?? d.text);
  });
  await cdp.send('Runtime.enable');
  return errors;
}

/** From here on every painted frame counts. The page shows START when this returns. */
async function recordFrames(page, cdp) {
  await page.setContent(START);
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  const frames = [];
  const times = [];
  cdp.on('Page.screencastFrame', ({ data, sessionId, metadata }) => {
    frames.push(Buffer.from(data, 'base64'));
    times.push(metadata.timestamp * 1000);
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'png', maxWidth: 450, maxHeight: 450 });
  /**
   * The light share of each frame since a time, and the lightest one as PNG when it counts as light.
   * What the browser painted before the engine was started nobody can prevent: an empty white page.
   */
  return async (since = 0) => {
    await cdp.send('Page.stopScreencast');
    const pictures = frames.map(decode);
    // the browser can still send the blank tab that was there before the start page
    const first = pictures.findIndex(
      (picture) => distance(pixelAt(picture, picture, [0.5, 0.5]).colours[0], START_COLOUR) < 9,
    );
    const counted = frames.map((_, i) => i).filter((i) => i >= first && times[i] >= since);
    const shares = counted.map((i) => lightShare(pictures[i]));
    const most = Math.max(...shares);
    const lightest = most > LIGHT_FRAME ? frames[counted[shares.indexOf(most)]] : null;
    return { shares, lightest };
  };
}

/** Has the engine looked at the pictures of the page, or will it never do so? */
function hasPictures({ status, marks, work }) {
  const { mode, native, chromeFlag, gaveUp } = status;
  if (mode !== 'smart' || native || chromeFlag || gaveUp) return true;
  return marks.images !== undefined && !work.open;
}

/** Waits until the engine has nothing pending and its report stands still for longer than it takes to write one. */
export async function engineSettled(page) {
  const end = Date.now() + PATIENCE;
  let last = '';
  let since = Date.now();
  for (;;) {
    const probe = await readProbe(page);
    const text = JSON.stringify(probe);
    const isDone = probe && !probe.status.counts.pending && hasPictures(probe);
    if (text !== last) since = Date.now();
    else if (isDone && Date.now() - since > REPORT_DELAY) return probe;
    if (Date.now() > end) return probe;
    last = text;
    await page.waitForTimeout(60);
  }
}

/** Which share of the time that scripts took the processor was theirs: other programs had the rest. */
export async function watchProcessor(context, page, emulated = {}) {
  const sessions = [];
  for (const timeDomain of ['threadTicks', 'timeTicks']) {
    const session = await context.newCDPSession(page);
    await session.send('Emulation.setEmulatedMedia', emulated);
    await session.send('Performance.enable', { timeDomain });
    sessions.push(session);
  }
  const scripts = async (session) => {
    const { metrics } = await session.send('Performance.getMetrics');
    return metrics.find(({ name }) => name === 'ScriptDuration').value;
  };
  return async () => {
    const [processor, clock] = await Promise.all(sessions.map(scripts));
    return clock > 0 ? Math.min(1, processor / clock) : 1;
  };
}

/** Then even the time on the processor is up to 3 times that of a quiet machine. */
const isBusy = () => os.loadavg()[0] > os.availableParallelism() / 2;

// letters gone, everything else as it was. An inspector sheet is no node of the page and no CSP stops it.
const NO_LETTERS = `*, *::before, *::after { -webkit-text-fill-color: transparent !important;
  text-decoration-color: transparent !important; text-shadow: none !important; transition: none !important; }`;

/** A second screenshot without letters: what is light in it is a surface, a line or an icon. */
export async function screenshotWithoutText(cdp) {
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { frameTree } = await cdp.send('Page.getFrameTree');
  const { styleSheetId } = await cdp.send('CSS.createStyleSheet', { frameId: frameTree.frame.id });
  await cdp.send('CSS.setStyleSheetText', { styleSheetId, text: NO_LETTERS });
  return screenshot(cdp);
}

const screenshot = async (cdp) =>
  Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64');

/** Probes on painted colours are read from the screenshot, in the main frame. */
function fillPixels(probes, readings, png) {
  const picture = probes.some(({ prop }) => prop?.startsWith('pixel')) && decode(png);
  probes.forEach(({ prop, point }, i) => {
    for (const side of readings[i]?.sides ?? []) {
      if (prop === 'pixel') Object.assign(side, pixelAt(picture, side.box, point));
      if (prop === 'pixels') Object.assign(side, extremes(picture, side.box));
    }
  });
  return readings;
}

const sum = (list) => {
  const out = {};
  for (const counts of list) {
    for (const [key, value] of Object.entries(counts)) out[key] = (out[key] ?? 0) + value;
  }
  return out;
};

/** How long a page has to stay open until the engine has stored what it has written for its sheets. */
const STAY = 2500;
const TABS = 8;

/** Visits all fixtures once, so that the next visit finds what the engine has stored. */
export async function visitAll(browser, fixtures, origin) {
  for (let i = 0; i < fixtures.length; i += TABS) {
    const visit = async ({ url, viewport, scheme }) => {
      const page = await browser.context.newPage();
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(new URL(url, origin).href, { waitUntil: 'load', timeout: 20000 });
      await page.waitForTimeout(STAY);
      await page.close();
    };
    await Promise.all(fixtures.slice(i, i + TABS).map(visit));
  }
}

/**
 * browser: from openVariant(). flash: also record the painted frames of the load.
 * Returns { png, bare, frames, lightest, samples, readings, masks, html, height, errors, engine, computed, as, problem }.
 */
export async function capture(browser, fixture, origin, { flash = false } = {}) {
  const page = await browser.context.newPage();
  try {
    await page.setViewportSize(fixture.viewport);
    const { scheme, media = '' } = fixture;
    await page.emulateMedia({ colorScheme: scheme, media: media || null });
    const cdp = await browser.context.newCDPSession(page);
    // another session forgets the emulation of the first one on navigation, so each is told
    const features = [{ name: 'prefers-color-scheme', value: scheme }];
    await cdp.send('Emulation.setEmulatedMedia', { media, features });
    const errors = await watchErrors(page, cdp);
    await browser.beforeLoad?.(page);
    const share = browser.engine
      ? await watchProcessor(browser.context, page, { media, features })
      : null;
    const stop = flash ? await recordFrames(page, cdp) : null;
    await page.goto(new URL(fixture.url, origin).href, { waitUntil: 'load', timeout: 20000 });
    if (flash) await page.waitForTimeout(fixture.record);
    if (browser.pause) await page.waitForTimeout(browser.pause);
    let problem = await page.evaluate(settled, PATIENCE);
    let engine = null;
    if (browser.engine && fixture.engine !== false) engine = await engineSettled(page);
    const born = await page.evaluate(() => performance.timeOrigin);
    const { shares: frames, lightest } = stop
      ? await stop(engine?.marks.start && born + engine.marks.start)
      : {};
    if (browser.afterLoad) engine = await browser.afterLoad(page);
    if (engine) problem ??= await page.evaluate(settled, PATIENCE);
    if (share && engine?.work) engine.work.ms *= await share();
    const png = await screenshot(cdp);
    const parts = [];
    for (const frame of page.frames()) {
      try {
        const part = await frame.evaluate(measureFrame, { probes: fixture.probes });
        const probe = browser.engine ? await readProbe(frame) : null;
        parts.push({ ...part, probe });
      } catch (error) {
        if (frame === page.mainFrame()) throw error;
      }
    }
    if (browser.engine && engine) {
      const probes = parts.map(({ probe }) => probe).filter(Boolean);
      engine = { ...engine.status, work: engine.work, marks: engine.marks, busy: isBusy() };
      engine.counts = sum(probes.map(({ status }) => status.counts));
      engine.documents = probes.length;
    }
    const seen = [...errors];
    return {
      png,
      bare: await screenshotWithoutText(cdp),
      frames,
      lightest,
      samples: parts.flatMap((part, i) =>
        part.samples.map((sample) =>
          // the boxes of a frame inside start at its own corner
          i ? { ...sample, key: `frame${i} ${sample.key}`, box: null } : sample,
        ),
      ),
      readings: fillPixels(
        fixture.probes,
        fixture.probes.map(
          (_, i) => parts.map(({ readings }) => readings[i]).find(Boolean) ?? null,
        ),
        png,
      ),
      masks: parts[0].masks,
      html: parts.flatMap(({ html }) => html),
      height: parts[0].height,
      errors: seen,
      engine,
      computed: browser.computed,
      as: browser.as,
      problem,
    };
  } finally {
    await page.close();
  }
}
