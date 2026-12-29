// The report of the engine. It lies in sessionStorage, where the page can write as well: nothing in it is trusted.
import { readEngineProbe } from './page.mjs';

const COUNTS =
  'ok empty pending failed lost unscoped unclosed asked rules roots mirrorChars errors'.split(' ');
const WORK = 'walks rules renders mirrors edits recalls ms walkMs drawMs open'.split(' ');
const MARKS = 'start gate flushed images measures'.split(' ');

const numbers = (source, names) => {
  const out = {};
  for (const name of names) {
    const value = Number(source?.[name] ?? NaN);
    if (Number.isFinite(value)) out[name] = value;
  }
  return out;
};
const oneOf = (value, known) => (known.includes(value) ? value : null);

/** Known names and finite numbers, whatever was in the storage. */
export function cleanProbe(raw) {
  const { status, marks, work } = Object(raw);
  return {
    status: {
      mode: oneOf(status?.mode, ['smart', 'invert', 'off']),
      verdict: oneOf(status?.verdict, ['dark', 'light', 'mixed']),
      native: status?.native === true,
      chromeFlag: status?.chromeFlag === true,
      rival: status?.rival === true,
      degraded: status?.degraded === true,
      gaveUp: status?.gaveUp === true,
      counts: numbers(status?.counts, COUNTS),
    },
    marks: numbers(marks, MARKS),
    work: numbers(work, WORK),
  };
}

/** What the engine wrote for the document that a page or a frame shows now, or null. */
export async function readProbe(frame) {
  const raw = await frame.evaluate(readEngineProbe);
  return raw ? cleanProbe(raw) : null;
}
