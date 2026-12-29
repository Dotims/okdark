// The benches that count: no clock is in them, so a busy machine changes nothing.
import { BUDGETS } from '../config.mjs';
import { sizesOf } from '../size.mjs';
import { row } from './judge.mjs';
import { reportOf, visit, withPage } from './lab.mjs';
import { KINDS, pathOf } from './pages.mjs';
import { ratiosOf, sizeOf } from './source.mjs';
import { callbacksOf, processesOf, record } from './trace.mjs';

const kb = (count) => `${Math.round(count / 1024)} KB`;

/** The scripts that run in every page. */
const size = ({ release }) =>
  sizesOf(release).map(({ file, limit, bytes, zipped }) =>
    row(file, [bytes ?? NaN], { unit: 'bytes', budget: limit, note: `${zipped} gzipped` }),
  );

/** The text of all mirrors of a page against that of its own style sheets. */
async function mirror(lab) {
  const measure = async (what, budget) => {
    const report = await visit(lab, lab.origin() + pathOf(what));
    const texts = [...report.linked, ...report.inline];
    const note = `${kb(report.status.counts.mirrorChars)} against ${kb(sizeOf(texts))}`;
    return row(what, [ratiosOf(report, texts).text], { unit: 'times', budget, note });
  };
  return Promise.all([
    ...['F03', 'F04', 'F05/v3', 'F05/v4', 'F54'].map((id) => measure(id, BUDGETS.mirror)),
    // a sheet of one kind is no page
    ...KINDS.map((kind) => measure(kind)),
  ]);
}

const QUIET = 5000;
/** Everything that the engine does once after a page has loaded is done by then. */
const SETTLED = 9000;
/** Pages that do nothing, or nothing any more: sheets, drawings, shadow roots, inserted rules, inline styles, pictures. */
const IDLE = ['F01', 'F04', 'F26/icons', 'F42', 'F47', 'F54', 'F55', 'F62'];

/** How often the engine is called on a page where nothing happens. */
async function idle(lab) {
  const session = await lab.context.browser().newBrowserCDPSession();
  const stop = await record(session);
  const origins = new Map(IDLE.map((id) => [id, lab.origin()]));
  const pages = [];
  for (const id of IDLE) {
    // each in a window of its own: a tab behind another one gets a frame only once in a second
    const opened = lab.context.waitForEvent('page');
    await session.send('Target.createTarget', { url: 'about:blank', newWindow: true });
    const page = await opened;
    pages.push(page);
    await page.goto(origins.get(id) + pathOf(id), { waitUntil: 'load' });
  }
  await new Promise((resolve) => setTimeout(resolve, SETTLED + QUIET));
  const events = await stop();
  await Promise.all(pages.map((page) => page.close()));
  const end = events.reduce((last, { ts }) => Math.max(last, ts), 0) / 1000;
  const [callbacks, processes] = [callbacksOf(events), processesOf(events)];
  return IDLE.map((id) => {
    const own = callbacks.filter(({ pid }) => pid === processes.get(new URL(origins.get(id)).host));
    const late = own.filter(({ at }) => at > end - QUIET);
    // a page without a single callback was not recorded: its scripts have started at least once
    const count = own.length ? late.length : NaN;
    const names = [
      ...new Set(late.map(({ name, url }) => `${name} ${url.split('/').at(-1)}`.trim())),
    ];
    const last = ((own.at(-1)?.at - own[0]?.at) / 1000).toFixed(1);
    const note = names.join(', ') || `callbacks in 5 s, the last one was ${last} s after the first`;
    return row(id, [count], { budget: BUDGETS.idle, note });
  });
}

/** Runs in the page: notes everything that changes in the document from now on. */
function watch() {
  window.changes = [];
  const note = ({ type, target, attributeName }) =>
    window.changes.push(`${type} of ${target.nodeName} ${attributeName ?? ''}`.trim());
  new MutationObserver((records) => records.forEach(note)).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
}

/** What is written into the document of a page once it is parsed, while `act` runs, and its markup after that. */
const watched = (lab, url, act = () => {}) =>
  withPage(lab, async (page) => {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.evaluate(watch);
    await page.waitForLoadState('load');
    await act(page);
    const read = () => [window.changes, document.documentElement.outerHTML];
    const [changes, markup] = await page.evaluate(read);
    return { changes, markup };
  });

/** The report of the engine and the colour of the page, before the colour parameters change and after. */
async function repaint(lab, page) {
  const colourOf = () => getComputedStyle(document.body).backgroundColor;
  const look = async (isDone) => {
    const { work } = await reportOf(page, isDone);
    return { work, colour: await page.evaluate(colourOf) };
  };
  const before = await look();
  await lab.changeSettings({ preset: 'soft' });
  const after = await look(({ work }) => work.renders > before.work.renders);
  await lab.changeSettings({ preset: 'default' });
  return { before, after };
}

/** Everything that the engine writes into the document of a page, also when the parameters change. */
async function dom(lab) {
  const rows = [];
  for (const id of ['F04', 'F26/icons', 'F41', 'F54']) {
    const alone = await watched(lab, lab.origin('off') + pathOf(id));
    const { changes, markup } = await watched(lab, lab.origin() + pathOf(id), (page) =>
      repaint(lab, page),
    );
    if (markup !== alone.markup) changes.push('other markup than that of the page alone');
    const note = changes[0] ?? 'the markup is that of the page alone';
    rows.push(row(id, [changes.length], { budget: BUDGETS.dom, note }));
  }
  return rows;
}

/** A change of the colour parameters writes every mirror anew and walks no style sheet. */
async function params(lab) {
  const { before, after } = await withPage(lab, async (page) => {
    await page.goto(lab.origin() + pathOf('F54'), { waitUntil: 'load' });
    return repaint(lab, page);
  });
  const [walks, renders] = ['walks', 'renders'].map((name) => after.work[name] - before.work[name]);
  const isDone = before.colour !== after.colour;
  const note = isDone
    ? `walks, for ${renders} mirrors that were written anew`
    : `the page has kept its colour ${after.colour}`;
  return [row('F54', [isDone ? walks : NaN], { budget: 0, note })];
}

export const COUNTED = {
  size: { build: null, run: size },
  mirror: { build: 'test', run: mirror },
  idle: { build: 'release', run: idle },
  dom: { build: 'test', run: dom },
  params: { build: 'test', run: params },
};
