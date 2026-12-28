// Control experiments: every metric of the harness must be able to fail (docs/milestones/M0-foundation.md, task 9).
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { capture } from '../../harness/capture.mjs';
import { metricsOf } from '../../harness/evaluate.mjs';
import { loadFixtures } from '../../harness/expect.mjs';
import { launchBrowser, loadArgs } from '../../harness/extension.mjs';
import { applyIsolated, watchSheets } from '../../harness/reference.mjs';
import { startServers } from '../../harness/server.mjs';
import { openVariant } from '../../harness/variants.mjs';

const LATE_DARK = path.join(import.meta.dirname, 'controls/late-dark');

let servers;
const shots = new Map();

const fixture = (id, more = {}) => ({ ...loadFixtures([id], 'M9')[0], ...more });
const early = (id) => {
  const { url } = fixture(id);
  return fixture(id, { url: `${url}${url.includes('?') ? '&' : '?'}early` });
};
const scored = (id, shot) =>
  metricsOf(fixture(id), shots.get(`${shot} ${id}`), shots.get(`none ${id}`));

async function take(browser, name, fixtures) {
  try {
    for (const one of fixtures) {
      const flash = name !== 'flag';
      shots.set(`${name} ${one.id}`, await capture(browser, one, servers.a, { flash }));
    }
  } finally {
    await browser.close();
  }
}

test.beforeAll(async () => {
  test.setTimeout(90_000);
  servers = await startServers();
  const control = async () => ({
    ...(await launchBrowser({ args: loadArgs(LATE_DARK) })),
    variant: 'control',
    computed: true,
    engine: true,
  });
  await take(
    await openVariant('none'),
    'none',
    ['F01', 'F10', 'F11', 'F51'].map((id) => fixture(id)),
  );
  await take(await openVariant('flag'), 'flag', [fixture('F01')]);
  await take(await control(), 'late', [fixture('F51'), fixture('F11')]);
  await take(await control(), 'early', [early('F51')]);
});
test.afterAll(async () => {
  await servers.close();
  const light = (shot) => {
    const { frames } = scored('F51', shot).details;
    return `${frames.filter((share) => share > 0.2).length} of ${frames.length}`;
  };
  console.log(`light frames of F51: ${light('late')} when late, ${light('early')} when in time`);
});

test('a page that turns dark 300 ms after load has light frames, one that is dark in time has none', () => {
  expect(scored('F51', 'late').metrics.flashFrames).toBeGreaterThan(0);
  expect(scored('F51', 'early').metrics.flashFrames).toBe(0);
  expect(scored('F51', 'early').details.frames.length).toBeGreaterThan(1);
});

test('the audit of F10 gives the numbers of docs/COLOR.md section 8', () => {
  const { samples, under45, under3 } = scored('F10', 'none').details;
  expect({ samples, under45, under3 }).toEqual({ samples: 69, under45: 15, under3: 5 });
});

test('the light share of F01 is high without an extension and low with the flag of Chrome', () => {
  expect(scored('F01', 'none').metrics.lightShare).toBeGreaterThan(0.9);
  expect(scored('F01', 'flag').metrics.lightShare).toBeLessThan(0.02);
});

test('dark text on a darkened page is seen by the audit and by the probes', () => {
  const { metrics } = scored('F51', 'late');
  expect(metrics.below3).toBeGreaterThan(20);
  expect(metrics.worse).toBeGreaterThan(20);
  expect(metrics.probes).toBeGreaterThan(0);
  expect(scored('F51', 'early').metrics).toMatchObject({ below3: 0, worse: 0 });
});

test('a style element left in the page is a difference in the DOM', () => {
  expect(scored('F51', 'late').metrics.domDiff).toBe(1);
  expect(scored('F51', 'late').details.domDiff.with).toContain('<style>');
  expect(scored('F51', 'early').metrics.domDiff).toBe(0);
});

test('an error in the isolated world of an extension is counted', () => {
  expect(scored('F51', 'late').details.errors).toEqual(['control: late']);
  expect(scored('F51', 'early').metrics.consoleErrors).toBe(0);
});

test('the counters come from the report of this document, not of an earlier one', () => {
  expect(scored('F51', 'late').metrics).toMatchObject({
    failed: 1,
    lost: 2,
    unscoped: 3,
    unclosed: 4,
  });
});

test('a changed dark page is not identical', () => {
  expect(scored('F11', 'late').metrics.identity).toBeGreaterThan(0.1);
});

/** What a page can read of the mirrors in its document, and what the engine was given for it. */
async function tunedMirrors(browser, url, visit = async () => {}) {
  const page = await browser.context.newPage();
  await page.goto(url, { waitUntil: 'load' });
  await visit(page);
  const sheets = watchSheets(page);
  await page.reload({ waitUntil: 'load' });
  const seen = await sheets();
  const { blocked } = await applyIsolated(page, seen);
  const mirrors = await page.evaluate(() =>
    document.adoptedStyleSheets
      .flatMap((sheet) => [...sheet.cssRules])
      .map((rule) => rule.cssText)
      .join(' '),
  );
  return { mirrors, blocked, texts: seen.map(({ css }) => css).join(' ') };
}

test('a page can read the mirrors, so the engine of pnpm tune gets no text that the page cannot read', async () => {
  const own = await startServers({ root: path.join(LATE_DARK, '..'), ports: [0, 0] });
  // workers are allowed here on purpose, pnpm tune blocks them
  const browser = await openVariant('none');
  try {
    const origins = await tunedMirrors(browser, `${servers.a}/F49-cross-origin-css/`);
    expect(origins.blocked).toBe(5);
    expect(origins.mirrors).toContain('.price');
    expect(origins.mirrors).not.toMatch(/\.(?:hero|card|quote|ship)\b/);

    // the worker of this page answers swapped.css with a sheet of the other origin
    const worker = await tunedMirrors(browser, `${own.a}/opaque/?other=${own.b}`, (page) =>
      page.evaluate(() => navigator.serviceWorker.ready.then(() => {})),
    );
    expect(worker.texts).toContain('#a1b2c3');
    expect(worker.blocked).toBe(1);
    expect(worker.mirrors).toContain('.own');
    expect(worker.mirrors).not.toContain('.secret');
  } finally {
    await browser.close();
    await own.close();
  }
});
