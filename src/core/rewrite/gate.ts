import { endsInEscape } from './tokens.ts';

// The output gate (docs/REWRITE-RULES.md section 17). Page text is closed when a CSS parser that
// meets it between two tokens reads it to its end and is left where it began. Everything that is
// put into a mirror passes here. A change to this file runs `pnpm test:gate`.

/** Asks the browser's parser whether a text is closed. */
export type Judge = (text: string, strict: boolean) => boolean;

// 0 nothing here, 1 ( [, 2 ) ], 3 a quote, 4 a backslash, 5 not decided here
const KIND = new Uint8Array(128);
const kind = (chars: string, value: number) => {
  for (const c of chars) KIND[c.charCodeAt(0)] = value;
};
kind('([', 1);
kind(')]', 2);
kind('"\'', 3);
kind('\\', 4);
kind('{};@<*', 5);
kind('\x01\x02\x03', 5); // the marks of our slots: page text must not hold them

// characters that mean the same inside a url token and inside a function
const PLAIN = new Uint8Array(128);
for (const c of 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._~:/?#&=%+,;@!$*-') {
  PLAIN[c.charCodeAt(0)] = 1;
}

const OPEN = new Uint8Array(64);
const isHex = (c: number) => (c >= 48 && c <= 57) || ((c | 32) >= 97 && (c | 32) <= 102);
// a line end, or a mark of our slots
const isBreak = (c: number) => c === 10 || c === 13 || c === 12 || (c > 0 && c < 4);
const isNameChar = (c: number) =>
  c > 127 ||
  c === 45 ||
  c === 95 ||
  c === 0 ||
  (c >= 48 && c <= 57) ||
  ((c | 32) >= 97 && (c | 32) <= 122);

/** True: closed in every way of reading the text. False: not decided here (R52). */
export function sure(t: string): boolean {
  const n = t.length;
  let depth = 0;
  let escaped = -1;
  for (let i = 0; i < n; i++) {
    const c = t.charCodeAt(i);
    if (c > 127) continue;
    const k = KIND[c];
    if (k === 0) continue;
    if (k === 1) {
      if (depth === 64) return false;
      if (c === 40) {
        // an escape in the name before "(": it may spell url
        if (escaped >= 0) {
          let j = i;
          while (j > escaped && isNameChar(t.charCodeAt(j - 1))) j--;
          if (j === escaped) return false;
        }
        const url =
          i > 2 &&
          (t.charCodeAt(i - 1) | 32) === 108 &&
          (t.charCodeAt(i - 2) | 32) === 114 &&
          (t.charCodeAt(i - 3) | 32) === 117;
        if (url) {
          let j = i + 1;
          let q = t.charCodeAt(j);
          while (q === 32 || q === 9 || q === 10) q = t.charCodeAt(++j);
          if (q !== 34 && q !== 39) {
            // one token up to ")" or a function: only text that is closed both ways
            for (j = i + 1; j < n; j++) {
              const e = t.charCodeAt(j);
              if (e === 41) break;
              if (e > 127 || !PLAIN[e] || (e === 42 && t.charCodeAt(j - 1) === 47)) return false;
            }
            if (j >= n) return false;
            i = j;
            continue;
          }
        }
      }
      OPEN[depth++] = c;
    } else if (k === 2) {
      if (depth === 0 || OPEN[--depth] !== (c === 41 ? 40 : 91)) return false;
    } else if (k === 3) {
      let j = i + 1;
      for (; j < n; j++) {
        const e = t.charCodeAt(j);
        if (e === c) break;
        if (e === 92) {
          const x = t.charCodeAt(++j);
          if (!(x >= 0) || isBreak(x)) return false;
        } else if (isBreak(e)) return false;
      }
      if (j >= n) return false;
      i = j;
    } else if (k === 4) {
      const x = t.charCodeAt(i + 1);
      if (!(x >= 0) || isBreak(x)) return false;
      if (isHex(x)) {
        let j = i + 2;
        const stop = Math.min(n, i + 7);
        while (j < stop && isHex(t.charCodeAt(j))) j++;
        const w = t.charCodeAt(j);
        if (w === 13 || w === 12) return false;
        i = w === 32 || w === 9 || w === 10 ? j : j - 1;
      } else i++;
      escaped = i + 1;
    } else if (c === 60) {
      // "<" alone is a comparison in a media query, "<!--" is one token
      const cdo =
        t.charCodeAt(i + 1) === 33 && t.charCodeAt(i + 2) === 45 && t.charCodeAt(i + 3) === 45;
      if (cdo) return false;
    } else if (c !== 42 || (i > 0 && t.charCodeAt(i - 1) === 47)) return false;
  }
  return depth === 0;
}

export type Gate = {
  /** Declarations and blocks that were refused. */
  unclosed: number;
  /** Questions put to the parser. */
  asked: number;
  closed(text: string, strict: boolean): boolean;
  /** Checks a prelude. `head` is our own keyword with its space, or '' for a selector. */
  fits(head: string, text: string): boolean;
  /** One block: our keyword, the page's text, checked content. '' when the text does not fit. */
  wrap(head: string, text: string, inner: string): string;
  /** Checks one declaration, the property name included. */
  whole(declaration: string): boolean;
};

const SLOT_MARK = /[\x01-\x03]/;
const IMPORTANT = '!important';

export function makeGate(judge: Judge): Gate {
  const gate: Gate = {
    unclosed: 0,
    asked: 0,
    closed: (text, strict) => sure(text) || ask(text, strict),
    fits: (head, text) =>
      // without our keyword in front the text must not begin an at-rule or a declaration
      (head !== '' || !/^\s*[-\\/@]/.test(text)) &&
      (sure(text) || ((head !== '' || !text.includes('@')) && ask(text, true))),
    wrap(head, text, inner) {
      if (gate.fits(head, text)) return `${head}${text}{${inner}}`;
      gate.unclosed++;
      return '';
    },
    whole: (text) =>
      sure(text) ||
      ask(
        text.endsWith(IMPORTANT) ? text.slice(0, -IMPORTANT.length) : text,
        !text.startsWith('--'),
      ),
  };
  const ask: Judge = (text, strict) => {
    if (endsInEscape(text) || SLOT_MARK.test(text)) return false;
    gate.asked++;
    return judge(text, strict);
  };
  return gate;
}
