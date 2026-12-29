// Where the time of the engine goes on a page: its functions with the most time of their own.
//   node harness/bench/profile.mjs F54                 a first visit
//   node harness/bench/profile.mjs F54 --later         a visit after what was written for its sheets was kept
//   node harness/bench/profile.mjs inline --top=40     a page of the bench (./pages.mjs), and more lines
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { EXTENSION } from '../extension.mjs';
import { printColumns, printFailure } from '../terminal.mjs';
import { copyOf } from './copy.mjs';
import { openLab, reportOf, stay, withPage } from './lab.mjs';
import { INLINE, pathOf } from './pages.mjs';

const INTERVAL = 100; // µs between 2 samples

/** The engine with the names of its files and functions. */
async function readable() {
  const { outputFiles } = await build({
    absWorkingDir: path.resolve(import.meta.dirname, '../..'),
    stdin: { contents: "import { run } from './src/engine/start.ts'; run();", resolveDir: '.' },
    bundle: true,
    format: 'iife',
    define: { __PROBE__: 'true' },
    write: false,
  });
  return outputFiles[0].text;
}

/** The file that each line comes from: esbuild writes it above the code. */
export function filesOf(code) {
  let file = '';
  return code.split('\n').map((line) => (file = /^ *\/\/ (src\/\S+)$/.exec(line)?.[1] ?? file));
}

/** Milliseconds of its own for each function, by the name that `nameOf` gives to its frame. The largest first. */
export function selfTimes({ nodes, samples, timeDeltas }, nameOf) {
  const names = new Map(nodes.map(({ id, callFrame }) => [id, nameOf(callFrame)]));
  const times = new Map();
  samples.forEach((id, i) => {
    const name = names.get(id);
    times.set(name, (times.get(name) ?? 0) + timeDeltas[i] / 1000);
  });
  return [...times].sort((a, b) => b[1] - a[1]);
}

async function record(extension, name, isLater) {
  const lab = await openLab(extension);
  try {
    const url = lab.origin() + pathOf(name);
    if (isLater) for (let visits = 0; visits < 2; visits++) await stay(lab, url);
    return await withPage(lab, async (page) => {
      const cdp = await lab.context.newCDPSession(page);
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.setSamplingInterval', { interval: INTERVAL });
      await cdp.send('Profiler.start');
      await page.goto(url, { waitUntil: 'load' });
      // the page with the inline colours shows them when it is asked to
      const isAsked = await page.evaluate((count) => !!window.fill && !window.fill(count), INLINE);
      if (isAsked) await page.waitForTimeout(1000);
      const { work } = await reportOf(page);
      const { profile } = await cdp.send('Profiler.stop');
      return { profile, work };
    });
  } finally {
    await lab.close();
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { later: { type: 'boolean' }, top: { type: 'string', default: '25' } },
  });
  const code = await readable();
  const files = filesOf(code);
  const copy = copyOf(EXTENSION, 'engine.js', () => code);
  const { profile, work } = await record(
    copy.folder,
    positionals[0] ?? 'F54',
    values.later,
  ).finally(copy.remove);
  const times = selfTimes(profile, ({ functionName, url, lineNumber }) => {
    const where = url.endsWith('/engine.js') ? files[lineNumber] : url.split('/').at(-1);
    return `${functionName || 'no name'} ${where}`.trim();
  });
  printColumns([
    ['ms', 'function'],
    ...times.slice(0, values.top).map(([name, ms]) => [ms.toFixed(1), name]),
  ]);
  console.log(JSON.stringify(work));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main().catch(printFailure);
