// Control experiments for pnpm bench: an engine that breaks every budget, and every bench has to notice it.
// pnpm test:bench. It needs both builds: pnpm bench makes them, also with --only=size.
import { expect, test } from '@playwright/test';
import { bench } from '../../harness/bench.mjs';
import { copyOf } from '../../harness/bench/copy.mjs';
import { EXTENSION } from '../../harness/extension.mjs';
import { RELEASE } from '../../harness/size.mjs';

/** Runs before the engine, in its world. */
const DEFECTS = `{
  const busy = (ms) => { for (const end = performance.now() + ms; performance.now() < end; ); };
  // walk: 40 ms more for 1000 rules, or a multiple of that
  const selector = Object.getOwnPropertyDescriptor(CSSStyleRule.prototype, 'selectorText');
  let reads = 0;
  const get = function () {
    if (++reads % 25 === 0) busy(1);
    return selector.get.call(this);
  };
  Object.defineProperty(CSSStyleRule.prototype, 'selectorText', { ...selector, get });
  // cached: 20 ms more for each mirror, and recalc: 400 more rules for each element.
  // Short texts are questions of the output gate to the parser, and there are thousands of them
  const { replaceSync } = CSSStyleSheet.prototype;
  CSSStyleSheet.prototype.replaceSync = function (css) {
    const isMirror = css.length > 5000;
    if (isMirror) busy(20);
    replaceSync.call(this, isMirror ? css + '* { outline-offset: 1px }'.repeat(400) : css);
  };
  // frame and dom
  addEventListener('load', () => {
    busy(60);
    document.body.dataset.theme = 'dark';
  });
  // idle
  setInterval(() => {}, 1000);
}
`;

/** Numbers of the engine that are made up: too much text, and a walk for everything that is written. */
const lie = (code) =>
  code
    .replace('mirrorChars:', 'mirrorChars:1e9+')
    .replace(/(\w+)\.renders\+\+/g, '$1.renders++,$1.walks++');

let rows;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  const copies = [
    copyOf(EXTENSION, 'engine.js', (code) => DEFECTS + lie(code)),
    copyOf(RELEASE, 'engine.js', (code) => DEFECTS + code),
    copyOf(RELEASE, 'hook.js', (code) => code + ' '.repeat(100)),
  ];
  const [broken, brokenRelease, large] = copies.map(({ folder }) => folder);
  try {
    const quick = { runs: 1, force: true, log: () => {} };
    const { rows: sizes } = await bench({ ...quick, only: ['size'], builds: { release: large } });
    const all = await bench({ ...quick, builds: { test: broken, release: brokenRelease } });
    rows = [...sizes, ...all.rows.filter((one) => one.bench !== 'size')];
  } finally {
    for (const { remove } of copies) remove();
  }
});

test('every bench notices an engine that breaks its budget', () => {
  const judged = rows.filter(({ budget }) => budget !== undefined);
  const named = (list) => list.map((one) => `${one.bench}: ${one.what}`);
  expect(named(judged.filter(({ ok }) => ok))).toEqual([]);
  // no number at all is a miss too, but it would prove nothing
  expect(named(judged.filter(({ value }) => !Number.isFinite(value)))).toEqual([]);
  expect(new Set(judged.map((one) => one.bench))).toEqual(
    new Set(['size', 'mirror', 'idle', 'dom', 'params', 'walk', 'cached', 'recalc', 'frame']),
  );
});

test('the times are those of the engine', () => {
  const lowest = (name) =>
    Math.min(...rows.filter((one) => one.bench === name).map(({ value }) => value));
  // a bit less than what was added: another program can have had the processor
  expect(lowest('walk')).toBeGreaterThan(36);
  expect(lowest('frame')).toBeGreaterThan(54);
});
