// Raw readings to metrics, and metrics to a verdict (docs/TESTING.md sections 4 and 5).
import { parseColor } from '../src/core/color/parse.ts';
import { DEFAULTS, literalOut, PRESETS } from '../src/core/color/roles.ts';
import { contrast, distance, inverted, lightness, over } from './colour.mjs';
import {
  ASKED_WARNING,
  LIGHT_FRAME,
  MILESTONE,
  OPTIONAL_METRICS,
  THRESHOLDS,
  TOLERANCE,
} from './config.mjs';
import { reached } from './expect.mjs';
import { contrastOn, decode, differingShare, lightShare } from './pixels.mjs';

const L = (c) => lightness(c[0], c[1], c[2]);
const visible = (colours) => colours.filter((c) => c?.[3] > 0);
const show = (c) => (c ? `rgb(${c.slice(0, 3).join(', ')}${c[3] < 1 ? ` / ${c[3]}` : ''})` : '-');

/** What is painted for a computed colour. Invert mode changes what is painted and nothing else. */
const paintOf = (as) =>
  as === 'invert' ? (colour) => inverted(colour).with(3, colour[3]) : (colour) => colour;

/** Contrast of a text sample: its colour over everything behind it. */
export function sampleContrast({ ink, layers }, paint = paintOf()) {
  const ground = layers.toReversed().reduce((under, layer) => over(layer, under));
  return contrast(paint(over(ink, ground)), paint(ground));
}

/**
 * Sample keys to contrasts. Text on an image or a gradient is measured on `bare`, the picture of the
 * page without letters. What cannot be measured there is kept apart.
 */
export function audit(samples, bare, as) {
  const rows = new Map();
  const paint = paintOf(as);
  for (const sample of samples) {
    const ink = sample.ink && paint(sample.ink);
    const painted = sample.image && bare ? contrastOn(bare, ink, sample.box) : null;
    const isApart = sample.image && painted === null;
    const value = painted ?? sampleContrast(sample, paint);
    rows.set(sample.key, { ...sample, contrast: value, isApart });
  }
  return rows;
}

const WORSE_BY = 0.05;

export function compareAudits(before, after) {
  const plain = [...after.values()].filter((row) => !row.isApart);
  const known = plain.filter((row) => before.has(row.key) && !before.get(row.key).isApart);
  const was = (row) => before.get(row.key).contrast;
  const lost = (limit) => known.filter((row) => row.contrast < limit && was(row) >= limit);
  const worse = known.filter((row) => row.contrast < Math.min(was(row), 4.5) - WORSE_BY);
  return {
    below3: lost(3).length,
    below45: lost(4.5).length,
    worse: worse.length,
    worst: [...new Set([...lost(3), ...worse])]
      .sort((a, b) => a.contrast - b.contrast)
      .map((row) => ({ name: row.name, text: row.text, before: was(row), after: row.contrast })),
  };
}

export const countAudit = (rows) => {
  const plain = [...rows.values()].filter((row) => !row.isApart);
  return {
    samples: plain.length,
    under45: plain.filter((row) => row.contrast < 4.5).length,
    under3: plain.filter((row) => row.contrast < 3).length,
    apart: rows.size - plain.length,
  };
};

const stripColours = (text) => text.replace(/(?:rgba?|oklch|oklab|lab|lch|color)\([^()]*\)/g, '#');

function sameValue(a, b, at) {
  if (at !== undefined) {
    const [one, other] = [a.colours.at(at), b.colours.at(at)];
    return !!one && !!other && distance(one, other) <= 2;
  }
  if (a.colours.length !== b.colours.length) return false;
  if (!a.colours.length) return a.text === b.text;
  const equal = a.colours.every((c, i) => c && b.colours[i] && distance(c, b.colours[i]) <= 2);
  return equal && stripColours(a.text) === stripColours(b.text);
}

const ROLES = ['bg', 'fg', 'bd'];
/** From this chroma on a button can keep the colour of the page (docs/RUNTIME.md section 16). */
const VIVID = 0.07;
/**
 * A probe names the colour of the default preset. What is wanted of another one: the colour of the
 * page in the same role. Empty when no role gives the named colour.
 */
function wantedAs(as, before, want, at = 0) {
  const own = before?.colours.at(at);
  if (!own) return [];
  const text = `rgba(${own.join()})`;
  const made = (params, role, isStop) => {
    const [r, g, b, alpha = 1] = literalOut(text, role, params, isStop)
      .match(/[\d.]+/g)
      .map(Number);
    return [r, g, b, alpha];
  };
  // only a faint colour asks what it is for
  const kinds = own[3] < 1 ? [false, true] : [false];
  const wants = ROLES.flatMap((role) =>
    kinds
      .filter((isStop) => distance(made(DEFAULTS, role, isStop), want) <= 1.01)
      .map((isStop) => made(PRESETS[as], role, isStop)),
  );
  return wants.length && parseColor(text)[1] >= VIVID ? [...wants, own] : wants;
}

const isPreset = (as) => as in PRESETS;
/** Not every probe says something about a page in another mode or with another preset. */
function isSilent(probe, reading, before, as) {
  if (!as || probe.prop?.startsWith('pixel')) return false;
  if (!isPreset(as)) return true;
  return !!reading?.want && !wantedAs(as, before?.sides[0], reading.want, probe.at).length;
}

function judgeOne(probe, side, before, want, as) {
  if (side.text === '') return 'has no value';
  if (probe.is === 'same') {
    if (!before) return 'is not on the page without the extension';
    return sameValue(side, before, probe.at) ? null : `was ${before.text}`;
  }
  if (probe.is === 'dark' || probe.is === 'light') {
    const picked = probe.at === undefined ? side.colours : [side.colours.at(probe.at)];
    const colours = visible(picked);
    if (!colours.length) return 'has no visible colour';
    const fits = probe.is === 'dark' ? (c) => L(c) < 0.45 : (c) => L(c) > 0.65;
    return colours.every(fits) ? null : `wanted ${probe.is}`;
  }
  if (!want) return side.text === probe.is ? null : `wanted ${probe.is}`;
  const got = side.colours.at(probe.at ?? 0);
  const wants = isPreset(as) ? wantedAs(as, before, want, probe.at) : [want];
  return got && wants.some((one) => distance(got, one) <= 1.01)
    ? null
    : `wanted ${[...new Set(wants.map(show))].join(' or ')}`;
}

function pairContrast(probe, reading) {
  if (probe.prop === 'pixels') {
    const [bright, dark] = reading.sides[0].colours;
    return bright ? contrast(bright, dark) : null;
  }
  const at = [probe.at ?? 0].flat();
  const [mark, ground] = reading.sides.map((side, i) => side.colours.at(at[i] ?? at[0]));
  if (!mark || !ground) return null;
  const page = reading.page.toReversed().reduce((under, layer) => over(layer, under));
  const under = over(ground, page);
  return contrast(over(mark, under), under);
}

/** One row per probe: { name, got, ok, note, waived }. `as`: another preset or mode than the default. */
export function judgeProbes(probes, readings, before, as) {
  return probes.map((probe, i) => {
    const row = { name: probe.name, waived: probe.waive };
    if (isSilent(probe, readings[i], before[i], as)) {
      row.name ??= `${probe.sel ?? probe.pair.join(' on ')} ${probe.prop ?? ''}`;
      return { ...row, got: null, ok: true, isSilent: true, note: `says nothing about ${as}` };
    }
    if (probe.pair || probe.prop === 'pixels') {
      row.name ??= probe.pair
        ? `${probe.pair.join(' on ')}, ${probe.props.join(' on ')}`
        : `${probe.sel} stands out`;
      const was = before[i] && pairContrast(probe, before[i]);
      const now = readings[i] && pairContrast(probe, readings[i]);
      const bound = probe.relative ? Math.min(probe.min, was ?? probe.min) : probe.min;
      const ok = now !== null && (probe.max === undefined ? now >= bound : now <= probe.max);
      const limit = probe.max === undefined ? `at least ${bound}` : `at most ${probe.max}`;
      return { ...row, before: was, got: now, ok, note: now === null ? 'no colour' : limit };
    }
    row.name ??= `${probe.sel}${probe.pseudo ?? ''} ${probe.prop} is ${probe.is}`;
    if (!readings[i]) return { ...row, got: null, ok: false, note: 'not found' };
    const { sides, want } = readings[i];
    const was = before[i]?.sides ?? [];
    const bad = sides
      .map((side, at) => ({ at, why: judgeOne(probe, side, was[at], want, as) }))
      .filter(({ why }) => why);
    const at = bad[0]?.at ?? 0;
    const which = probe.all ? `${bad.length} of ${sides.length}, first ${sides[at].name}: ` : '';
    return {
      ...row,
      before: was[at]?.text,
      got: sides[at].text,
      ok: !bad.length,
      note: bad.length ? which + bad[0].why : '',
    };
  });
}

export const COUNTERS = ['failed', 'lost', 'unscoped', 'unclosed', 'asked'];
const WORK = { walks: 'walks', engineMs: 'ms' };

/** All metrics of one variant. `none` is the capture of the page as it is. */
export function metricsOf(fixture, capture, none) {
  const [picture, bare] = [decode(capture.png), decode(capture.bare)];
  const metrics = {
    lightShare: +lightShare(bare, capture.masks).toFixed(4),
    consoleErrors: capture.errors.length,
  };
  const details = {
    errors: capture.errors,
    height: capture.height,
    lightShareWithText: +lightShare(picture, capture.masks).toFixed(4),
  };
  if (capture.frames) {
    metrics.flashFrames = capture.frames.filter((share) => share > LIGHT_FRAME).length;
    details.frames = capture.frames.map((share) => +share.toFixed(3));
  }
  if (capture.computed) {
    const rows = audit(capture.samples, bare, capture.as);
    Object.assign(details, countAudit(rows));
    if (capture !== none) {
      const { worst, ...counts } = compareAudits(audit(none.samples, decode(none.bare)), rows);
      Object.assign(metrics, counts);
      details.worst = worst;
      details.probes = judgeProbes(fixture.probes, capture.readings, none.readings, capture.as);
      metrics.probes = details.probes.filter((row) => !row.ok && !row.waived).length;
      if (capture.as) details.silent = details.probes.filter((row) => row.isSilent).length;
    }
  }
  if (capture === none) return { metrics, details };
  if ('identity' in fixture.thresholds) {
    metrics.identity = +differingShare(picture, decode(none.png)).toFixed(4);
  }
  const at = capture.html.findIndex((html, i) => html !== none.html[i]);
  metrics.domDiff = at < 0 && capture.html.length === none.html.length ? 0 : 1;
  if (metrics.domDiff) details.domDiff = firstDifference(none.html[at], capture.html[at]);
  if (capture.engine) {
    for (const name of COUNTERS) metrics[name] = capture.engine.counts[name];
    for (const [name, counter] of Object.entries(WORK)) {
      if (name in fixture.thresholds) metrics[name] = capture.engine.work?.[counter];
    }
    details.engine = capture.engine;
  }
  return { metrics, details };
}

function firstDifference(a = '', b = '') {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const cut = (text) => text.slice(Math.max(0, i - 40), i + 80);
  return { without: cut(a), with: cut(b) };
}

/**
 * One row per metric: { metric, value, limit, baseline, status, note }.
 * status: ok, fail, waived, info (not enforced), none (this variant cannot say).
 */
export function judge(fixture, { metrics, details = {} }, baseline = {}, cannot = []) {
  const order = [...Object.keys(THRESHOLDS), ...OPTIONAL_METRICS];
  return order
    .filter((metric) => metric in fixture.thresholds)
    .map((metric) => {
      const value = metrics[metric];
      const limit = fixture.thresholds[metric];
      const row = { metric, value, limit, baseline: baseline[metric] };
      if (value === undefined) {
        const silent = limit === null || cannot.includes(metric);
        return { ...row, status: silent ? 'none' : 'fail', note: silent ? '' : 'not measured' };
      }
      if (metric === 'asked') return { ...row, status: 'info', note: askedNote(value, details) };
      // a page that is meant to be light: how many frames it paints is chance
      if (metric === 'flashFrames' && limit === null) return { ...row, status: 'info' };
      if (value > (baseline[metric] ?? value) + (TOLERANCE[metric] ?? 0)) {
        return { ...row, status: 'fail', note: 'worse than the baseline' };
      }
      if (limit === null) return { ...row, status: 'info' };
      if (value <= limit) return { ...row, status: 'ok' };
      if (metric === 'engineMs' && details.engine?.busy) {
        return { ...row, status: 'info', note: 'not judged: the machine was busy' };
      }
      const reason = fixture.waive[metric];
      return reason ? { ...row, status: 'waived', note: reason } : { ...row, status: 'fail' };
    });
}

function askedNote(asked, { engine }) {
  const rules = engine?.counts.rules ?? 0;
  return asked > rules * ASKED_WARNING ? `warning: more than 1% of ${rules} rules` : '';
}

/**
 * pass or fail, "not yet" for a fixture of a later milestone, "broken" when the page itself is at fault,
 * or why the judged column is empty, for example "no engine".
 */
export function verdict(fixture, { rows, problem, absent }, current = MILESTONE) {
  if (!reached(fixture.milestone, current)) return 'not yet';
  if (problem) return 'broken';
  if (absent) return absent;
  if (!rows.length) return 'not scored';
  return rows.some(({ status }) => status === 'fail') ? 'fail' : 'pass';
}

export const failing = (state) => !['pass', 'not yet', 'not scored'].includes(state);
