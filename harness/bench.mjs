// pnpm bench: the budgets of docs/PLAN.md section 9, measured (docs/TESTING.md section 8). Builds the extension twice.
// One of them is not here: that no script runs on a site that is switched off is in tests/e2e/worker.spec.ts.
//   pnpm bench --only=walk,idle   only these benches
//   pnpm bench --json=<file>      writes every number to a file too
//   pnpm bench --force            takes times in the minutes 50 to 59 too, when the laptop is slowed down
//   pnpm bench --runs=15          more rounds than 5, for a median that moves less
// It ends with 1 when a budget is missed or was not checked.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { COUNTED } from './bench/counted.mjs';
import { exitCode, isSlowTime, row, tableOf } from './bench/judge.mjs';
import { openLab } from './bench/lab.mjs';
import { TIMED } from './bench/timed.mjs';
import { RELEASE } from './size.mjs';
import { printColumns, printFailure } from './terminal.mjs';
import { chromiumVersion } from './variants.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const BUILDS = { test: path.join(ROOT, '.output/test/chrome-mv3'), release: RELEASE };
const BENCHES = { ...COUNTED, ...TIMED };
const RUNS = 5;

/** `builds`: the folders of the version with counters and of the one that is shipped. */
export async function bench({
  only = Object.keys(BENCHES),
  builds = BUILDS,
  runs = RUNS,
  force = false,
  now = () => new Date(),
  log = console.log,
} = {}) {
  const rows = [];
  let chromium = 'unknown';
  const isRefused = (name) => name in TIMED && !force && isSlowTime(now());
  const refusal = [
    row('not timed', [], { budget: 0, note: 'the laptop is slow in minutes 50 to 59' }),
  ];
  // those with the same build share a browser
  for (const build of [null, 'test', 'release']) {
    let lab = null;
    try {
      for (const name of only.filter((one) => BENCHES[one].build === build)) {
        const start = performance.now();
        let own = refusal;
        if (!isRefused(name)) {
          lab ??= build && (await openLab(builds[build]));
          own = await BENCHES[name].run(lab ?? builds, runs);
          // it can have become too late meanwhile
          if (isRefused(name)) own = refusal;
        }
        rows.push(...own.map((one) => ({ bench: name, ...one })));
        log(`${name}: ${((performance.now() - start) / 1000).toFixed(1)} s`);
      }
      if (lab) chromium = chromiumVersion(lab);
    } finally {
      await lab?.close();
    }
  }
  return { rows, chromium };
}

const load = () => os.loadavg().map((value) => value.toFixed(1));

function build() {
  for (const probe of ['1', '']) {
    const env = { ...process.env, OKDARK_PROBE: probe };
    const { status, stdout } = spawnSync('pnpm', ['--silent', 'run', 'build'], { env });
    if (status !== 0) throw new Error(`the build has failed\n${stdout}`);
  }
}

async function main() {
  const { values: options } = parseArgs({
    options: {
      only: { type: 'string' },
      json: { type: 'string' },
      force: { type: 'boolean' },
      runs: { type: 'string' },
    },
  });
  const only = options.only?.split(',');
  for (const name of only ?? []) {
    if (!BENCHES[name]) throw new Error(`no bench ${name}: ${Object.keys(BENCHES).join(', ')}`);
  }
  const before = load();
  build();
  const runs = Number(options.runs ?? RUNS);
  const { rows, chromium } = await bench({ only, runs, force: options.force });
  const after = load();
  printColumns(tableOf(rows));
  console.log(
    `load ${before.join(' ')} before, ${after.join(' ')} after, ${os.availableParallelism()} threads, Chromium ${chromium}`,
  );
  if (options.json) {
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' });
    const about = { created: new Date().toISOString(), commit: commit.trim(), chromium };
    fs.writeFileSync(
      options.json,
      `${JSON.stringify({ ...about, load: { before, after }, rows }, null, 2)}\n`,
    );
  }
  process.exitCode = exitCode(rows);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main().catch(printFailure);
