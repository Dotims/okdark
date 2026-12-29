import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bench } from '../../../harness/bench.mjs';
import { exitCode, isSlowTime, median, row, tableOf } from '../../../harness/bench/judge.mjs';
import { PAGES, pathOf } from '../../../harness/bench/pages.mjs';
import { filesOf, selfTimes } from '../../../harness/bench/profile.mjs';
import { ratiosOf } from '../../../harness/bench/source.mjs';
import {
  callbacksOf,
  longestOf,
  processesOf,
  recalcsOf,
  tasksOf,
} from '../../../harness/bench/trace.mjs';

describe('the judge', () => {
  it('takes the middle value, of an even number of them the mean of both', () => {
    expect(median([9, 1, 3])).toBe(3);
    expect(median([4, 1, 2, 100])).toBe(3);
    const list = [3, 1, 2];
    median(list);
    expect(list).toEqual([3, 1, 2]);
  });

  it('passes a value up to the budget and misses one above it', () => {
    expect(row('a', [15], { budget: 15 }).ok).toBe(true);
    expect(row('a', [15.01], { budget: 15 }).ok).toBe(false);
    expect(row('a', [1, 1, 16, 16, 16], { budget: 15 }).ok).toBe(false);
    expect(row('a', [0], { budget: 0 }).ok).toBe(true);
    expect(row('a', [1], { budget: 0 }).ok).toBe(false);
  });

  it('misses what was not measured, and does not judge what has no budget', () => {
    expect(row('a', [], { budget: 15 }).ok).toBe(false);
    expect(row('a', [NaN], { budget: 15 }).ok).toBe(false);
    for (const values of [
      [NaN, 1, 1],
      [1, NaN, 1],
      [1, 1, NaN],
    ]) {
      expect(row('a', values, { budget: 15 }).ok).toBe(false);
    }
    expect(row('a', [7]).ok).toBe(null);
  });

  it('ends with an error for a missed budget, and when nothing was measured', () => {
    const [pass, miss, report] = [
      row('a', [1], { budget: 2 }),
      row('b', [3], { budget: 2 }),
      row('c', [9]),
    ];
    expect(exitCode([pass, report])).toBe(0);
    expect(exitCode([pass, miss, report])).toBe(1);
    expect(exitCode([])).toBe(1);
  });

  it('knows the minutes in which the laptop is slow', () => {
    const at = (minute) => isSlowTime(new Date(2026, 0, 1, 12, minute));
    expect([0, 49, 50, 59].map(at)).toEqual([false, false, true, true]);
  });

  it('writes value, spread, budget and the verdict', () => {
    const rows = [
      { bench: 'size', ...row('engine.js', [98240], { unit: 'bytes', budget: 30720 }) },
      { bench: 'walk', ...row('F54', [12.34, 9, 14], { unit: 'ms', budget: 15, note: 'n' }) },
      { bench: 'mirror', ...row('nested', [3.561], { unit: 'times' }) },
      { bench: 'idle', ...row('F01', [], { budget: 0 }) },
    ];
    expect(tableOf(rows).slice(1)).toEqual([
      ['size', 'engine.js', '98 240 bytes', '', '30 720 bytes', 'MISS', ''],
      ['walk', 'F54', '12.3 ms', '9 to 14', '15 ms', 'pass', 'n'],
      ['mirror', 'nested', '3.56 times', '', '', '', ''],
      ['idle', 'F01', 'none', '', '0', 'MISS', ''],
    ]);
  });
});

describe('pnpm bench', () => {
  let release;
  beforeAll(() => (release = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-bench-'))));
  afterAll(() => fs.rmSync(release, { recursive: true }));

  const verdicts = async (options) => {
    const { rows } = await bench({ log: () => {}, ...options });
    return rows.map((one) => [one.bench, one.what, one.ok]);
  };

  it('times nothing in the minutes in which the laptop is slow, and that is no pass', async () => {
    const now = () => new Date(2026, 0, 1, 12, 55);
    expect(await verdicts({ only: ['walk', 'frame'], now })).toEqual([
      ['walk', 'not timed', false],
      ['frame', 'not timed', false],
    ]);
  });

  it('compares the sizes of the 2 scripts, and misses one that is not there', async () => {
    const sizes = () => verdicts({ only: ['size'], builds: { release } });
    fs.writeFileSync(path.join(release, 'engine.js'), ' '.repeat(30 * 1024));
    expect(await sizes()).toEqual([
      ['size', 'engine.js', true],
      ['size', 'hook.js', false],
    ]);
    fs.writeFileSync(path.join(release, 'engine.js'), ' '.repeat(30 * 1024 + 1));
    fs.writeFileSync(path.join(release, 'hook.js'), ' '.repeat(2 * 1024));
    expect(await sizes()).toEqual([
      ['size', 'engine.js', false],
      ['size', 'hook.js', true],
    ]);
  });
});

describe('the ratios of a page', () => {
  it('compare all mirrors with all style sheets of the page', () => {
    const report = { status: { counts: { mirrorChars: 30 } }, work: { drawMs: 8 }, share: 0.5 };
    expect(ratiosOf(report, ['a{}', 'b{}', '....'], 2)).toEqual({ text: 3, time: 2 });
  });

  it('are no numbers when the engine has not reported them', () => {
    const { text, time } = ratiosOf({ status: { counts: {} }, work: {}, share: 1 }, ['a{}'], 2);
    expect([text, time]).toEqual([NaN, NaN]);
  });
});

const OURS = 'chrome-extension://abc/engine.js';
const isOurs = (url) => url === OURS;
/** A complete event: times in µs, on the processor for `tdur`. */
const event = (name, ts, dur, more = {}) => ({
  ...{ ph: 'X', pid: 1, tid: 1, name, ts, dur, tdur: dur, args: {} },
  ...more,
});
const call = (url, ts, dur) => event('v8.callFunction', ts, dur, { args: { data: { url } } });

describe('a trace', () => {
  it('tells our script, the style it asks for and the work of the browser apart', () => {
    const [task] = tasksOf(
      [
        event('RunTask', 0, 100_000),
        event('EventDispatch', 0, 60_000),
        call(OURS, 1000, 50_000),
        event('UpdateLayoutTree', 10_000, 20_000),
        event('Layout', 40_000, 5000),
        call('https://a.test/app.js', 52_000, 6000),
        event('UpdateLayoutTree', 70_000, 9000),
      ],
      isOurs,
    );
    expect(task).toMatchObject({ dur: 100, ours: 25, asked: 25, page: 6, style: 9, other: 35 });
    expect(longestOf([task])).toEqual({ ms: 59, script: 25, style: 34 });
  });

  it('counts microtasks without a script around them as ours, and those of a page script as its own', () => {
    const microtasks = (ts, dur) => event('BlinkScheduler_PerformMicrotaskCheckpoint', ts, dur);
    const tasks = tasksOf(
      [
        event('RunTask', 0, 41_000),
        microtasks(500, 40_000),
        event('RunTask', 50_000, 30_000),
        call('https://a.test/app.js', 50_000, 30_000),
        microtasks(60_000, 15_000),
        call(OURS, 61_000, 3000),
      ],
      isOurs,
    );
    expect(tasks.map(({ ours, page }) => [ours, page])).toEqual([
      [40, 0],
      [3, 27],
    ]);
  });

  it('takes the time on the processor, and keeps threads apart', () => {
    const tasks = tasksOf(
      [
        event('RunTask', 0, 10_000, { tdur: 4000 }),
        event('RunTask', 0, 10_000, { tid: 2 }),
        { ...call(OURS, 2000, 8000), tdur: 3000 },
      ],
      isOurs,
    );
    expect(tasks.map(({ ours, other }) => [ours, other])).toEqual([
      [3, 1],
      [0, 10],
    ]);
  });

  it('finds the longest task with our script or with style, whatever else the page does', () => {
    const task = (ours, asked, style) => ({ ours, asked, style, page: 99, other: 99 });
    expect(longestOf([task(20, 0, 0), task(5, 1, 30), task(9, 0, 9)])).toEqual({
      ...{ ms: 36, script: 5, style: 31 },
    });
    expect(longestOf([task(0, 0, 0)]).ms).toBe(0);
    expect(longestOf([]).ms).toBe(NaN);
  });

  it('counts each start of a script once, with its place', () => {
    const events = [
      event('TimerFire', 1000, 500),
      call(OURS, 1100, 300),
      event('RunTask', 3000, 900),
      event('FireAnimationFrame', 3000, 100, { pid: 2 }),
      event('FireAnimationFrame', 4000, 100),
      { ...event('TimerFire', 5000, 1), ph: 'I' },
    ];
    expect(callbacksOf(events)).toEqual([
      { pid: 1, at: 1, name: 'TimerFire', url: OURS },
      { pid: 2, at: 3, name: 'FireAnimationFrame', url: '' },
      { pid: 1, at: 4, name: 'FireAnimationFrame', url: '' },
    ]);
  });

  it('knows which process shows which host', () => {
    const shown = (url, pid, isOutermostMainFrame = true) => ({
      ...{ name: 'CommitLoad', pid },
      args: { data: { url, isOutermostMainFrame } },
    });
    const events = [
      shown('about:blank', 7),
      shown('http://h1.test:81/a', 8),
      shown('http://h2.test:81/frame', 8, false),
    ];
    expect(processesOf(events).get('h1.test:81')).toBe(8);
    expect(processesOf(events).has('h2.test:81')).toBe(false);
  });

  it('finds the style recalculations of a whole page', () => {
    const recalc = (elementCount, tdur) => ({
      ...event('UpdateLayoutTree', 0, 9000),
      tdur,
      args: { elementCount },
    });
    expect(recalcsOf([recalc(5000, 8000), recalc(3, 10), event('Layout', 0, 5)], 5000)).toEqual([
      8,
    ]);
  });
});

describe('a profile', () => {
  it('adds up the time of each function', () => {
    const node = (id, functionName) => ({ id, callFrame: { functionName } });
    const profile = {
      nodes: [node(1, 'walk'), node(2, 'draw'), node(3, 'walk')],
      samples: [1, 2, 3, 2],
      timeDeltas: [1000, 500, 2000, 100],
    };
    expect(selfTimes(profile, ({ functionName }) => functionName)).toEqual([
      ['walk', 3],
      ['draw', 0.6],
    ]);
  });

  it('knows the file of every line', () => {
    const code = [
      '(() => {',
      '  // src/core/hash.ts',
      '  var a = 1; // src/no.ts',
      '  // src/engine/start.ts',
      '  run();',
    ];
    expect(filesOf(code.join('\n'))).toEqual([
      '',
      ...['src/core/hash.ts', 'src/core/hash.ts'],
      ...['src/engine/start.ts', 'src/engine/start.ts'],
    ]);
  });
});

describe('the pages of the bench', () => {
  const css = (name) => PAGES.get(`/bench/${name}.css`);

  it('have 5000 style rules of the 3 kinds', () => {
    expect(css('literal')).not.toContain('var(');
    expect(css('literal').match(/\{/g)).toHaveLength(5000);
    expect(css('variable').match(/var\(--(?:ground|own)-/g).length).toBeGreaterThanOrEqual(
      5000 - 1,
    );
    expect(css('nested')).toContain('&:hover');
  });

  it('are found by their name, and fixtures by their id', () => {
    expect(pathOf('nested')).toBe('/bench/nested.html');
    expect(pathOf('F05/v4')).toMatch(/^\/F05-.*v4\.html$/);
  });
});
