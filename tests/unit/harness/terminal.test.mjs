import { describe, expect, it } from 'vitest';
import { printable, printColumns, printLine } from '../../../harness/terminal.mjs';

const HOSTILE = '\u001b]0;owned\u0007\u001b[2J\u009b31mred\r\nnext\u0000\u007f';
const lines = [];
const log = (line) => lines.push(line);
const taken = () => lines.splice(0);

describe('text of a page in the terminal', () => {
  it('has no control character left', () => {
    expect(printable(HOSTILE)).toBe(
      '\uFFFD]0;owned\uFFFD\uFFFD[2J\uFFFD31mred\uFFFD\uFFFDnext\uFFFD\uFFFD',
    );
    printLine(`probe: ${HOSTILE}`, log);
    printColumns(
      [
        ['page', 'light'],
        [HOSTILE, '1%', HOSTILE],
      ],
      { log },
    );
    const printed = taken();
    expect(printed).toHaveLength(3);
    for (const line of printed) expect(line).not.toMatch(/\p{Cc}/u);
  });

  it('is cut', () => {
    printLine('x'.repeat(10_000), log);
    printColumns([['x'.repeat(10_000), 'y'.repeat(10_000)]], { log });
    const [line, columns] = taken();
    expect(line).toMatch(/^x{397}\.\.\.$/);
    expect(columns).toMatch(/^x{157}\.\.\. {2}y{157}\.\.\.$/);
  });

  it('stands in columns, also in rows that are shorter', () => {
    printColumns(
      [
        ['page', 'light', 'work'],
        ['a', 'no engine'],
        ['bb', '1%', 2],
      ],
      { log },
    );
    expect(taken()).toEqual(['page  light      work', 'a     no engine', 'bb    1%         2']);
    printColumns(
      [
        ['text', 'before'],
        ['a', 21],
        ['b', undefined],
      ],
      { log, numbers: true },
    );
    expect(taken()).toEqual(['text  before', 'a         21', 'b']);
  });
});
