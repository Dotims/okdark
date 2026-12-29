// Scores fixtures and writes the report (docs/TESTING.md sections 5 to 7).
// usage: node harness/score.mjs [F01 F13/os-dark ...] [--variants=none,flag,okdark,reference,darkreader]
//          [--judge=reference]    judge the reference engine in place of okdark
//          [--milestone=M4]       enforce as if this were the current milestone
//          [--run=name]           write to harness/out/name and keep the other fixtures of that run
//          [--visits=3]           score a later visit: a text in the page is stored on the second one
//          [--as=oled]            score okdark with another preset, or in the mode 'invert'
//          [--update-baseline]    accept these numbers in harness/baseline.json
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRESETS } from '../src/core/color/roles.ts';
import { capture, visitAll } from './capture.mjs';
import { MILESTONE, MILESTONES } from './config.mjs';
import { COUNTERS, failing, judge, metricsOf, verdict } from './evaluate.mjs';
import { loadFixtures } from './expect.mjs';
import { composePicture, printTable, writeReport } from './report.mjs';
import { startServers } from './server.mjs';
import { chromiumVersion, missing, openVariant } from './variants.mjs';

const HARNESS = import.meta.dirname;
const OUT = path.join(HARNESS, 'out');
const BASELINE = path.join(HARNESS, 'baseline.json');

// what a column can never say: the reference engine runs once, after the first paint
const CANNOT = { reference: ['flashFrames', 'walks', 'engineMs'] };

const readJson = (file, fallback) =>
  fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback;

export const pictureName = (id) => `${id.replace('/', '-')}.jpg`;
const flashName = (id, variant) => `${id.replace('/', '-')}-flash-${variant}.png`;

/** One line per fixture and column, so that a change of a number is one changed line. */
function writeBaseline(baseline) {
  const fixtures = Object.keys(baseline)
    .sort()
    .map((id) => {
      const columns = Object.entries(baseline[id]).map(
        ([variant, metrics]) => `    "${variant}": ${JSON.stringify(metrics)}`,
      );
      return `  "${id}": {\n${columns.join(',\n')}\n  }`;
    });
  fs.writeFileSync(BASELINE, `{\n${fixtures.join(',\n')}\n}\n`);
}

/** The columns of others move with their versions, light frames of the original and times are chance. */
function acceptNumbers(baseline, id, columns) {
  for (const variant of ['none', 'okdark', 'reference']) {
    if (!columns[variant]) continue;
    const { metrics, details } = columns[variant];
    const { samples, under45, under3 } = details;
    const { flashFrames, engineMs: _, ...lasting } = metrics;
    (baseline[id] ??= {})[variant] =
      variant === 'none'
        ? { ...lasting, samples, under45, under3 }
        : { ...lasting, ...(flashFrames === undefined ? {} : { flashFrames }) };
  }
}

/** Captures of every fixture in every column. The original comes last: its browser also joins the pictures. */
async function captureAll(fixtures, variants, dir, log, { visits, as }) {
  const captures = new Map(fixtures.map(({ id }) => [id, {}]));
  const absent = {};
  let chromium = 'unknown';
  const servers = await startServers();
  try {
    for (const variant of [...variants.filter((v) => v !== 'none'), 'none']) {
      absent[variant] = missing(variant);
      if (absent[variant]) continue;
      const start = performance.now();
      const browser = await openVariant(variant, { as });
      try {
        chromium = chromiumVersion(browser);
        for (let i = 1; browser.engine && i < visits; i++) {
          await visitAll(browser, fixtures, servers.a);
        }
        for (const fixture of fixtures) {
          // where the engine stays out, a light frame says how long the page took and nothing else
          const isOurs = fixture.engine !== false && !CANNOT[variant];
          const flash = isOurs && (fixture.flash || browser.engine || !!browser.pause);
          captures.get(fixture.id)[variant] = await capture(browser, fixture, servers.a, {
            flash,
          }).catch((error) => ({ problem: error.message.split('\n')[0] }));
        }
        for (const { id } of fixtures) {
          const { lightest } = captures.get(id)[variant];
          if (lightest) fs.writeFileSync(path.join(dir, flashName(id, variant)), lightest);
        }
        if (variant === 'none') {
          for (const { id, viewport } of fixtures) {
            const shots = variants.map((v) => [v, captures.get(id)[v]?.png]).filter(([, p]) => p);
            const jpeg = await composePicture(browser.context, shots, viewport);
            fs.writeFileSync(path.join(dir, pictureName(id)), jpeg);
          }
        }
      } finally {
        await browser.close();
      }
      log(`${variant}: ${((performance.now() - start) / 1000).toFixed(1)} s`);
    }
  } finally {
    await servers.close();
  }
  return { captures, absent, chromium };
}

/** A fault of the fixture itself, seen on the page without the extension. */
function faultOf(fixture, none) {
  if (none.problem) return none.problem;
  const lost = none.readings.findIndex((reading) => !reading);
  if (lost >= 0) return `no element for the probe ${JSON.stringify(fixture.probes[lost])}`;
  if (none.errors.length) return `the page itself logs an error: ${none.errors[0]}`;
  return null;
}

/** All columns of one fixture, the checks of the judged one and the state of the fixture. */
function scoreFixture(fixture, shots, { judged, absent, milestone, baseline }) {
  const problem = faultOf(fixture, shots.none);
  const columns = {};
  for (const [variant, shot] of Object.entries(shots)) {
    if (problem || shot.problem) continue;
    columns[variant] = metricsOf(fixture, shot, shots.none);
    if (shot.lightest) columns[variant].details.flash = flashName(fixture.id, variant);
  }
  let rows = [];
  if (shots[judged]?.problem) {
    rows = [{ metric: 'page', status: 'fail', note: shots[judged].problem }];
  } else if (columns[judged]) {
    const absentIn = fixture.engine === false ? [...COUNTERS, 'flashFrames'] : [];
    const cannot = [...(CANNOT[judged] ?? []), ...absentIn];
    rows = judge(fixture, columns[judged], baseline[fixture.id]?.[judged], cannot);
  }
  return {
    name: fixture.folder.slice(fixture.id.split('/')[0].length + 1),
    milestone: fixture.milestone,
    state: verdict(fixture, { rows, problem, absent: absent[judged] }, milestone),
    problem,
    viewport: fixture.viewport,
    columns,
    rows,
    picture: pictureName(fixture.id),
  };
}

export async function score({
  names = [],
  variants = ['none', 'flag', 'okdark', ...(process.env.DR_EXT ? ['darkreader'] : [])],
  judged = 'okdark',
  milestone = MILESTONE,
  run,
  visits = 1,
  as,
  updateBaseline = false,
  log = console.log,
} = {}) {
  const fixtures = loadFixtures(names, milestone);
  const stamp = new Date().toISOString();
  const dir = path.join(OUT, run ?? stamp.slice(0, 19).replace(/:/g, '-'));
  fs.mkdirSync(dir, { recursive: true });
  const options = { visits, as };
  const { captures, absent, chromium } = await captureAll(fixtures, variants, dir, log, options);

  // the accepted numbers are those of the default settings
  const baseline = as ? {} : readJson(BASELINE, {});
  const earlier = run ? readJson(path.join(dir, 'summary.json'), {}).fixtures : {};
  const results = { ...earlier };
  const context = { judged, absent, milestone, baseline };
  for (const fixture of fixtures) {
    const result = scoreFixture(fixture, captures.get(fixture.id), context);
    results[fixture.id] = result;
    if (updateBaseline) acceptNumbers(baseline, fixture.id, result.columns);
  }
  if (updateBaseline) writeBaseline(baseline);

  const summary = {
    created: stamp,
    commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: HARNESS,
      encoding: 'utf8',
    }).trim(),
    chromium,
    milestone,
    judged,
    absent: Object.fromEntries(Object.entries(absent).filter(([, why]) => why)),
    fixtures: Object.fromEntries(Object.entries(results).sort(([a], [b]) => (a < b ? -1 : 1))),
  };
  writeReport(dir, summary);
  const latest = path.join(OUT, 'latest');
  fs.rmSync(latest, { recursive: true, force: true });
  fs.cpSync(dir, latest, { recursive: true });
  printTable(
    summary,
    fixtures.map(({ id }) => id),
    log,
  );
  log(`report: ${path.join(dir, 'report.html')}`);
  return { summary, ok: fixtures.every(({ id }) => !failing(results[id].state)) };
}

export function parseArgs(args) {
  const options = { names: [] };
  for (const arg of args) {
    const [, key, value] = /^--([a-z-]+)(?:=(.*))?$/.exec(arg) ?? [];
    if (!key) options.names.push(arg);
    else if (key === 'variants') options.variants = value.split(',');
    else if (key === 'judge') options.judged = value;
    else if (key === 'run') options.run = value;
    else if (key === 'visits') options.visits = Number(value);
    else if (key === 'as' && (value === 'invert' || value in PRESETS)) options.as = value;
    else if (key === 'update-baseline') options.updateBaseline = true;
    else if (key === 'milestone' && MILESTONES.includes(value)) options.milestone = value;
    else throw new Error(`unknown argument ${arg}`);
  }
  if (options.judged && !options.variants) options.variants = ['none', options.judged];
  if (options.as && options.updateBaseline) throw new Error('the baseline is for the defaults');
  return options;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { ok } = await score(parseArgs(process.argv.slice(2)));
  process.exitCode = ok ? 0 : 1;
}
