// Everything that can hold text of a page reaches the terminal through this file, so that no page can steer it.

const CELL = 160;
const LINE = 400;

/** Control characters become U+FFFD, long text is cut. */
export function printable(text, limit = LINE) {
  const clean = String(text ?? '').replace(/\p{Cc}/gu, '\uFFFD');
  return clean.length > limit ? `${clean.slice(0, limit - 3)}...` : clean;
}

export const printLine = (text, log = console.log) => log(printable(text));

/** numbers: every column but the first is aligned to the right. */
export function printColumns(rows, { log = console.log, numbers = false } = {}) {
  const clean = rows.map((row) => row.map((cell) => printable(cell, CELL)));
  const count = Math.max(...clean.map((row) => row.length));
  const widths = Array.from({ length: count }, (_, i) =>
    Math.max(...clean.map((row) => row[i]?.length ?? 0)),
  );
  const pad = (cell, i) => (numbers && i ? cell.padStart(widths[i]) : cell.padEnd(widths[i]));
  for (const row of clean) log(row.map(pad).join('  ').trimEnd());
}

/** The end of a command that failed. The message of an error can quote the page. */
export function printFailure(error) {
  printLine(error?.message ?? error, console.error);
  process.exitCode = 1;
}
