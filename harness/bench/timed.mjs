// The benches that take the time: not in the minutes 50 to 59 (docs/PITFALLS.md P28).
import { BUDGETS } from '../config.mjs';
import { median, row } from './judge.mjs';
import { reportOf, STAY, stay, visit, withPage } from './lab.mjs';
import { INLINE, KINDS, pathOf } from './pages.mjs';
import { parseTime, ratiosOf } from './source.mjs';
import { longestOf, recalcsOf, record, tasksOf } from './trace.mjs';

/** Each round measures everything once: what is compared has met the same busy moments (P53). */
async function rounds(runs, names, measure) {
  const results = new Map(names.map((name) => [name, []]));
  for (let run = 0; run < runs; run++) {
    for (const name of names) results.get(name).push(await measure(name, run));
  }
  return results;
}

const ms = (values) => `${median(values).toFixed(1)} ms`;

/** The first walk of a style sheet. */
async function walk(lab, runs) {
  const results = await rounds(runs, ['F54', ...KINDS], async (name) => {
    const { work, share } = await visit(lab, lab.origin() + pathOf(name));
    return { took: work.walkMs * share, rules: work.rules };
  });
  return [...results].map(([name, list]) =>
    row(
      name,
      list.map(({ took, rules }) => (took / rules) * 1000),
      {
        unit: 'ms',
        budget: BUDGETS.walk,
        note: `per 1000 rules, ${ms(list.map(({ took }) => took))} for ${list[0].rules}`,
      },
    ),
  );
}

/**
 * A later visit: the mirrors are written from what was kept, against the parse of the page's own sheets. A small sheet
 * is walked before the worker has answered. Its mirror is written all the same, and that is what is timed.
 */
async function cached(lab, runs) {
  const pages = ['F03', 'F04', 'F05/v3', 'F05/v4', 'F54'];
  const urls = new Map([...pages, ...KINDS].map((name) => [name, lab.origin() + pathOf(name)]));
  await Promise.all([...urls.values()].map((url) => stay(lab, url)));
  const results = await rounds(runs, [...urls.keys()], async (name) => {
    const report = await visit(lab, urls.get(name));
    const { work, linked, inline, share } = report;
    const texts = [...linked, ...inline];
    const parsed = await parseTime(lab.context, texts);
    return {
      ratio: ratiosOf(report, texts, parsed).time,
      isRecalled: work.recalls > 0,
      drawn: work.drawMs * share,
      parsed,
      // a short <style> is not kept, it is walked each time
      walks: work.walks - inline.length,
      walked: work.walkMs * share,
    };
  });
  const rows = [...results].map(([name, list]) =>
    row(
      name,
      list.map(({ ratio }) => ratio),
      {
        unit: 'times',
        // a sheet of one kind is no page
        budget: pages.includes(name) ? BUDGETS.cached : undefined,
        note: [
          `${ms(list.map(({ drawn }) => drawn))} against ${ms(list.map(({ parsed }) => parsed))} of parsing`,
          `recalled in ${list.filter(({ isRecalled }) => isRecalled).length} of ${list.length} visits`,
        ].join(', '),
      },
    ),
  );
  const huge = results.get('F54');
  const walks = row(
    'F54, walks',
    huge.map((one) => one.walks),
    { budget: 0, note: `of its style sheet, ${ms(huge.map(({ walked }) => walked))}` },
  );
  return [...rows, walks];
}

const TOGGLES = 30;
/** The style of every element computed anew, with us and without. */
async function recalc(lab, runs) {
  const measure = (name, where) =>
    withPage(lab, async (page) => {
      await page.goto(lab.origin(where) + pathOf(name), { waitUntil: 'load' });
      if (where === 'on') await reportOf(page);
      const stop = await record(await lab.context.newCDPSession(page));
      const elements = await page.evaluate((count) => {
        const main = document.querySelector('main');
        for (let i = 0; i < count; i++) {
          main.classList.toggle('again');
          void getComputedStyle(main.lastElementChild).outlineOffset;
        }
        return main.querySelectorAll('*').length;
      }, TOGGLES);
      const times = recalcsOf(await stop(), elements);
      if (times.length < TOGGLES) throw new Error(`${times.length} of ${TOGGLES} recalculations`);
      // the pass that was disturbed least: their median follows the load of the machine
      return Math.min(...times);
    });
  const results = await rounds(runs, ['crowd', ...KINDS], async (name, run) => {
    const times = {};
    // each of them goes first in turn
    const order = run % 2 ? ['on', 'off'] : ['off', 'on'];
    for (const where of order) times[where] = await measure(name, where);
    return times;
  });
  return [...results].map(([name, list]) =>
    row(
      name === 'crowd' ? 'F54, 5000 elements' : name,
      list.map(({ on, off }) => on / off),
      {
        unit: 'times',
        budget: BUDGETS.recalc,
        note: `${ms(list.map(({ on }) => on))} against ${ms(list.map(({ off }) => off))} of the page alone`,
      },
    ),
  );
}

const nextFrame = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)));

/** The longest time without a break that a page is held up by the engine, and by the style and layout after it. */
async function frame(lab, runs) {
  const isOurs = (url) => url.startsWith(`chrome-extension://${lab.id}/`);
  const longest = (url, act) =>
    withPage(lab, async (page) => {
      const stop = await record(await lab.context.newCDPSession(page));
      await page.goto(url, { waitUntil: 'load' });
      await act(page);
      // a task that has not ended yet is missing in a trace, and that can be the longest one
      await page.evaluate(nextFrame);
      return longestOf(tasksOf(await stop(), isOurs));
    });
  const show = async (page) => {
    await page.waitForTimeout(500);
    await page.evaluate((count) => window.fill(count), INLINE);
    await page.waitForTimeout(500);
  };
  const cases = new Map([
    ['F54, first visit', [pathOf('F54'), (page) => page.waitForTimeout(STAY)]],
    ['F54, next visit', [pathOf('F54'), (page) => page.waitForTimeout(STAY / 2)]],
    [`${INLINE} new inline colours`, [pathOf('inline'), show]],
    ['F55, animated', [pathOf('F55'), (page) => page.waitForFunction(() => window.__ready)]],
  ]);
  const alone = new Map();
  for (const [name, [path, act]] of cases) {
    alone.set(name, await longest(lab.origin('off') + path, act));
  }
  // the next visit of a round is to the host of its first one
  let host;
  const results = await rounds(runs, [...cases.keys()], (name) => {
    if (!name.endsWith('next visit')) host = lab.origin();
    const [path, act] = cases.get(name);
    return longest(host + path, act);
  });
  return [...results].map(([name, list]) => {
    const [script, style] = ['script', 'style'].map((part) => ms(list.map((one) => one[part])));
    return row(
      name,
      list.map((one) => one.ms),
      {
        unit: 'ms',
        budget: BUDGETS.frame,
        note: `script ${script}, style and layout ${style}. The page alone: ${ms([alone.get(name).ms])}`,
      },
    );
  });
}

export const TIMED = {
  walk: { build: 'test', run: walk },
  cached: { build: 'test', run: cached },
  recalc: { build: 'test', run: recalc },
  frame: { build: 'release', run: frame },
};
