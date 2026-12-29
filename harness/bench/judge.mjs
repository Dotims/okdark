// The arithmetic of pnpm bench: medians, budgets and the table.

/** NaN for an empty list, and for one with a round without a number: what was not measured does not pass. */
export function median(list) {
  if (list.some(Number.isNaN)) return NaN;
  const sorted = [...list].sort((a, b) => a - b);
  const half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

/**
 * A row of the table from the values of all runs. `budget`: the highest value that passes, undefined for a number
 * that is only reported. A value that is no number has missed it.
 */
export function row(what, values, { unit = '', budget, note = '' } = {}) {
  const value = median(values);
  const ok = budget === undefined ? null : Number.isFinite(value) && value <= budget;
  return { what, value, unit, budget, ok, note, values };
}

/** The laptop runs slower in the last 10 minutes of each hour (docs/PITFALLS.md P28): nothing is timed then. */
export const isSlowTime = (date) => date.getMinutes() >= 50;

/** 0 when every budget was checked and met. */
export const exitCode = (rows) => (rows.length && rows.every(({ ok }) => ok !== false) ? 0 : 1);

export function printNumber(value) {
  if (!Number.isFinite(value)) return 'none';
  if (Number.isInteger(value)) return String(value).replace(/\B(?=(\d{3})+$)/g, ' ');
  return value.toFixed(value < 10 ? 2 : 1);
}

const WORDS = new Map([
  [true, 'pass'],
  [false, 'MISS'],
  [null, ''],
]);
const withUnit = (value, unit) => `${printNumber(value)} ${unit}`.trim();
/** From the lowest value to the highest one: how far the runs agree. */
function spread(values) {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  return low < high ? `${printNumber(low)} to ${printNumber(high)}` : '';
}

/** The rows of all benches as cells of text. */
export const tableOf = (rows) => [
  ['bench', 'what', 'median', 'of', 'budget', '', 'note'],
  ...rows.map(({ bench, what, value, values, unit, budget, ok, note }) => [
    bench,
    what,
    withUnit(value, unit),
    spread(values),
    budget === undefined ? '' : withUnit(budget, unit),
    WORDS.get(ok),
    note,
  ]),
];
