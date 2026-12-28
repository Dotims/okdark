// Reads tests/fixtures/<id>-<name>/expect.json (docs/TESTING.md section 4) and checks it.
import fs from 'node:fs';
import path from 'node:path';
import { MILESTONE, MILESTONES, OPTIONAL_METRICS, THRESHOLDS, VIEWPORT } from './config.mjs';
import { FIXTURES } from './server.mjs';

const KEYS = {
  milestone: 'the fixture is enforced from this milestone on',
  scheme: 'OS colour scheme: light (default) or dark',
  thresholds: 'replaces defaults per metric, null reports without enforcing',
  probes: 'expected colours and contrasts',
  waive: 'metric to written reason',
  later: 'milestone to overlay',
  url: 'address, when it is not the folder of the fixture',
  viewport: 'width and height, when the default does not fit the page',
  media: 'CSS media type to emulate, for print',
  engine: 'false: the engine stays out of this document and sends no report',
  record: 'ms after load in which painted frames count, 500 when it is not given',
  cases: 'name to overlay: the fixture is scored once per case',
};
const PROBE_KEYS = new Set(
  'name sel prop is pseudo at point all pair props min max relative waive'.split(' '),
);

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Objects merge key by key, any other value replaces the earlier one. */
export function merge(base, overlay) {
  const out = { ...base };
  for (const [key, value] of Object.entries(overlay)) {
    out[key] = isObject(value) && isObject(out[key]) ? merge(out[key], value) : value;
  }
  return out;
}

export const reached = (milestone, current = MILESTONE) =>
  MILESTONES.indexOf(milestone) <= MILESTONES.indexOf(current);

function checkProbe(probe, where) {
  const fail = (text) => {
    throw new Error(`${where}: ${text}: ${JSON.stringify(probe)}`);
  };
  for (const key of Object.keys(probe)) if (!PROBE_KEYS.has(key)) fail(`unknown key ${key}`);
  if (probe.pair) {
    if (probe.pair.length !== 2 || probe.props?.length !== 2) fail('a pair needs two of each');
    if ((probe.min === undefined) === (probe.max === undefined)) fail('give min or max');
    if (probe.relative && probe.min === undefined) fail('relative goes with min');
  } else if (probe.prop === 'pixels') {
    if (!probe.sel || probe.min === undefined) fail('pixels needs sel and min');
  } else if (!probe.sel || !probe.prop || !probe.is) fail('needs sel, prop and is');
  if ((probe.prop === 'pixel') !== (probe.point?.length === 2)) fail('pixel goes with a point');
  if ('waive' in probe && !probe.waive) fail('a waiver needs a reason');
}

/** One entry per case, with the defaults, the case and the overlays up to the current milestone merged. */
export function readExpectation(text, folder, current = MILESTONE) {
  const { cases = { '': {} }, ...file } = JSON.parse(text);
  const id = folder.split('-')[0];
  return Object.entries(cases).map(([name, overlay]) => {
    const { later = {}, ...own } = merge(file, overlay);
    const where = name ? `${id}/${name}` : id;
    let spec = {
      scheme: 'light',
      viewport: VIEWPORT,
      url: `/${folder}/`,
      record: 500,
      probes: [],
      waive: {},
      ...own,
      thresholds: { ...THRESHOLDS, ...own.thresholds },
    };
    for (const milestone of MILESTONES) {
      if (later[milestone] && reached(milestone, current)) spec = merge(spec, later[milestone]);
    }
    const metrics = [...Object.keys(THRESHOLDS), ...OPTIONAL_METRICS];
    for (const key of Object.keys(own)) if (!KEYS[key]) throw new Error(`${where}: key ${key}`);
    for (const key of [...Object.keys(spec.thresholds), ...Object.keys(spec.waive)]) {
      if (!metrics.includes(key)) throw new Error(`${where}: unknown metric ${key}`);
    }
    for (const [key, reason] of Object.entries(spec.waive)) {
      if (!reason) throw new Error(`${where}: the waiver of ${key} needs a reason`);
    }
    if (!MILESTONES.includes(spec.milestone)) throw new Error(`${where}: no milestone`);
    spec.probes.forEach((probe) => checkProbe(probe, where));
    // a fixture that names flashFrames is about the first paint: every column records it
    return { id: where, folder, ...spec, flash: 'flashFrames' in (own.thresholds ?? {}) };
  });
}

/** All fixtures in id order, or the ones named: F20 takes every case of F20, F13/os-dark only one. */
export function loadFixtures(names = [], current = MILESTONE) {
  const wanted = names.map((name) => name.split('/')[0]);
  const all = fs
    .readdirSync(FIXTURES)
    .filter((folder) => /^F\d+-/.test(folder))
    .filter((folder) => !names.length || wanted.includes(folder.split('-')[0]))
    .sort()
    .flatMap((folder) =>
      readExpectation(
        fs.readFileSync(path.join(FIXTURES, folder, 'expect.json'), 'utf8'),
        folder,
        current,
      ),
    );
  if (!names.length) return all;
  const picked = all.filter(({ id }) => names.includes(id) || names.includes(id.split('/')[0]));
  for (const name of names) {
    if (!picked.some(({ id }) => id === name || id.split('/')[0] === name)) {
      throw new Error(`no fixture ${name}`);
    }
  }
  return picked;
}
