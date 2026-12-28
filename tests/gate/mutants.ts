import type { Mutant } from '../browser/engine.ts';

const REFERENCE = 'research/spike/ref-engine.js';

export const REFERENCE_MUTANTS: readonly Mutant[] = [
  {
    name: 'sure: an escape in the name before "(" is not noticed',
    file: REFERENCE,
    from: 'if (esc >= 0) { let j = i; while (j > esc && inName(t.charCodeAt(j - 1))) j--; if (j === esc) return false; }',
    to: '',
  },
  {
    name: 'sure: a hex escape does not take the space after it',
    file: REFERENCE,
    from: 'i = w === 32 || w === 9 || w === 10 ? j : j - 1;',
    to: 'i = j - 1;',
  },
  {
    name: 'sure: "url(" at the very start is not seen',
    file: REFERENCE,
    from: 'if (i > 2 && (t.charCodeAt(i - 1) | 32) === 108',
    to: 'if (i > 3 && (t.charCodeAt(i - 1) | 32) === 108',
  },
  {
    name: 'sure: anything but quotes and brackets may stand in an unquoted url',
    file: REFERENCE,
    from: 'if (e > 127 || !PLAIN[e] || (e === 42 && t.charCodeAt(j - 1) === 47)) return false;',
    to: 'if (e === 34 || e === 39 || e === 40 || e === 92) return false;',
  },
  {
    name: 'sure: a form feed inside a string is not a line end',
    file: REFERENCE,
    from: 'const lineEnd = (c) => c === 10 || c === 13 || c === 12;',
    to: 'const lineEnd = (c) => c === 10 || c === 13;',
  },
  {
    name: 'sure: closers are not matched to their openers',
    file: REFERENCE,
    from: 'if (d === 0 || DEPTH[--d] !== (c === 41 ? 40 : 91)) return false;',
    to: 'if (d === 0) return false; d--;',
  },
  {
    name: 'sure: the start of a comment is not noticed',
    file: REFERENCE,
    from: 'else if (c !== 42 || (i > 0 && t.charCodeAt(i - 1) === 47)) return false;',
    to: 'else if (c !== 42) return false;',
  },
  {
    name: 'sure: an escape inside a string is not skipped',
    file: REFERENCE,
    from: 'if (e === 92) { const x = t.charCodeAt(++j); if (!(x >= 0) || lineEnd(x)) return false; } else if (lineEnd(e)) return false; }',
    to: 'if (lineEnd(e)) return false; }',
  },
  {
    name: 'judge: the marks are a fixed word',
    file: REFERENCE,
    from: "const MARK = 'k' + Array.from(crypto.getRandomValues(new Uint32Array(3)), (x) => x.toString(36)).join('');",
    to: "const MARK = 'k';",
  },
  {
    name: 'judge: no mark before the text',
    file: REFERENCE,
    from: 'return v.startsWith(`var(--${MARK}a)`) && v.endsWith(`var(--${MARK}b)`);',
    to: 'return v.endsWith(`var(--${MARK}b)`);',
  },
  {
    name: 'judge: no mark after the text',
    file: REFERENCE,
    from: 'return v.startsWith(`var(--${MARK}a)`) && v.endsWith(`var(--${MARK}b)`);',
    to: 'return v.startsWith(`var(--${MARK}a)`);',
  },
  {
    name: 'judge: every text is asked as a custom property',
    file: REFERENCE,
    from: "const prop = strict ? 'color' : `--${MARK}`;",
    to: 'const prop = `--${MARK}`;',
  },
  {
    name: 'judge: a last backslash is let through',
    file: REFERENCE,
    from: 'let k = 0; while (t.charCodeAt(t.length - 1 - k) === 92) k++; if (k & 1) return false;',
    to: 'let k = 0;',
  },
  {
    name: 'fits: a selector may begin with "--"',
    file: REFERENCE,
    from: '(head || !/^\\s*[-\\\\/@]/.test(text)) && ',
    to: '',
  },
  {
    name: 'fits: a selector may hold an @',
    file: REFERENCE,
    from: "((head || !text.includes('@')) && judge(text, true))",
    to: 'judge(text, true)',
  },
];

const GATE = 'src/core/rewrite/gate.ts';
const JUDGE = 'src/engine/judge.ts';

export const PRODUCT_MUTANTS: readonly Mutant[] = [
  {
    name: 'sure: an escape in the name before "(" is not noticed',
    file: GATE,
    from: 'if (j === escaped) return false;',
    to: '',
  },
  {
    name: 'sure: a hex escape does not take the space after it',
    file: GATE,
    from: 'i = w === 32 || w === 9 || w === 10 ? j : j - 1;',
    to: 'i = j - 1;',
  },
  {
    name: 'sure: "url(" at the very start is not seen',
    file: GATE,
    from: 'i > 2 &&',
    to: 'i > 3 &&',
  },
  {
    name: 'sure: anything but quotes and brackets may stand in an unquoted url',
    file: GATE,
    from: 'if (e > 127 || !PLAIN[e] || (e === 42 && t.charCodeAt(j - 1) === 47)) return false;',
    to: 'if (e === 34 || e === 39 || e === 40 || e === 92) return false;',
  },
  {
    name: 'sure: a form feed inside a string is not a line end',
    file: GATE,
    from: 'const isBreak = (c: number) => c === 10 || c === 13 || c === 12 ||',
    to: 'const isBreak = (c: number) => c === 10 || c === 13 ||',
  },
  {
    name: 'sure: closers are not matched to their openers',
    file: GATE,
    from: 'if (depth === 0 || OPEN[--depth] !== (c === 41 ? 40 : 91)) return false;',
    to: 'if (depth === 0) return false; depth--;',
  },
  {
    name: 'sure: the start of a comment is not noticed',
    file: GATE,
    from: '} else if (c !== 42 || (i > 0 && t.charCodeAt(i - 1) === 47)) return false;',
    to: '} else if (c !== 42) return false;',
  },
  {
    name: 'sure: an escape inside a string is not skipped',
    file: GATE,
    from: `if (e === 92) {
          const x = t.charCodeAt(++j);
          if (!(x >= 0) || isBreak(x)) return false;
        } else if (isBreak(e)) return false;`,
    to: 'if (isBreak(e)) return false;',
  },
  {
    name: 'judge: the marks are a fixed word',
    file: JUDGE,
    from: "const mark = `k${Array.from(numbers, (n) => n.toString(36)).join('')}`;",
    to: "const mark = 'k';",
  },
  {
    name: 'judge: no mark before the text',
    file: JUDGE,
    from: 'return value.startsWith(first) && value.endsWith(last);',
    to: 'return value.endsWith(last);',
  },
  {
    name: 'judge: no mark after the text',
    file: JUDGE,
    from: 'return value.startsWith(first) && value.endsWith(last);',
    to: 'return value.startsWith(first);',
  },
  {
    name: 'judge: every text is asked as a custom property',
    file: JUDGE,
    from: "const property = strict ? 'color' : `--${mark}`;",
    to: 'const property = `--${mark}`;',
  },
  {
    name: 'ask: a last backslash is let through',
    file: GATE,
    from: 'if (endsInEscape(text) || SLOT_MARK.test(text)) return false;',
    to: 'if (SLOT_MARK.test(text)) return false;',
  },
  {
    name: 'fits: a selector may begin with "--"',
    file: GATE,
    from: "(head !== '' || !/^\\s*[-\\\\/@]/.test(text)) &&",
    to: '',
  },
  {
    name: 'fits: a selector may hold an @',
    file: GATE,
    from: "((head !== '' || !text.includes('@')) && ask(text, true))",
    to: 'ask(text, true)',
  },
];
