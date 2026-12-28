// The report of a run: a table for the terminal, report.html and one side by side picture per fixture.
import fs from 'node:fs';
import path from 'node:path';
import { OPTIONAL_METRICS, THRESHOLDS, VARIANTS } from './config.mjs';
import { printColumns, printLine } from './terminal.mjs';

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const show = (value) => (value === undefined || value === null ? '-' : String(value));
const percent = (share) => (share === undefined ? '-' : `${(share * 100).toFixed(1)}%`);
const value = (metric, v) => (['lightShare', 'identity'].includes(metric) ? percent(v) : show(v));

/** Side by side JPEG of PNG screenshots, joined by the browser: [[variant, png], ...]. */
export async function composePicture(context, shots, { width, height }) {
  const page = await context.newPage();
  try {
    await page.setViewportSize({ width: shots.length * (width + 4) - 4, height: height + 26 });
    const figures = shots.map(
      ([variant, png]) =>
        `<figure><figcaption>${escape(VARIANTS[variant] ?? variant)}</figcaption><img width=${width} height=${height} src="data:image/png;base64,${png.toString('base64')}"></figure>`,
    );
    await page.setContent(
      `<style>body{margin:0;display:flex;gap:4px;background:#777;font:600 14px/26px system-ui;color:#fff}figure{margin:0}figcaption{height:26px;padding:0 10px;background:#000}img{display:block}</style>${figures.join('')}`,
    );
    await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
    return await page.screenshot({ type: 'jpeg', quality: 82 });
  } finally {
    await page.close();
  }
}

/** Texts that lost contrast, per fixture in the terminal. The report has them all. */
const WORST = 8;

/** Contrast of the original as "samples/below 4.5/below 3", of a variant as "below 4.5/below 3/worse". */
const contrastCell = ({ metrics, details }, original) =>
  original
    ? `${show(details.samples)}/${show(details.under45)}/${show(details.under3)}`
    : metrics.worse === undefined
      ? '-'
      : `${details.under45}/${details.under3}/${metrics.worse}`;

export function printTable({ fixtures, judged, absent }, ids, log = console.log) {
  const head = [
    'fixture',
    'state',
    'light none',
    'flag',
    judged,
    'none 4.5/3',
    'after/worse',
    'other',
  ];
  const rows = ids.map((id) => {
    const { state, columns, rows: checks, problem } = fixtures[id];
    const notes = checks
      .filter(
        ({ metric, value: v, status }) =>
          !['lightShare', 'worse'].includes(metric) && (status === 'fail' || v),
      )
      .map(({ metric, value: v, status, note }) => {
        const aside = status === 'waived' ? 'waived' : status === 'info' && note;
        return `${metric} ${value(metric, v)}${aside ? ` (${aside})` : ''}`;
      });
    const failed = checks.filter(({ status }) => status === 'fail').map(({ metric }) => metric);
    return [
      `${id} ${fixtures[id].name}`,
      state,
      percent(columns.none?.metrics.lightShare),
      percent(columns.flag?.metrics.lightShare),
      absent[judged] ?? percent(columns[judged]?.metrics.lightShare),
      columns.none ? contrastCell(columns.none, true) : '-',
      columns[judged] ? contrastCell(columns[judged], false) : '-',
      problem ??
        [failed.length ? `over: ${failed.join(', ')}` : '', ...notes].filter(Boolean).join('; '),
    ];
  });
  printColumns([head, ...rows], { log });
  for (const id of ids) {
    const { columns } = fixtures[id];
    for (const { name, got, note, ok, waived, before } of columns[judged]?.details.probes ?? []) {
      if (ok) continue;
      const kind = waived ? 'waived' : 'PROBE';
      printLine(`  ${id} ${kind} ${name}: ${show(got)} (before ${show(before)}), ${note}`, log);
    }
    const worst = columns[judged]?.details.worst ?? [];
    for (const { name, text, before, after } of worst.slice(0, WORST)) {
      printLine(`  ${id} contrast ${before} to ${after}: ${name} "${text}"`, log);
    }
    if (worst.length > WORST) log(`  ${id} ${worst.length - WORST} more texts lost contrast`);
  }
}

const STYLE = `
:root { color-scheme: light dark; --line: light-dark(#d5d9de, #34393f); --soft: light-dark(#f4f6f8, #1b1e22);
  --bad: light-dark(#c11f2f, #ff8b8b); --good: light-dark(#157a3d, #6fd293); --dim: light-dark(#5b6470, #9aa4b0); }
body { margin: 0 auto; max-width: 1500px; padding: 24px; font: 14px/1.5 system-ui, sans-serif; }
h1 { font-size: 22px; margin: 0 0 4px; } h2 { font-size: 17px; margin: 40px 0 8px; }
p { margin: 4px 0; } .dim { color: var(--dim); } .fail, .broken { color: var(--bad); font-weight: 600; }
.pass, .ok { color: var(--good); } .waived { color: var(--dim); font-style: italic; }
table { border-collapse: collapse; margin: 10px 0; font-variant-numeric: tabular-nums; }
th, td { border-bottom: 1px solid var(--line); padding: 3px 14px 3px 0; text-align: left; vertical-align: top; }
th { font-weight: 600; } img.frame { max-width: 450px; } img { display: block; max-width: 100%; border: 1px solid var(--line); margin: 10px 0; }
code { background: var(--soft); padding: 1px 4px; overflow-wrap: anywhere; } a { color: inherit; }
`;

const cells = (tag, list) => `<tr>${list.map((cell) => `<${tag}>${cell}</${tag}>`).join('')}</tr>`;
const table = (head, rows) => `<table>${cells('th', head)}${rows.join('')}</table>`;
const state = (text) => `<span class="${text.replace(' ', '-')}">${text}</span>`;

function fixtureSection(id, fixture, { judged }) {
  const { columns, rows, picture } = fixture;
  const variants = Object.keys(VARIANTS).filter((variant) => columns[variant]);
  const checks = new Map(rows.map((row) => [row.metric, row]));
  const metrics = [...Object.keys(THRESHOLDS), ...OPTIONAL_METRICS].filter((metric) =>
    variants.some((variant) => columns[variant].metrics[metric] !== undefined),
  );
  const body = metrics.map((metric) => {
    const row = checks.get(metric);
    return cells('td', [
      metric,
      ...variants.map((variant) => value(metric, columns[variant].metrics[metric])),
      row ? (row.limit === null ? 'reported' : value(metric, row.limit)) : '-',
      value(metric, row?.baseline),
      row ? `${state(row.status)}${row.note ? ` ${escape(row.note)}` : ''}` : '-',
    ]);
  });
  const audits = variants
    .filter((variant) => columns[variant].details.samples !== undefined)
    .map((variant) => {
      const { samples, under45, under3, onImage, lightShareWithText } = columns[variant].details;
      return `${VARIANTS[variant]}: ${samples} text samples, ${under45} below 4.5, ${under3} below 3${onImage ? `, ${onImage} on an image` : ''}. Light pixels with the letters: ${percent(lightShareWithText)}`;
    });
  const {
    probes = [],
    worst = [],
    errors = [],
    domDiff,
    engine,
    frames,
    flash,
  } = columns[judged]?.details ?? {};
  const parts = [
    `<h2 id="${id}">${id} ${escape(fixture.name)}</h2>`,
    `<p>${state(fixture.state)} <span class="dim">enforced from ${fixture.milestone}</span></p>`,
    fixture.problem ? `<p class="broken">${escape(fixture.problem)}</p>` : '',
    `<a href="${picture}"><img src="${picture}" alt="${id} side by side" loading="lazy"></a>`,
    table(['metric', ...variants.map((v) => VARIANTS[v]), 'limit', 'baseline', 'result'], body),
    `<p class="dim">${audits.map(escape).join('<br>')}</p>`,
    probes.length
      ? table(
          ['probe', 'before', 'after', 'result'],
          probes.map((probe) =>
            cells('td', [
              escape(probe.name),
              `<code>${escape(show(probe.before)).slice(0, 160)}</code>`,
              `<code>${escape(show(probe.got)).slice(0, 160)}</code>`,
              `${state(probe.ok ? 'ok' : probe.waived ? 'waived' : 'fail')} ${escape(probe.note)} ${escape(probe.waived ?? '')}`,
            ]),
          ),
        )
      : '',
    worst.length
      ? table(
          ['text that lost contrast', 'before', 'after'],
          worst.map((row) =>
            cells('td', [`${escape(row.name)} "${escape(row.text)}"`, row.before, row.after]),
          ),
        )
      : '',
    domDiff
      ? `<p>without: <code>${escape(domDiff.without)}</code><br>with: <code>${escape(domDiff.with)}</code></p>`
      : '',
    errors.length ? `<p class="fail">${errors.map(escape).join('<br>')}</p>` : '',
    frames ? `<p class="dim">light share per painted frame: ${frames.join(', ')}</p>` : '',
    flash ? `<p>the lightest frame:</p><img class="frame" src="${flash}" alt="">` : '',
    engine ? `<p class="dim">engine: <code>${escape(JSON.stringify(engine))}</code></p>` : '',
  ];
  return parts.join('\n');
}

export function writeReport(dir, summary) {
  const { fixtures, judged, absent, milestone, commit, chromium, created } = summary;
  const list = Object.entries(fixtures);
  const overview = list.map(([id, { name, milestone: from, state: s, columns, rows }]) => {
    const waived = rows
      .filter((row) => row.status === 'waived')
      .map((row) => `${row.metric}: ${row.note}`);
    const probes = (columns[judged]?.details.probes ?? []).filter(
      (probe) => probe.waived && !probe.ok,
    );
    return cells('td', [
      `<a href="#${id}">${id} ${escape(name)}</a>`,
      from,
      state(s),
      ...['none', 'flag', judged].map((v) => percent(columns[v]?.metrics.lightShare)),
      columns[judged] ? contrastCell(columns[judged], false) : '-',
      rows
        .filter((row) => row.status === 'fail')
        .map((row) => row.metric)
        .join(', ') || '-',
      escape([...waived, ...probes.map((probe) => `${probe.name}: ${probe.waived}`)].join('; ')) ||
        '-',
    ]);
  });
  const notes = Object.entries(absent).map(([variant, why]) => `${VARIANTS[variant]}: ${why}`);
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>okdark score</title>
<meta name="viewport" content="width=device-width"><style>${STYLE}</style>
<h1>okdark score</h1>
<p class="dim">${created.slice(0, 16).replace('T', ' ')} UTC, commit ${commit}, milestone ${milestone}, Chromium ${chromium}, judged column: ${VARIANTS[judged]}${notes.length ? `. ${escape(notes.join(', '))}` : ''}</p>
${table(['fixture', 'from', 'state', 'light: original', 'Chrome flag', VARIANTS[judged], 'below 4.5/3/worse', 'over the limit', 'waivers'], overview)}
${list.map(([id, fixture]) => fixtureSection(id, fixture, summary)).join('\n')}
</html>
`;
  fs.writeFileSync(path.join(dir, 'report.html'), html);
  fs.writeFileSync(path.join(dir, 'summary.json'), `${JSON.stringify(summary, null, 1)}\n`);
}
