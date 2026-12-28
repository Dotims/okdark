// Compares colour parameter sets on one page (docs/TESTING.md section 9). The only way to change a parameter.
// usage: node harness/tune.mjs <F10 or a URL> [set ...] [--all]
//   a set is JSON, with a name before it if you like: '{"M":0.8,"S":0.45}' 'loud={"M":0.8}'
//   the defaults of docs/COLOR.md are always one of the sets. --all prints every sample of a long page
// The sets are painted by the reference engine, which holds the same colour maths as src/core/color.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { audit, compareAudits, countAudit, judgeProbes } from './evaluate.mjs';
import { loadFixtures } from './expect.mjs';
import { measureFrame, settled } from './page.mjs';
import { applyIsolated, applyReference, watchSheets } from './reference.mjs';
import { composePicture } from './report.mjs';
import { startServers } from './server.mjs';
import { printColumns, printFailure, printLine } from './terminal.mjs';
import { openVariant } from './variants.mjs';

const OUT = path.join(import.meta.dirname, 'out/tune');
const PARAMETERS = 'A K M BC T S FC FU B0 B1 DC BW'.split(' ');
const TALLEST = 3000;
const LONG = 120;
const PATIENCE = 8000;

export function parseSet(text) {
  const [, name, json] = /^(?:([^={]+)=)?(\{.*\})$/s.exec(text) ?? [];
  if (!json) throw new Error(`not a parameter set: ${text}`);
  const params = JSON.parse(json);
  for (const [key, value] of Object.entries(params)) {
    if (!PARAMETERS.includes(key)) throw new Error(`no parameter ${key} in docs/COLOR.md`);
    if (!Number.isFinite(value)) throw new Error(`${key} needs a number`);
  }
  const list = Object.entries(params).map(([key, value]) => `${key} ${value}`);
  return { name: name ?? list.join(', '), params };
}

/** The page once, without the engine (no params) or with one parameter set. */
async function render(context, target, size, params) {
  const page = await context.newPage();
  try {
    await page.setViewportSize(size);
    const sheets = params ? watchSheets(page) : null;
    await page.goto(target.url, { waitUntil: 'load', timeout: 45000 });
    await page.evaluate(settled, PATIENCE);
    let blocked = 0;
    if (params) {
      if (target.fixture) await applyReference(page, await sheets(), { params });
      else ({ blocked } = await applyIsolated(page, await sheets(), { params }));
      await page.evaluate(settled, PATIENCE);
    }
    const probes = target.fixture?.probes ?? [];
    const { samples, readings, height } = await page.evaluate(measureFrame, { probes });
    return { samples, readings, height, blocked, png: await page.screenshot() };
  } finally {
    await page.close();
  }
}

export async function tune(page, sets, { all = false, log = console.log } = {}) {
  const [fixture] = /^F\d/.test(page) ? loadFixtures([page], 'M9') : [];
  const slug = page.replace(/^https?:\/\//, '').replace(/[^\w.-]+/g, '_');
  const columns = [{ name: 'original' }, { name: 'defaults', params: {} }, ...sets];
  const servers = fixture ? await startServers() : null;
  const browser = await openVariant('none', fixture ? {} : { serviceWorkers: 'block' });
  fs.mkdirSync(OUT, { recursive: true });
  try {
    const target = { url: fixture ? new URL(fixture.url, servers.a).href : page, fixture };
    const size = { ...(fixture?.viewport ?? { width: 1280, height: 900 }) };
    const { height } = await render(browser.context, target, size);
    size.height = Math.min(Math.max(height, size.height), TALLEST);
    for (const column of columns) {
      Object.assign(column, await render(browser.context, target, size, column.params));
      column.rows = audit(column.samples);
    }

    const [original, ...tuned] = columns;
    const mark = (row, before) =>
      !row
        ? '-'
        : `${row.contrast}${before && row.contrast < Math.min(before, 4.5) - 0.05 ? '*' : ' '}`;
    const table = [...original.rows.values()]
      .filter((row) => !row.isApart)
      .map((row) => ({
        cells: [
          `${row.name} "${row.text.slice(0, 28)}"`,
          `${row.contrast} `,
          ...tuned.map(({ rows }) => mark(rows.get(row.key), row.contrast)),
        ],
        low: columns.some(({ rows }) => (rows.get(row.key)?.contrast ?? 21) < 4.5),
      }));
    const shown = all || table.length <= LONG ? table : table.filter(({ low }) => low);
    const head = ['contrast of text, * is worse than before', ...columns.map(({ name }) => name)];
    printColumns([head, ...shown.map(({ cells }) => cells)], { log, numbers: true });
    if (shown.length < table.length) {
      log(`${table.length - shown.length} more samples are at 4.5 or more in every column (--all)`);
    }

    const pairs = (fixture?.probes ?? []).filter((probe) => probe.pair);
    if (pairs.length) {
      const pick = ({ readings }) => readings.filter((_, i) => fixture.probes[i].pair);
      const judged = tuned.map((column) => judgeProbes(pairs, pick(column), pick(original)));
      const rows = pairs.map((_, i) => [
        judged[0][i].name,
        `${judged[0][i].before} `,
        ...judged.map((probes) => `${probes[i].got}${probes[i].ok ? ' ' : '*'}`),
      ]);
      log('');
      const top = ['pair probes, * misses its bound', ...head.slice(1)];
      printColumns([top, ...rows], { log, numbers: true });
    }

    log('');
    log('set: below 4.5 / below 3 / worse than min(original, 4.5), of the text samples');
    const summary = columns.map((column) => {
      const { samples, under45, under3 } = countAudit(column.rows);
      const worse = column.params ? compareAudits(original.rows, column.rows).worse : '-';
      printLine(`${column.name}: ${under45} / ${under3} / ${worse}, of ${samples}`, log);
      return { name: column.name, params: column.params, samples, under45, under3, worse };
    });
    const file = path.join(OUT, `${slug}.jpg`);
    const shots = columns.map(({ name, png }) => [name, png]);
    fs.writeFileSync(file, await composePicture(browser.context, shots, size));
    if (!fixture) {
      log(
        `blocked: ${tuned[0].blocked} style sheets of other origins, their texts stay out of the page`,
      );
    }
    log(`picture: ${file}`);
    return summary;
  } finally {
    await browser.close();
    await servers?.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2).filter((arg) => arg !== '--all');
  if (!args.length) throw new Error('usage: pnpm tune <F10 or a URL> \'{"M":0.8,"S":0.45}\' ...');
  const sets = args.slice(1).map(parseSet);
  await tune(args[0], sets, { all: process.argv.includes('--all') }).catch(printFailure);
}
