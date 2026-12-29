import { COLOR_WORDS, parseColor } from '../color/parse.ts';

// Helpers that prepare text. None of them decides what is safe: that is the gate (R55).
// A backslash and the character after it are one unit everywhere (R53).

export const COLOR_FUNCTIONS = new Set(
  'rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix light-dark contrast-color'.split(' '),
);

/** Index just behind the string that starts at `open`. */
function skipString(text: string, open: number): number {
  const quote = text[open];
  let i = open + 1;
  while (i < text.length && text[i] !== quote) i += text[i] === '\\' ? 2 : 1;
  return i + 1;
}

/** Index of the bracket that closes the one at `open`, or the length of the text. */
export function matchParen(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') i++;
    else if (c === '"' || c === "'") i = skipString(text, i) - 1;
    else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i;
  }
  return text.length;
}

/** True when the last backslash would take the character written after the text. */
export function endsInEscape(text: string): boolean {
  let slashes = 0;
  while (text[text.length - 1 - slashes] === '\\') slashes++;
  return slashes % 2 === 1;
}

/** trim() that does not cut an escaped space in half. */
export function tidy(text: string): string {
  const out = text.trim();
  return endsInEscape(out) ? out + ' ' : out;
}

/** Splits at top level commas, or at top level white space. */
export function splitTop(text: string, separator: ',' | ' '): string[] {
  // most selectors are only one
  if (separator === ',' && !text.includes(',')) return text.trim() ? [tidy(text)] : [];
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  const push = (end: number) => {
    const part = text.slice(start, end);
    if (part.trim()) out.push(tidy(part));
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === '\\') i++;
    else if (c === '"' || c === "'") i = skipString(text, i) - 1;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (depth === 0 && (separator === ',' ? c === ',' : /\s/.test(c))) {
      push(i);
      start = i + 1;
    }
  }
  push(text.length);
  return out;
}

/** Index of the first comma outside strings and brackets, or -1. */
export function topComma(text: string): number {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') i++;
    else if (c === '"' || c === "'") i = skipString(text, i) - 1;
    else if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === ',' && depth === 0) return i;
  }
  return -1;
}

/**
 * One CSS escape outside strings. 6 hex digits, or fewer with no digit behind them: there is one
 * way to read each escape, so a pattern that repeats it never backtracks.
 */
export const ESCAPE = String.raw`\\(?:(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{1,5}(?![0-9a-fA-F]))(?:\r\n|[ \t\n\r\f])?|[^0-9a-fA-F\n\r\f])`;
const VAR_NAME = new RegExp(String.raw`^--(?:[\w-]|[^\x00-\x7f]|${ESCAPE})+$`);
const OURS = /^--(?:.+--dm(?:bg[ci]?|fg|bdc?)$|dm--)/;

/** The property name in the text between the brackets of a var(), or '' when there is none (R55). */
export function nameIn(inner: string): string {
  const comma = topComma(inner);
  const name = tidy(comma < 0 ? inner : inner.slice(0, comma));
  return VAR_NAME.test(name) ? name : '';
}

/** The property name of a var() token, or ''. */
export const varName = (token: string) => nameIn(token.slice(4, -1));

/** True for the names that the engine itself writes (R16). */
export const isOurs = (name: string) => name.includes('--dm') && OURS.test(name);

export const isVarToken = (token: string) =>
  /^var\(/i.test(token) && matchParen(token, 3) === token.length - 1;

export const isImageToken = (token: string) =>
  /^(?:url|image|image-set|-webkit-image-set|cross-fade|element|paint|(?:repeating-)?(?:linear|radial|conic)-gradient)\(/i.test(
    token,
  );

export function isColorToken(token: string): boolean {
  const call = /^([a-z-]+)\(/i.exec(token);
  if (call) return COLOR_FUNCTIONS.has(call[1]!.toLowerCase());
  return COLOR_WORDS.has(token.toLowerCase()) || parseColor(token) !== null;
}

const COMMENTS =
  /"(?:[^"\\]|\\[\s\S])*"?|'(?:[^'\\]|\\[\s\S])*'?|\\[\s\S]|\burl\((?!\s*["'])(?:[^)\\]|\\[\s\S])*|\/\*[\s\S]*?(?:\*\/|$)/gi;

/** Replaces comments with a space. Strings, escapes and bare urls stay as they are. */
export const stripComments = (text: string) =>
  text.includes('/*') ? text.replace(COMMENTS, (m) => (m.startsWith('/*') ? ' ' : m)) : text;

/** CSSOM "serialize a string" (R51). */
export const cssString = (value: string) =>
  `"${value
    .replace(/[\\"]/g, '\\$&')
    .replace(/[\x00-\x1f\x7f]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `)}"`;

/** CSSOM "serialize an identifier": the same as CSS.escape(). */
export function escapeIdent(name: string): string {
  if (/^(?:--|-?[a-z_])[\w-]*$/i.test(name)) return name;
  if (name === '-') return '\\-';
  return name
    .replace(/[\x00-\x2c./:-@[-^`{-\x7f]/g, (c) => {
      const code = c.charCodeAt(0);
      if (code === 0) return '\ufffd';
      return code < 32 || code === 127 ? `\\${code.toString(16)} ` : `\\${c}`;
    })
    .replace(/^-?\d/, (m) => `${m.slice(0, -1)}\\3${m.slice(-1)} `);
}

/** Resolves CSS escapes the way the browser does. */
export const cssUnescape = (text: string) =>
  text.replace(
    /\\(?:([0-9a-f]{1,6})(?:\r\n|[ \t\n\r\f])?|(\r\n|[\n\r\f])|([\s\S]))/gi,
    (_all, hex?: string, newline?: string, char?: string) => {
      if (newline) return '';
      if (char) return char;
      const code = parseInt(hex!, 16);
      const valid = code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff);
      return valid ? String.fromCodePoint(code) : '\ufffd';
    },
  );

/** The declarations of a serialised declaration block, as text. */
export function declList(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') i++;
    else if (c === '"' || c === "'") i = skipString(text, i) - 1;
    else if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 1;
    } else if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === ';' && depth <= 0) {
      out.push(text.slice(start, i));
      start = i + 1;
    }
  }
  out.push(text.slice(start));
  return out.map(tidy).filter(Boolean);
}

const URL_TOKEN = new RegExp(
  String.raw`^url\(\s*(?:"((?:[^"\\]|\\[\s\S])*)"|'((?:[^'\\]|\\[\s\S])*)'|((?:[^\s"'()\\]|${ESCAPE})*))\s*\)$`,
  'i',
);

/** The unescaped argument of a whole url() token, or null. */
export function urlArgument(token: string): string | null {
  const m = URL_TOKEN.exec(token);
  return m && cssUnescape(m[1] ?? m[2] ?? m[3]!);
}

/** One whole url() token in, one with an absolute URL out (R11, R54). */
export const absolutizer = (base: string) => (token: string) => {
  const url = urlArgument(token);
  if (!url || /^(?:data:|#)/i.test(url)) return token;
  try {
    return `url(${cssString(new URL(url, base).href)})`;
  } catch {
    return token;
  }
};
