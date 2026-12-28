// Reference engine (spike v2). Runs inside the page via page.evaluate. NOT production code.
// It exists to prove the rewrite rules of docs/REWRITE-RULES.md on real pages and to produce test vectors.
//   literal colours  -> computed here (OKLCH maths), emitted as rgb()/rgba()
//   dynamic colours  -> CSS relative colour syntax, the browser computes them
//   custom properties-> "companion" properties (--x--dmbg / --dmfg / --dmbd) defined next to the original
(() => {
  const P = { A: 0.182, K: 0.6, M: 0.5, BC: 0.8, T: 0.93, S: 0.3, FC: 0.17, FU: 10, B0: 0.62, B1: 0.34, DC: 0.8, BW: 10, ...(window.__dmParamOverride || {}) };

  // ---------- colour maths (sRGB <-> OKLCH, hue in radians) ----------
  const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const toGam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  function rgb2oklch(r, g, b) {
    r = toLin(r); g = toLin(g); b = toLin(b);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return [L, Math.hypot(A, B), Math.atan2(B, A)];
  }
  function oklch2rgb(L, C, h) {
    const a = C * Math.cos(h), b = C * Math.sin(h);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      toGam(clamp01(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)),
      toGam(clamp01(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)),
      toGam(clamp01(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)),
    ];
  }

  // ---------- role transforms: JS form and the equivalent CSS relative-colour form ----------
  const ROLE = {
    bg([L, C, h]) { const top = P.A + P.K * (1 - L) + P.M * C; const d = Math.max(0, L - top); return [Math.min(L, top), C * (1 - Math.min(1 - P.BC, d)), h]; },
    fg([L, C, h]) { const low = P.T - P.S * L; const u = Math.max(0, L - low); return [Math.max(L, low), Math.min(C, P.FC + P.FU * u), h]; },
    bd([L, C, h]) { // neutral: inverted lightness. vivid (weight w): never darker than the background role would make it
      const inv = P.B0 - P.B1 * L; const top = P.A + P.K * (1 - L) + P.M * C; const w = Math.min(1, C * P.BW); const d = Math.max(0, L - top);
      return [inv + w * Math.max(0, Math.min(L, top) - inv), C * (P.DC + w * (1 - Math.min(1 - P.BC, d) - P.DC)), h];
    },
  };
  const f4 = (x) => +x.toFixed(4);
  const RCS = {
    bg: (x) => `oklch(from ${x} min(l, ${f4(P.A + P.K)} - ${P.K} * l + ${P.M} * c) calc(c * (1 - clamp(0, ${f4(1 + P.K)} * l - ${P.M} * c - ${f4(P.A + P.K)}, ${f4(1 - P.BC)}))) h / alpha)`,
    fg: (x) => `oklch(from ${x} max(l, ${P.T} - ${P.S} * l) min(c, ${P.FC} + ${P.FU} * max(0, ${f4(1 + P.S)} * l - ${P.T})) h / alpha)`,
    bd: (x) => { const w = `min(1, c * ${P.BW})`; return `oklch(from ${x} calc(${P.B0} - ${P.B1} * l + ${w} * max(0, min(l, ${f4(P.A + P.K)} - ${P.K} * l + ${P.M} * c) - ${P.B0} + ${P.B1} * l)) calc(c * (${P.DC} + ${w} * (${f4(1 - P.DC)} - clamp(0, ${f4(1 + P.K)} * l - ${P.M} * c - ${f4(P.A + P.K)}, ${f4(1 - P.BC)})))) h / alpha)`; },
  };

  // ---------- literal colour parsing -> [L, C, h, alpha] ----------
  const NAMED = (() => {
    const c = document.createElement('canvas').getContext('2d'); const cache = new Map();
    return (name) => {
      if (cache.has(name)) return cache.get(name);
      c.fillStyle = '#010203'; c.fillStyle = name; const v = c.fillStyle;
      const out = v === '#010203' ? null : v; cache.set(name, out); return out;
    };
  })();
  const NUM = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
  const num = (t, pctOf) => (t === 'none' ? 0 : t.endsWith('%') ? (NUM.test(t.slice(0, -1)) ? (parseFloat(t) / 100) * pctOf : NaN) : NUM.test(t) ? parseFloat(t) : NaN);
  const frac = (t) => (t === 'none' ? 0 : NUM.test(t.replace(/%$/, '')) ? parseFloat(t) / 100 : NaN); // "50%" or "50" -> 0.5
  const angle = (t) => { if (t === 'none') return 0; const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(deg|rad|grad|turn)?$/i.exec(t); if (!m) return NaN; const v = parseFloat(m[1]); const u = (m[2] || 'deg').toLowerCase(); return u === 'deg' ? v : u === 'rad' ? (v * 180) / Math.PI : u === 'grad' ? v * 0.9 : v * 360; };
  function hsl2rgb(h, s, l) { h = ((h % 360) + 360) % 360; const k = (n) => (n + h / 30) % 12; const a = s * Math.min(l, 1 - l); const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)); return [f(0), f(8), f(4)]; }
  function parseColor(s) {
    s = s.trim().toLowerCase(); let m;
    if (s[0] === '#') {
      let h = s.slice(1); if (!/^[0-9a-f]+$/.test(h)) return null;
      if (h.length === 3 || h.length === 4) h = [...h].map((x) => x + x).join('');
      if (h.length !== 6 && h.length !== 8) return null;
      const n = (i) => parseInt(h.slice(i, i + 2), 16) / 255;
      return [...rgb2oklch(n(0), n(2), n(4)), h.length === 8 ? n(6) : 1];
    }
    if ((m = /^(rgba?|hsla?|hwb|oklch|oklab)\(([^()]*)\)$/.exec(s))) {
      const a = m[2].trim().split(/\s*[,/]\s*|\s+/).filter(Boolean); if (a.length < 3 || a.length > 4) return null;
      const alpha = a.length === 4 ? clamp01(num(a[3], 1)) : 1; if (Number.isNaN(alpha)) return null;
      const f = m[1]; let r;
      if (f === 'rgb' || f === 'rgba') r = [num(a[0], 255) / 255, num(a[1], 255) / 255, num(a[2], 255) / 255];
      else if (f === 'hsl' || f === 'hsla') r = hsl2rgb(angle(a[0]), clamp01(frac(a[1])), clamp01(frac(a[2])));
      else if (f === 'hwb') { let w = frac(a[1]), b = frac(a[2]); if (w + b > 1) { const t = w + b; w /= t; b /= t; } r = hsl2rgb(angle(a[0]), 1, 0.5).map((x) => x * (1 - w - b) + w); }
      else if (f === 'oklch') { const v = [num(a[0], 1), num(a[1], 0.4), (angle(a[2]) * Math.PI) / 180]; return v.some(Number.isNaN) ? null : [clamp01(v[0]), Math.max(0, v[1]), v[2], alpha]; }
      else { const v = [num(a[0], 1), num(a[1], 0.4), num(a[2], 0.4)]; return v.some(Number.isNaN) ? null : [clamp01(v[0]), Math.hypot(v[1], v[2]), Math.atan2(v[2], v[1]), alpha]; }
      if (r.some(Number.isNaN)) return null;
      return [...rgb2oklch(clamp01(r[0]), clamp01(r[1]), clamp01(r[2])), alpha];
    }
    if (/^[a-z]+$/.test(s) && !KEEP.has(s)) { const v = NAMED(s); if (v) return parseColor(v); }
    return null;
  }
  const SYSTEM = ['canvas', 'canvastext', 'linktext', 'visitedtext', 'activetext', 'buttonface', 'buttontext', 'buttonborder', 'field', 'fieldtext', 'highlight', 'highlighttext', 'selecteditem', 'selecteditemtext', 'mark', 'marktext', 'graytext', 'accentcolor', 'accentcolortext'];
  const CSSWIDE = new Set(['inherit', 'initial', 'unset', 'revert', 'revert-layer']);
  const KEEP = new Set([...CSSWIDE, 'none', 'auto', 'transparent', 'currentcolor', ...SYSTEM]);
  const stats = { literal: 0, dynamic: 0, rules: 0, mirrored: 0, companions: 0, lost: 0, recovered: 0, lineBg: 0, lineFg: 0, lineKeep: 0, unscoped: 0, unclosed: 0, asked: 0 };
  const memo = new Map();
  function literalOut(src, role) { // colour text -> transformed rgb()/rgba() text, or null
    const key = role + src; if (memo.has(key)) return memo.get(key);
    const p = parseColor(src); let out = null;
    if (p) { const [r, g, b] = oklch2rgb(...ROLE[role](p)); const to = (x) => Math.round(x * 255); out = p[3] < 1 ? `rgba(${to(r)}, ${to(g)}, ${to(b)}, ${f4(p[3])})` : `rgb(${to(r)}, ${to(g)}, ${to(b)})`; }
    memo.set(key, out); return out;
  }

  // ---------- value rewriter: finds colour tokens and var() anywhere outside url() and strings ----------
  const COLOR_FNS = new Set(['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color', 'color-mix', 'light-dark', 'contrast-color']);
  const isIdentChar = (c) => /[a-zA-Z0-9_-]/.test(c);
  // Page text is only ever cut between tokens: a backslash and the character after it are one unit, inside and outside strings.
  const cssString = (v) => '"' + v.replace(/[\\"]/g, '\\$&').replace(/[\u0000-\u001f\u007f]/g, (c) => '\\' + c.charCodeAt(0).toString(16) + ' ') + '"'; // CSSOM "serialize a string": a raw newline, CR or FF would end the string
  const tidy = (v) => { const t = v.trim(); if (t.charCodeAt(t.length - 1) !== 92) return t; let k = 0; while (t[t.length - 1 - k] === '\\') k++; return k % 2 ? t + ' ' : t; }; // trim() must not cut an escaped space in half
  const COMMENTS = /"(?:[^"\\]|\\[\s\S])*"?|'(?:[^'\\]|\\[\s\S])*'?|\\[\s\S]|\burl\(\s*(?!["'])[^)\\]*(?:\\[\s\S][^)\\]*)*\)|\/\*[\s\S]*?(?:\*\/|$)/gi;
  const uncomment = (t) => (t.includes('/*') ? t.replace(COMMENTS, (m) => (m.charCodeAt(0) === 47 ? ' ' : m)) : t); // comments out of value text; strings, escapes and unquoted urls are left alone
  const VAR_NAME = /^--(?:[\w-]|[^\x00-\x7f]|\\(?:[0-9a-fA-F]{1,6}[ \t]?|[^\n\r\f0-9a-fA-F]))+$/; // a whole custom property name, escapes allowed
  const topComma = (t) => { let d = 0; for (let i = 0; i < t.length; i++) { const c = t[i]; if (c === '\\') i++; else if (c === '"' || c === "'") { for (i++; i < t.length && t[i] !== c; i++) if (t[i] === '\\') i++; } else if (c === '(' || c === '[' || c === '{') d++; else if (c === ')' || c === ']' || c === '}') d--; else if (c === ',' && d === 0) return i; } return -1; }; // first comma outside strings and brackets
  // What may be written. Page text is closed when a CSS parser that meets it between two tokens reads it to its end and is
  // left where it began: nothing open, nothing closed, no ';' at the top level. Rules are put together from closed pieces
  // only, so a mirror holds the rules the walker wrote and no others. The engine does not model the parser: sure() answers
  // when every way of reading the text agrees, and for the rest the browser's own parser is the judge.
  const KIND = new Uint8Array(128); // 0 means nothing here, 1 ( [, 2 ) ], 3 a quote, 4 a backslash, 5 not decided here
  for (const ch of '([') KIND[ch.charCodeAt(0)] = 1; for (const ch of ')]') KIND[ch.charCodeAt(0)] = 2; for (const ch of '"\'') KIND[ch.charCodeAt(0)] = 3; KIND[92] = 4; for (const ch of '{};@<*') KIND[ch.charCodeAt(0)] = 5;
  const PLAIN = new Uint8Array(128); // means the same inside url( ) and inside a function
  for (const ch of 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._~:/?#&=%+,;@!$*-') PLAIN[ch.charCodeAt(0)] = 1;
  const DEPTH = new Uint8Array(64);
  const isHex = (c) => (c >= 48 && c <= 57) || ((c | 32) >= 97 && (c | 32) <= 102);
  const inName = (c) => c > 127 || c === 45 || c === 95 || c === 0 || (c >= 48 && c <= 57) || ((c | 32) >= 97 && (c | 32) <= 122);
  const lineEnd = (c) => c === 10 || c === 13 || c === 12;
  function sure(t) { // true: closed, with no { } ; @ <!-- and no comment outside strings. false: not decided here
    const n = t.length; let d = 0; let esc = -1;
    for (let i = 0; i < n; i++) {
      const c = t.charCodeAt(i); if (c > 127) continue;
      const k = KIND[c]; if (k === 0) continue;
      if (k === 1) {
        if (d === 64) return false;
        if (c === 40) {
          if (esc >= 0) { let j = i; while (j > esc && inName(t.charCodeAt(j - 1))) j--; if (j === esc) return false; } // an escape in the name before "(": it may spell url
          if (i > 2 && (t.charCodeAt(i - 1) | 32) === 108 && (t.charCodeAt(i - 2) | 32) === 114 && (t.charCodeAt(i - 3) | 32) === 117) { // "url(": one token up to ")" or a function, the name before it decides
            let j = i + 1; let q = t.charCodeAt(j); while (q === 32 || q === 9 || q === 10) q = t.charCodeAt(++j);
            if (q !== 34 && q !== 39) { for (j = i + 1; j < n; j++) { const e = t.charCodeAt(j); if (e === 41) break; if (e > 127 || !PLAIN[e] || (e === 42 && t.charCodeAt(j - 1) === 47)) return false; } if (j >= n) return false; i = j; continue; }
          }
        }
        DEPTH[d++] = c;
      } else if (k === 2) { if (d === 0 || DEPTH[--d] !== (c === 41 ? 40 : 91)) return false; } // ) ] in the order they were opened
      else if (k === 3) { let j = i + 1; for (; j < n; j++) { const e = t.charCodeAt(j); if (e === c) break; if (e === 92) { const x = t.charCodeAt(++j); if (!(x >= 0) || lineEnd(x)) return false; } else if (lineEnd(e)) return false; } if (j >= n) return false; i = j; }
      else if (k === 4) { // an escape: the backslash and all it takes
        const x = t.charCodeAt(i + 1); if (!(x >= 0) || lineEnd(x)) return false;
        if (isHex(x)) { let j = i + 2; const stop = Math.min(n, i + 7); while (j < stop && isHex(t.charCodeAt(j))) j++; const w = t.charCodeAt(j); if (w === 13 || w === 12) return false; i = w === 32 || w === 9 || w === 10 ? j : j - 1; } else i++;
        esc = i + 1;
      } else if (c === 60) { if (t.charCodeAt(i + 1) === 33 && t.charCodeAt(i + 2) === 45 && t.charCodeAt(i + 3) === 45) return false; } // "<" alone is a comparison in a media query, "<!--" is one token
      else if (c !== 42 || (i > 0 && t.charCodeAt(i - 1) === 47)) return false; // a brace, a semicolon, an @, a comment
    }
    return d === 0;
  }
  const MARK = 'k' + Array.from(crypto.getRandomValues(new Uint32Array(3)), (x) => x.toString(36)).join(''); // the page cannot know it, so it cannot write the marks below
  const lab = new CSSStyleSheet(); // adopted nowhere: only read
  function judge(t, strict) { // the text sits whole between two marks in the value of one declaration, and the rule after it is still there
    let k = 0; while (t.charCodeAt(t.length - 1 - k) === 92) k++; if (k & 1) return false; // a last backslash would take the character written after the text
    stats.asked++;
    const prop = strict ? 'color' : `--${MARK}`; // a property that is not custom refuses a {} block next to other text
    try {
      lab.replaceSync(`a{${prop}:var(--${MARK}a) ${t} var(--${MARK}b)}${MARK}{}`);
      const r = lab.cssRules; if (r.length !== 2 || r[1].selectorText !== MARK) return false;
      const v = r[0].style.getPropertyValue(prop);
      return v.startsWith(`var(--${MARK}a)`) && v.endsWith(`var(--${MARK}b)`);
    } catch { return false; }
  }
  const closed = (t, strict) => sure(t) || judge(t, strict); // strict (everything but a custom property): a top-level {} block is refused too
  // A prelude. Without a keyword of ours in front, the text must not begin an at-rule, nor a custom property (inside a style rule "--x:y{}" is a declaration)
  const fits = (head, text) => (head || !/^\s*[-\\/@]/.test(text)) && (sure(text) || ((head || !text.includes('@')) && judge(text, true)));
  const wrap = (head, text, inner) => { if (fits(head, text)) return `${head}${text}{${inner}}`; stats.unclosed++; return ''; }; // every block the engine writes: its own keyword, the page's text, the content
  const whole = (list, from) => { // declarations, from index `from`: each one closed, our own !important apart
    for (let k = from; k < list.length; k++) { const d = list[k]; if (sure(d)) continue; if (!judge(d.endsWith('!important') ? d.slice(0, -10) : d, d.charCodeAt(0) !== 45 || d.charCodeAt(1) !== 45)) return false; }
    return true;
  };
  const propName = (p) => (/^[\w-]+$/.test(p) ? p : CSS.escape(p)); // CSSOM gives a custom property name unescaped
  function declList(text) { // a declaration block as the browser serialises it -> its declarations. A piece cut in the wrong place is not closed, and is refused when it is written
    const out = []; let depth = 0; let start = 0;
    for (let i = 0; i < text.length; i++) { const c = text[i];
      if (c === '\\') i++;
      else if (c === '"' || c === "'") { for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++; }
      else if (c === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2); i = e < 0 ? text.length : e + 1; }
      else if (c === '(' || c === '[' || c === '{') depth++; else if (c === ')' || c === ']' || c === '}') depth--;
      else if (c === ';' && depth <= 0) { out.push(text.slice(start, i)); start = i + 1; } }
    out.push(text.slice(start)); return out.map(tidy).filter(Boolean);
  }
  function matchParen(t, open) { let d = 0, q = null; for (let j = open; j < t.length; j++) { const c = t[j]; if (c === '\\') { j++; continue; } if (q) { if (c === q) q = null; continue; } if (c === '"' || c === "'") q = c; else if (c === '(') d++; else if (c === ')' && --d === 0) return j; } return t.length - 1; }
  function splitTop(v, sep) { // split at depth 0, sep ',' or ' '
    const out = []; let depth = 0, cur = '', q = null;
    for (let i = 0; i < v.length; i++) { const ch = v[i];
      if (ch === '\\') { cur += ch + (v[++i] ?? ''); continue; }
      if (q) { cur += ch; if (ch === q) q = null; continue; }
      if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
      if (ch === '(') depth++; if (ch === ')') depth--;
      if (depth === 0 && (sep === ' ' ? /\s/.test(ch) : ch === sep)) { if (cur.trim()) out.push(tidy(cur)); cur = ''; continue; }
      cur += ch; }
    if (cur.trim()) out.push(tidy(cur)); return out;
  }
  // rgb(R G B / var(--a)): literal channels, variable alpha -> transform channels, keep the alpha variable
  const ALPHA_VAR = /^rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)\s*[,/]\s*(var\([^()]*(?:\([^()]*\))?[^()]*\))\s*\)$/i;
  function colorFn(full, ctx) {
    const lit = literalOut(full, ctx.role);
    if (lit) { ctx.changed = true; stats.literal++; return lit; }
    const m = ALPHA_VAR.exec(full);
    if (m) { const base = literalOut(`rgb(${m[1]} ${m[2]} ${m[3]})`, ctx.role); if (base) { ctx.changed = true; stats.literal++; return base.replace(/^rgb\((\d+), (\d+), (\d+)\)$/, `rgb($1 $2 $3 / ${m[4]})`); } }
    ctx.changed = true; stats.dynamic++; return RCS[ctx.role](full);
  }
  function rwVar(inner, ctx, depth) {
    const cut = topComma(inner);
    const name = tidy(cut < 0 ? inner : inner.slice(0, cut)); const orig = `var(${inner})`;
    if (!VAR_NAME.test(name) || name.includes('--dm')) return orig; // not a name: the token is left as it is
    ctx.changed = true; stats.dynamic++;
    const sfx = '--dm' + ctx.role;
    if (ctx.mode === 'pure' && depth === 0) return `var(${name}${sfx}, ${RCS[ctx.role](orig)})`;
    const keep = cut < 0 ? orig : `var(${name}, ${rw(tidy(inner.slice(cut + 1)), ctx, depth + 1)})`;
    if (ctx.img && depth === 0) return `var(${name}--dmbgi, var(${name}${sfx}, ${keep}))`;
    return `var(${name}${sfx}, ${keep})`;
  }
  function rw(t, ctx, depth = 0) {
    let out = '', i = 0; const n = t.length;
    while (i < n) {
      const c = t[i];
      if (c === '\\') { let j = i + 2; while (j < n && (isIdentChar(t[j]) || t[j] === '\\')) j += t[j] === '\\' ? 2 : 1; out += t.slice(i, j); i = j; continue; } // an escape starts an identifier: copied whole, never read as a colour
      if (c === '"' || c === "'") { let j = i + 1; while (j < n && t[j] !== c) { if (t[j] === '\\') j++; j++; } out += t.slice(i, j + 1); i = j + 1; continue; }
      if (c === '#') {
        let j = i + 1; while (j < n && /[0-9a-fA-F]/.test(t[j])) j++; const len = j - i - 1;
        if ((len === 3 || len === 4 || len === 6 || len === 8) && !(j < n && isIdentChar(t[j]))) { const lit = literalOut(t.slice(i, j), ctx.role); if (lit) { ctx.changed = true; stats.literal++; out += lit; i = j; continue; } }
        out += c; i++; continue;
      }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(t[i + 1] || ''))) { let j = i; while (j < n && /[0-9.]/.test(t[j])) j++; while (j < n && /[a-zA-Z%]/.test(t[j])) j++; out += t.slice(i, j); i = j; continue; }
      if (/[a-zA-Z_]/.test(c) || (c === '-' && /[a-zA-Z_-]/.test(t[i + 1] || ''))) {
        let j = i; while (j < n && isIdentChar(t[j])) j++;
        if (t[j] === '\\') { while (j < n && (isIdentChar(t[j]) || t[j] === '\\')) j += t[j] === '\\' ? 2 : 1; out += t.slice(i, j); i = j; continue; } // an identifier with an escape in it is no colour keyword
        const ident = t.slice(i, j); const low = ident.toLowerCase();
        if (t[j] === '(') {
          const end = matchParen(t, j); const inner = t.slice(j + 1, end); const full = t.slice(i, end + 1);
          if (low === 'url') { const svg = svgData(full); if (svg) { ctx.changed = true; stats.literal++; out += svg; } else out += ctx.abs ? ctx.abs(full) : full; }
          else if (low === 'var') out += rwVar(inner, ctx, depth);
          else if (COLOR_FNS.has(low)) out += colorFn(full, ctx);
          else out += ident + '(' + rw(inner, ctx, depth + 1) + ')';
          i = end + 1; continue;
        }
        if (!ident.startsWith('--') && !KEEP.has(low) && /^[a-z]+$/.test(low) && NAMED(low)) { ctx.changed = true; stats.literal++; out += literalOut(low, ctx.role); }
        else out += ident;
        i = j; continue;
      }
      out += c; i++;
    }
    return out;
  }
  // url("data:image/svg+xml,...") icons (select arrows, check marks): paints inside the SVG text are ink
  const SVG_PAINT = /((?:fill|stroke|stop-color|color)\s*(?:=\s*["']?|:\s*))(#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z])|(?:rgb|hsl)a?\([^()]*\)|[a-zA-Z]+)/g;
  const cssUnescape = (t) => t.replace(/\\(?:([0-9a-fA-F]{1,6})(?:\r\n|[ \t\n\r\f])?|(\r\n|[\n\r\f])|([\s\S]))/g, (m, hex, nl, ch) => { if (nl) return ''; if (ch) return ch; const n = parseInt(hex, 16); return n === 0 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff) ? '\ufffd' : String.fromCodePoint(n); });
  function svgData(full) {
    if (full.length > 16384) return null;
    const m = /^url\(\s*(["']?)(data:image\/svg\+xml((?:;[^,]*)?),)([\s\S]*)\1\s*\)$/i.exec(full); if (!m) return null;
    const body = m[1] ? cssUnescape(m[4]) : m[4]; let svg;
    try { svg = /;base64/i.test(m[3]) ? new TextDecoder().decode(Uint8Array.from(atob(body.replace(/\s+/g, '')), (c) => c.charCodeAt(0))) : decodeURIComponent(body.replace(/%(?![0-9a-fA-F]{2})/g, '%25')); } catch { return null; }
    const open = svg.split(/(<mask\b[\s\S]*?<\/mask>)/i); // odd entries are masks: their paints are luminance, not colour, and stay
    const paints = new Map(); let dark = false; // canonical colour -> [L, C, h, alpha]
    for (let i = 0; i < open.length; i += 2) open[i].replace(SVG_PAINT, (all, pre, col) => { if (/^currentcolor$/i.test(col)) dark = true; else { const c = canon(col); if (c) paints.set(c, parseColor(col)); } return all; });
    if (paints.size > 3) return null; // more than 3 colours: a picture, not an icon
    const root = /<svg\b[^>]*>/i.exec(svg); if (!root) return null;
    const box = /\bviewBox\s*=\s*["']?\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)[\s,]+([\d.e]+)/i.exec(root[0]);
    if (box && (+box[1] > 3 * +box[2] || +box[2] > 3 * +box[1])) return null; // a band more than 3 times longer than high: a divider or a wave, not an icon
    const ink = literalOut('#000', 'fg'); // in an image currentColor and a missing paint are black
    const bare = open.length === 1 && !/\sfill\s*=/i.test(root[0]); // no fill on the root (and no mask that would inherit one): shapes without a paint are black
    if (bare && !/<g\b[^>]*\sfill\s*=|<style\b/i.test(svg) && /<(?:path|circle|rect|ellipse|polygon|polyline|text)\b(?![^>]*[\s"';]fill\s*[=:])[^>]*>/i.test(svg)) dark = true;
    const pale = (c) => c[3] >= 0.5 && c[0] >= 0.8 && c[1] < 0.05;
    for (const c of paints.values()) if (c[3] >= 0.5 && c[0] < 0.6) dark = true;
    const flip = dark && [...paints.values()].some(pale); // dark and pale paints together: the pale ones go dark, so the icon keeps its inner contrast
    const paint = (all, pre, col) => { if (/^currentcolor$/i.test(col)) return pre + ink; const c = flip && parseColor(col); const lit = literalOut(col, c && pale(c) ? 'bg' : 'fg'); return lit ? pre + lit : all; };
    for (let i = 0; i < open.length; i += 2) open[i] = open[i].replace(SVG_PAINT, paint);
    let out = open.join('');
    if (bare) out = out.replace(/<svg\b/i, `<svg fill="${ink}"`); // shapes without a paint of their own inherit it
    return out === svg ? null : `url("data:image/svg+xml,${encodeURIComponent(out)}")`;
  }
  const pure = (value, role) => (KEEP.has(value.trim().toLowerCase()) ? value : rw(value, { role, mode: 'pure' }));
  const isColorTok = (tok) => { const l = tok.toLowerCase(); if (tok[0] === '#') return !!parseColor(tok); const m = /^([a-z-]+)\(/.exec(l); if (m) return COLOR_FNS.has(m[1]); return /^[a-z]+$/.test(l) && !KEEP.has(l) && !!NAMED(l); };
  const isImageTok = (tok) => /^(url|image|image-set|-webkit-image-set|cross-fade|element|paint|(repeating-)?(linear|radial|conic)-gradient)\(/i.test(tok);
  const isVarTok = (tok) => /^var\(/i.test(tok) && matchParen(tok, tok.indexOf('(')) === tok.length - 1;

  // ---------- custom property definition -> companion declarations ----------
  function companions(name, value, imp, abs) {
    const v = tidy(value); const out = []; if (!v || name.includes('--dm')) return out;
    const lit = literalOut(v, 'bg');
    if (lit) { out.push(`${name}--dmbg:${lit}${imp}`, `${name}--dmfg:${literalOut(v, 'fg')}${imp}`, `${name}--dmbd:${literalOut(v, 'bd')}${imp}`); stats.literal += 3; stats.companions++; out.lit = true; return out; } // one colour: built from numbers
    const layers = splitTop(v, ','); const lastToks = splitTop(layers[layers.length - 1] || '', ' ');
    const single = layers.length === 1 && lastToks.length === 1;
    const texts = {};
    for (const role of ['bg', 'fg', 'bd']) { const ctx = { role, mode: 'struct', abs }; texts[role] = rw(v, ctx); if (!ctx.changed) { texts.none = true; break; } }
    if (!texts.none) { for (const role of ['bg', 'fg', 'bd']) out.push(`${name}--dm${role}:${texts[role]}${imp}`); stats.companions++; }
    if (single) {
      if (isVarTok(v)) { const ref = varName(v); if (ref) for (const s of ['bgc', 'bgi', 'bdc']) out.push(`${name}--dm${s}:var(${ref}--dm${s})${imp}`); }
      return out;
    }
    const imgs = layers.map((layer) => splitTop(layer, ' ').find(isImageTok));
    if (imgs.some(Boolean)) out.push(`${name}--dmbgi:${imgs.map((t) => (t ? rw(t, { role: 'bg', mode: 'struct', abs }) : 'none')).join(', ')}${imp}`);
    const col = lastToks.filter(isColorTok).pop();
    if (col) { out.push(`${name}--dmbgc:${pure(col, 'bg')}${imp}`); if (layers.length === 1) out.push(`${name}--dmbdc:${pure(col, 'bd')}${imp}`); }
    return out;
  }

  // ---------- line colours: borders, outlines, and the background of shapes too small to hold text ----------
  // A colour alone cannot say whether a line is a quiet separator on a light surface or a mark on a dark one, so the
  // surface is looked up: the block's own background, else the nearest ancestor compound of the selector (for
  // ::before and ::after the originating element first) that sets a background in the same style sheet.
  const canon = (text) => { const p = parseColor(text); return p ? oklch2rgb(p[0], p[1], p[2]).map((x) => Math.round(x * 255)).join() + '/' + f4(p[3]) : null; };
  const sameColour = (a, b) => !!a && !!b && (a === b || (canon(a) !== null && canon(a) === canon(b)));
  const opaque = (text) => { const p = parseColor(text); return !!p && p[3] >= 0.95; };
  const stays = (text) => { const p = parseColor(text); return !!p && 1.6 * p[0] - 0.5 * p[1] <= 1.032; }; // not a light surface: the default background role darkens it by 0.25 at most. Fixed numbers, so the answer does not depend on settings
  const SURFACE_NAME = /(^|[-_])(bg|background|surface|canvas)([-_]|$)/i; // a variable named as a background is one
  function contextIndex(rules, idx = { bg: new Map() }) { // selector -> literal background, one per style sheet
    for (const rule of rules) { try {
      const name = rule.constructor.name;
      if (name === 'CSSStyleRule') { const v = rule.style.getPropertyValue('background-color').trim(); if (v && (isVarTok(v) || opaque(v))) for (const s of splitTop(rule.selectorText, ',')) idx.bg.set(s, v); }
      else if (name === 'CSSMediaRule') { const m = rule.media.mediaText; if (!m.includes('(') && !printOnly(m)) contextIndex(rule.cssRules, idx); } // a feature query can stop matching: its rules do not define a surface
      else if (name === 'CSSSupportsRule' || name === 'CSSLayerBlockRule') contextIndex(rule.cssRules, idx);
    } catch { /* unreadable rule */ } }
    return idx;
  }
  function cutLastCompound(s) { // '.a > .b .c' -> '.a > .b', '.a' -> ''
    let depth = 0;
    for (let i = s.length - 1; i > 0; i--) { const c = s[i];
      if (c === ')' || c === ']') depth++; else if (c === '(' || c === '[') depth--;
      else if (depth === 0 && /[\s>+~]/.test(c)) return s.slice(0, i).replace(/[\s>+~]+$/, ''); }
    return '';
  }
  function surfaceOf(selectorText, idx, own) { // background text of the surface the rule's elements sit on, or null. own: the same selector in another block counts
    if (!selectorText || !idx || !idx.bg.size) return null;
    let found = null;
    for (const sel of splitTop(selectorText, ',')) {
      const get = (t) => idx.bg.get(t) ?? idx.bg.get(t.replace(/(?::[a-z-]+(?:\([^()]*\))?)+$/i, '')); // also without trailing pseudo-classes (:hover, :checked, :not(.x))
      let hit = own ? idx.bg.get(sel) : undefined; let s = sel.replace(/::?(?:before|after)$/i, ''); if (hit === undefined && s !== sel) hit = get(s);
      while (hit === undefined && (s = cutLastCompound(s))) hit = get(s);
      if (hit === undefined || (found !== null && !sameColour(found, hit))) return null; // every selector of the list must agree
      found = hit;
    }
    return found;
  }
  const lenPx = (t) => { const m = /^(\d*\.?\d+)(px|rem)$/.exec(t.trim()); return m ? parseFloat(m[1]) * (m[2] === 'rem' ? 16 : 1) : NaN; };
  function lineEnv(style, sel, idx) { // what one declaration block says about its own surface and shape
    const bg = style.getPropertyValue('background-color').trim(); const has = !!bg && !KEEP.has(bg.toLowerCase());
    const w = lenPx(style.getPropertyValue('width')), h = lenPx(style.getPropertyValue('height')); let ctx;
    return {
      ownBg: has && (isVarTok(bg) || opaque(bg)) ? bg : '',
      covered: has || (!bg && /var\(/i.test(style.getPropertyValue('background'))), // own background of any kind hides the ancestors
      fg: style.getPropertyValue('color').trim(),
      rotated: /(^|[^\d.])(45|135|225|315)deg/.test(style.getPropertyValue('transform') + ' ' + style.getPropertyValue('rotate')),
      thin: (h > 0 && h <= 4) || (w > 0 && w <= 4) || (w > 0 && h > 0 && w <= 12 && h <= 12),
      ctx: (own) => (own ? surfaceOf(sel, idx, true) : ctx === undefined ? (ctx = surfaceOf(sel, idx)) : ctx),
    };
  }
  function lineRole(value, env, shape) { // role of a border colour, or of the background of a thin shape: bg, fg, bd or keep
    const v = value.trim(); if (KEEP.has(v.toLowerCase())) return 'bd';
    const S = shape ? env.ctx() : env.ownBg || (env.covered ? null : env.ctx(true));
    if (sameColour(v, S) || (!shape && isVarTok(v) && SURFACE_NAME.test(varName(v)))) { stats.lineBg++; return 'bg'; } // continues a surface
    if (!shape && sameColour(v, env.fg)) { stats.lineFg++; return 'fg'; } // a border that repeats the text colour (outline button)
    if (S && stays(S)) { stats.lineKeep++; return 'keep'; } // drawn for a surface that stays as it is
    if (!shape && env.rotated && !env.covered) { stats.lineFg++; return 'fg'; } // tick or chevron: rotated borders with no background of their own
    return 'bd';
  }
  const lineValue = (value, env) => { const r = lineRole(value, env, false); return r === 'keep' ? value : pure(value, r); };

  // ---------- declarations of one style block -> mirrored declarations ----------
  const PURE = { 'background-color': 'bg', 'accent-color': 'bg', color: 'fg', '-webkit-text-fill-color': 'fg', '-webkit-text-stroke-color': 'fg', 'caret-color': 'fg', 'text-decoration-color': 'fg', 'text-emphasis-color': 'fg', fill: 'fg', stroke: 'fg', 'stop-color': 'fg', 'flood-color': 'fg', 'lighting-color': 'fg', 'outline-color': 'bd', 'column-rule-color': 'bd' };
  const BD = /^border-(top|right|bottom|left|block-start|block-end|inline-start|inline-end)-color$/;
  const STRUCT = { 'box-shadow': 'bg', 'text-shadow': 'bg', 'scrollbar-color': 'bg' };
  const SIDES = ['top', 'right', 'bottom', 'left'].map((x) => `border-${x}-color`);
  const BD_LONG = { border: SIDES, 'border-color': SIDES, 'border-top': [SIDES[0]], 'border-right': [SIDES[1]], 'border-bottom': [SIDES[2]], 'border-left': [SIDES[3]],
    'border-block': ['border-block-start-color', 'border-block-end-color'], 'border-inline': ['border-inline-start-color', 'border-inline-end-color'],
    'border-block-color': ['border-block-start-color', 'border-block-end-color'], 'border-inline-color': ['border-inline-start-color', 'border-inline-end-color'],
    'border-block-start': ['border-block-start-color'], 'border-block-end': ['border-block-end-color'], 'border-inline-start': ['border-inline-start-color'], 'border-inline-end': ['border-inline-end-color'],
    outline: ['outline-color'], 'column-rule': ['column-rule-color'] };
  const FG_LONG = { 'text-decoration': ['text-decoration-color'], '-webkit-text-stroke': ['-webkit-text-stroke-color'], 'text-emphasis': ['text-emphasis-color'] };
  const SHORTHANDS = ['background', ...Object.keys(BD_LONG), ...Object.keys(FG_LONG)];
  const varName = (tok) => { const inner = tok.slice(4, -1); const cut = topComma(inner); const name = tidy(cut < 0 ? inner : inner.slice(0, cut)); return VAR_NAME.test(name) ? name : ''; }; // '' when the text before the comma is not a name
  function colourOfTokens(toks, role, comp, env) { // shorthand tokens -> colour expression or null
    const lit = toks.filter(isColorTok).pop(); if (lit) return env ? lineValue(lit, env) : pure(lit, role);
    const vars = toks.filter(isVarTok); const v = vars.pop(); if (!v) return null;
    const name = varName(v); if (!name) return null;
    stats.dynamic++;
    if (env && toks.length > 1) { const r = lineRole(v, env, false); if (r === 'keep') return v; if (r !== 'bd') return `var(${name}--dm${r}, ${RCS[r](v)})`; }
    return toks.length === 1 && comp ? `var(${name}--dm${comp}, var(${name}--dm${role}, ${RCS[role](v)}))` : `var(${name}--dm${role}, ${RCS[role](v)})`;
  }
  // shorthands holding var(): CSSOM gives the text only when the whole shorthand is still intact,
  // otherwise it comes from the stylesheet source text (lost[])
  function pendingShorthands(style, abs, pendingSet, lost, env) {
    const out = []; const sources = [];
    for (const sh of SHORTHANDS) { const text = style.getPropertyValue(sh); const v = tidy(uncomment(text)); if (v && /var\(/i.test(v) && closed(text, true)) sources.push({ prop: sh, value: v, imp: !!style.getPropertyPriority(sh) }); }
    if (lost) for (const c of lost) if (!sources.some((o) => o.prop === c.prop) && (c.ok ??= CSS.supports(c.prop, c.value))) { sources.push(c); stats.recovered++; } // text cut from the source is used only if the browser itself accepts it as this declaration
    let covered = false;
    for (const { prop, value, imp: important } of sources) {
      const imp = important ? '!important' : '';
      if (prop === 'background') {
        const layers = splitTop(value, ','); const last = splitTop(layers[layers.length - 1], ' ');
        if (pendingSet.has('background-color')) { covered = true; const col = colourOfTokens(last, 'bg', 'bgc'); if (col) out.push(`background-color:${col}${imp}`); }
        if (pendingSet.has('background-image')) {
          covered = true;
          if (layers.length === 1 && last.length === 1 && isVarTok(value)) { const name = varName(value); if (name) out.push(`background-image:var(${name}--dmbgi, var(${name}--dmbg, ${value}))${imp}`); }
          else {
            const per = layers.map((layer) => { const toks = splitTop(layer, ' '); return { img: toks.find(isImageTok), vars: toks.some(isVarTok) }; });
            if (per.some((p) => p.img && /gradient\(|^url\(\s*["']?data:image\/svg\+xml/i.test(p.img)) && !per.some((p) => p.vars && !p.img)) out.push(`background-image:${per.map((p) => (p.img ? rw(p.img, { role: 'bg', mode: 'struct', abs }) : 'none')).join(', ')}${imp}`);
          }
        }
        continue;
      }
      const longs = BD_LONG[prop] || FG_LONG[prop]; const role = BD_LONG[prop] ? 'bd' : 'fg';
      const targets = longs.filter((l) => pendingSet.has(l)); if (!targets.length) continue;
      covered = true;
      const toks = splitTop(value, ' ');
      if (prop.endsWith('-color') && prop !== 'outline-color') { // 1 to 4 colours, one per side
        const vals = toks.map((t) => (role === 'bd' ? lineValue(t, env()) : pure(t, role))); const pick = [0, vals.length > 1 ? 1 : 0, vals.length > 2 ? 2 : 0, vals.length > 3 ? 3 : vals.length > 1 ? 1 : 0];
        longs.forEach((l, i) => { if (pendingSet.has(l)) out.push(`${l}:${vals[longs.length === 4 ? pick[i] : Math.min(i, vals.length - 1)]}${imp}`); });
        continue;
      }
      const c = colourOfTokens(toks, role, role === 'bd' ? 'bdc' : null, role === 'bd' ? env() : null);
      if (c) for (const l of targets) out.push(`${l}:${c}${imp}`);
    }
    if (!covered && [...pendingSet].some((l) => l === 'background-color' || l === 'background-image' || /-color$/.test(l))) stats.lost++;
    return out;
  }
  function styleDecls(style, abs, lost, sel, idx) {
    const out = []; const pendingSet = new Set(); let clip = false; let facts; const env = () => facts || (facts = lineEnv(style, sel, idx)); // read lazily: most blocks have no line colour
    const mask = style.getPropertyValue('mask-image') || style.getPropertyValue('-webkit-mask-image'); const masked = mask ? mask !== 'none' : !!style.getPropertyValue('mask'); // an element painted through a mask: its background colour is the ink
    for (let i = 0; i < style.length; i++) {
      let from = out.length; // what is added from here on holds page text and is checked
      one: {
        const prop = style[i]; const value = uncomment(style.getPropertyValue(prop)); const imp = style.getPropertyPriority(prop) ? '!important' : '';
        if (prop.startsWith('--')) { const c = companions(propName(prop), value, imp, abs); out.push(...c); if (c.lit) from = out.length; break one; }
        if (value === '') { pendingSet.add(prop); break one; }
        if (prop === 'background-clip' || prop === '-webkit-background-clip') { if (/\btext\b/.test(value)) clip = true; break one; }
        if (prop === 'color-scheme') { out.push(`color-scheme:${CSSWIDE.has(value) ? value : 'dark'}${imp}`); from = out.length; break one; } // a CSS-wide keyword is copied, like every tracked declaration
        let role = PURE[prop] || (BD.test(prop) ? 'bd' : null);
        if (prop === 'background-color') role = masked ? 'fg' : env().thin ? lineRole(value, env(), true) : 'bg';
        else if (role === 'bd') role = lineRole(value, env(), false);
        if (role) {
          const lit = role === 'keep' ? null : literalOut(value, role);
          if (lit) { stats.literal++; out.push(`${prop}:${lit}${imp}`); from = out.length; break one; } // one colour: its text is built from numbers, nothing of the page is in it
          out.push(`${prop}:${role === 'keep' ? value : pure(value, role)}${imp}`); break one;
        }
        if (STRUCT[prop]) { out.push(`${prop}:${KEEP.has(value.toLowerCase()) ? value : rw(value, { role: STRUCT[prop], mode: 'struct', abs })}${imp}`); break one; }
        if (prop === 'background-image') {
          if (KEEP.has(value.toLowerCase())) { out.push(`${prop}:${value}${imp}`); break one; }
          const ctx = { role: 'bg', mode: 'struct', abs, img: true }; const text = rw(value, ctx);
          if (ctx.changed && /gradient\(/i.test(value)) { // gradient text: the element with background-clip:text gets the ink variant
            const ink = rw(value, { role: 'fg', mode: 'struct', abs, img: true });
            out.push(`--dm-g:var(--dm-clip) ${ink}${imp}`, `${prop}:var(--dm-g, ${text})${imp}`);
          } else out.push(`${prop}:${text}${imp}`);
        }
      }
      if (out.length > from && !whole(out, from)) { out.length = from; stats.unclosed++; } // what one page declaration adds is written whole or not at all
    }
    if (pendingSet.size) { const from = out.length; out.push(...pendingShorthands(style, abs, pendingSet, lost, env)); for (let k = out.length - 1; k >= from; k--) if (!whole([out[k]], 0)) { out.splice(k, 1); stats.unclosed++; } }
    if (clip) out.push('--dm-clip:');
    return out;
  }

  // ---------- source-text index of var() shorthands (CSSOM drops them when a longhand follows in the same block) ----------
  const LOST_RE = /(^|[;{}\s])(background|border(?:-(?:top|right|bottom|left|block|inline|block-start|block-end|inline-start|inline-end|color|block-color|inline-color))?|outline|column-rule|text-decoration|-webkit-text-stroke|text-emphasis)\s*:\s*([^;{}]*var\([^;{}]*)/gi;
  // a copy of style sheet source for matching: comments, strings, url() bodies and escapes are blanked, offsets kept
  function blankOut(t) {
    const n = t.length; const parts = []; let last = 0; const re = /["'\\]|\/\*|url\(/gi; let m;
    while ((m = re.exec(t))) {
      const i = m.index; const c = t[i]; let end; let fill;
      if (c === '\\') { end = Math.min(i + 2, n); fill = '_'.repeat(end - i); }
      else if (c === '/') { const e = t.indexOf('*/', i + 2); end = e < 0 ? n : e + 2; fill = ' '.repeat(end - i); }
      else if (c === '"' || c === "'") { let j = i + 1; while (j < n && t[j] !== c && t[j] !== '\n') j += t[j] === '\\' ? 2 : 1; j = Math.min(j, n); end = j < n && t[j] === c ? j + 1 : j; fill = c + '_'.repeat(j - i - 1) + (end > j ? c : ''); }
      else { // url( : a quoted argument is left to the string branch
        if (i && isIdentChar(t[i - 1])) continue;
        let j = i + 4; while (j < n && /\s/.test(t[j])) j++;
        if (t[j] === '"' || t[j] === "'") { re.lastIndex = j; continue; }
        let e = j; while (e < n && t[e] !== ')') e += t[e] === '\\' ? 2 : 1; end = Math.min(e, n); fill = 'url(' + '_'.repeat(end - i - 4);
      }
      parts.push(t.slice(last, i), fill); last = end; re.lastIndex = end;
    }
    parts.push(t.slice(last)); return parts.join('');
  }
  function lostIndex(t) {
    const map = new Map(); if (!t || !/var\(/i.test(t)) return map;
    const blank = blankOut(t); // a `;` or `}` inside a string ends nothing, and text inside a string is no declaration
    const tmp = new CSSStyleSheet(); let m; LOST_RE.lastIndex = 0;
    while ((m = LOST_RE.exec(blank))) {
      const at = m.index + m[1].length; let depth = 0, open = -1;
      for (let j = at - 1; j >= 0; j--) { const c = blank[j]; if (c === '}') depth++; else if (c === '{') { if (depth === 0) { open = j; break; } depth--; } }
      if (open < 0) continue;
      let k = open - 1; while (k >= 0 && !/[{};]/.test(blank[k])) k--;
      const prelude = t.slice(k + 1, open).trim(); if (!prelude || prelude[0] === '@') continue;
      let canon = null; try { tmp.replaceSync(prelude + '{}'); canon = tmp.cssRules[0] && tmp.cssRules[0].selectorText; } catch { /* not a selector */ }
      if (!canon) continue;
      const end = m.index + m[0].length; let value = tidy(uncomment(t.slice(end - m[3].length, end))); const imp = /!\s*important\s*$/i.test(value); value = tidy(value.replace(/!\s*important\s*$/i, ''));
      if (!closed(value, true)) continue; // text cut out of the source by pattern: it must be whole (and is asked of the browser before use)
      if (!map.has(canon)) map.set(canon, []); map.get(canon).push({ prop: m[2].toLowerCase(), value, imp });
    }
    return map;
  }

  // ---------- CSSOM walk -> mirror text ----------
  const printOnly = (m) => m.split(',').every((q) => /^\s*(only\s+)?print\b/i.test(q)); // every query of the list is for print: `not print` and `print, (min-width: 1px)` are not
  function walkRules(rules, abs, pre, lost, idx) {
    let css = '';
    for (const rule of rules) { try {
      const name = rule.constructor.name;
      if (name === 'CSSStyleRule') {
        stats.rules++;
        const decls = styleDecls(rule.style, abs, lost && lost.get(rule.selectorText), rule.selectorText, idx);
        const nested = rule.cssRules && rule.cssRules.length ? walkRules(rule.cssRules, abs, pre, lost, idx) : '';
        if (decls.length || nested) { const text = wrap('', rule.selectorText, `${decls.join(';')}${decls.length && nested ? ';' : ''}${nested}`); if (text) { stats.mirrored++; css += text + '\n'; } }
      } else if (name === 'CSSNestedDeclarations') { const decls = styleDecls(rule.style, abs); if (decls.length) css += decls.join(';') + ';'; }
      else if (name === 'CSSMediaRule') { if (printOnly(rule.media.mediaText)) continue; const inner = walkRules(rule.cssRules, abs, pre, lost, idx); if (inner) css += wrap('@media ', rule.media.mediaText, inner) + '\n'; }
      else if (name === 'CSSSupportsRule') { const inner = walkRules(rule.cssRules, abs, pre, lost, idx); if (inner) css += wrap('@supports ', rule.conditionText, inner) + '\n'; }
      else if (name === 'CSSContainerRule') { const inner = walkRules(rule.cssRules, abs, pre, lost, idx); if (inner) css += wrap('@container ', rule.conditionText, inner) + '\n'; }
      else if (name === 'CSSLayerBlockRule') { const inner = walkRules(rule.cssRules, abs, pre, lost, idx); if (inner) css += wrap('@layer ', rule.name, inner) + '\n'; }
      else if (name === 'CSSScopeRule') { if (!rule.start) { stats.unscoped++; continue; } // no prelude: scoped to the parent of its <style>, which a constructed sheet cannot say
        const inner = walkRules(rule.cssRules, abs, pre, lost, idx); if (inner) css += wrap('@scope ', `(${rule.start})${rule.end ? ` to (${rule.end})` : ''}`, inner) + '\n'; }
      else if (name === 'CSSStartingStyleRule') { const inner = walkRules(rule.cssRules, abs, pre, lost, idx); if (inner) css += `@starting-style{${inner}}\n`; }
      else if (name === 'CSSNamespaceRule') { const text = rule.cssText.replace(/;\s*$/, ''); if (closed(text.replace(/^@namespace\s/, ''), true)) pre.push(text + ';'); else stats.unclosed++; }
      else if (name === 'CSSPropertyRule') {
        if (rule.initialValue) { const c = companions(propName(rule.name), uncomment(rule.initialValue), '', abs); if (c.length && !whole(c, 0)) { c.length = 0; stats.unclosed++; } if (c.length) css += `:root,:host{${c.join(';')}}\n`; }
      } else if (name === 'CSSKeyframesRule') {
        let any = false; let inner = '';
        for (const kf of rule.cssRules) {
          const d = styleDecls(kf.style, abs); if (d.length) any = true;
          const own = declList(kf.style.cssText).filter((x) => whole([x], 0) || (stats.unclosed++, false)); // the frame's own declarations: a mirror replaces the whole @keyframes
          inner += wrap('', kf.keyText, own.concat(d).join(';'));
        }
        if (any) css += wrap('@keyframes ', CSS.escape(rule.name), inner) + '\n';
      } else if (name === 'CSSImportRule') {
        try { if (rule.styleSheet) { if (printOnly(rule.media.mediaText)) continue; let inner = walkRules(rule.styleSheet.cssRules, absFor(rule.styleSheet.href), pre, lostIndex(window.__dmSource(rule.styleSheet)), contextIndex(rule.styleSheet.cssRules)); if (inner) { if (rule.supportsText) inner = wrap('@supports ', `(${rule.supportsText})`, inner); if (inner && rule.media.mediaText) inner = wrap('@media ', rule.media.mediaText, inner); if (inner && rule.layerName !== null && rule.layerName !== undefined) inner = wrap('@layer ', rule.layerName, inner); css += inner + '\n'; } } } catch { window.__dmBlocked.push(rule.href); }
      }
    } catch (e) { window.__dmErrors.push('rule ' + e + ' :: ' + String(rule.cssText).slice(0, 120)); } }
    return css;
  }
  const URL_ARG = /^url\(\s*(?:"((?:[^"\\]|\\[\s\S])*)"|'((?:[^'\\]|\\[\s\S])*)'|((?:[^\s"'()\\]|\\[\s\S])*))\s*\)$/i;
  // one whole url(...) token in, one out: the argument is unescaped, resolved, and written back as a serialised string
  const absFor = (base) => (full) => { const m = URL_ARG.exec(full); if (!m) return full; const u = cssUnescape(m[1] ?? m[2] ?? m[3]); if (!u || /^(data:|#)/i.test(u)) return full; try { return `url(${cssString(new URL(u, base || location.href).href)})`; } catch { return full; } };

  window.__dmBlocked = []; window.__dmErrors = [];
  const sourceText = new Map(); // href -> stylesheet text, filled by the caller (the extension would fetch it)
  window.__dmSource = (sheet, text) => text ?? (sheet.ownerNode && sheet.ownerNode.tagName === 'STYLE' ? sheet.ownerNode.textContent : sourceText.get(sheet.href));
  window.__dmWalk = (sheet, base, text) => { const pre = []; const body = walkRules(sheet.cssRules, absFor(base || sheet.href || location.href), pre, lostIndex(window.__dmSource(sheet, text)), contextIndex(sheet.cssRules)); return pre.join('\n') + body; };
  window.__dmStats = stats; window.__dmLiteral = literalOut; window.__dmRCS = RCS; window.__dmParse = parseColor; window.__dmRole = ROLE; window.__dmParams = P;
  window.__dmOklch2rgb = oklch2rgb; window.__dmGate = { closed, sure, fits, whole: (d) => whole([d], 0) };

  // inline style="" attributes -> attribute-selector rules (no DOM writes)
  const attrSel = (attr, v) => `[${attr}=${cssString(v)}]`;
  const selectable = (v) => v.isWellFormed() && !v.includes('\u0000'); // CSS text cannot hold U+0000 or half a surrogate pair: no selector matches such a value
  function inlineStyles(root) {
    let css = ''; const done = new Set();
    for (const el of root.querySelectorAll('[style]')) {
      const txt = el.getAttribute('style');
      if (done.has(txt) || txt.length > 2000 || !selectable(txt) || !/color|background|border|outline|fill|stroke|shadow|--/i.test(txt)) continue;
      done.add(txt);
      const decls = styleDecls(el.style, absFor(location.href)).map((d) => (d.endsWith('!important') ? d : d + '!important'));
      if (decls.length) css += wrap('', `:where(${attrSel('style', txt)})`, decls.join(';')) + '\n'; // zero specificity: !important beats the inline style, and a mirrored page rule with !important still beats this
    }
    return css;
  }
  // presentational attributes (legacy HTML and SVG). Zero specificity, placed before the mirrors.
  function presentational(root) {
    let css = ''; const seen = new Set();
    const add = (attr, prop, role, sel = '') => {
      for (const el of root.querySelectorAll(`${sel}[${attr}]`)) {
        const v = el.getAttribute(attr); const key = attr + '|' + v + '|' + sel; if (seen.has(key)) continue; seen.add(key);
        const lit = selectable(v) && literalOut(v, role); if (lit) css += wrap('', `:where(${sel}${attrSel(attr, v)})`, `${prop}:${lit}`) + '\n';
      }
    };
    add('bgcolor', 'background-color', 'bg'); add('text', 'color', 'fg', 'body'); add('color', 'color', 'fg', 'font');
    add('fill', 'fill', 'fg', 'svg '); add('stroke', 'stroke', 'fg', 'svg '); add('stop-color', 'stop-color', 'fg', 'svg ');
    return css;
  }

  const BASE = `:root{color-scheme:dark!important}
@property --dm-clip{syntax:'*';inherits:false}
@property --dm-g{syntax:'*';inherits:false}
:where(:root){fill:currentColor}`;
  const mirrorOf = new WeakMap(); const ours = new WeakSet();
  window.__dmMirrorTexts = [];
  function make(css) { const m = new CSSStyleSheet({ media: 'screen' }); try { m.replaceSync(css); } catch (e) { window.__dmErrors.push('replaceSync ' + e); } ours.add(m); window.__dmMirrorTexts.push(css); return m; }
  function mirrorFor(sheet, extra) {
    if (mirrorOf.has(sheet)) return mirrorOf.get(sheet);
    let css = '';
    if (sheet.disabled) { mirrorOf.set(sheet, null); return null; }
    try { css = window.__dmWalk(sheet); } catch (e) {
      if (e && e.name === 'SecurityError') {
        const x = extra && extra.find((s) => s.href === sheet.href);
        if (x) { const tmp = new CSSStyleSheet(); try { tmp.replaceSync(x.css); css = window.__dmWalk(tmp, sheet.href, x.css); } catch (e2) { window.__dmErrors.push('walk-fetched ' + sheet.href + ' ' + e2); } }
        else window.__dmBlocked.push(sheet.href);
      } else window.__dmErrors.push('walk ' + (sheet.href || 'inline') + ' ' + e);
    }
    const media = sheet.media && sheet.media.mediaText;
    if (media && css) css = printOnly(media) ? '' : wrap('@media ', media, css);
    const m = css ? make(css) : null; mirrorOf.set(sheet, m); return m;
  }
  function roots() { const out = [document]; const visit = (r) => { for (const el of r.querySelectorAll('*')) if (el.shadowRoot) { out.push(el.shadowRoot); visit(el.shadowRoot); } }; visit(document); return out; }
  window.__dmApply = (extra /* [{href, css}] text of stylesheets the page may not read */) => {
    const t0 = performance.now(); let n = 0; const all = roots();
    for (const x of extra || []) sourceText.set(x.href, x.css);
    for (const root of all) {
      const mirrors = [];
      if (root === document) mirrors.push(make(BASE));
      const attrs = presentational(root); if (attrs) mirrors.push(make(attrs));
      for (const sheet of root.styleSheets) { const m = mirrorFor(sheet, extra); if (m) mirrors.push(m); }
      for (const sheet of root.adoptedStyleSheets) { if (ours.has(sheet)) continue; const m = mirrorFor(sheet, extra); if (m) mirrors.push(m); }
      const inline = inlineStyles(root); if (inline) mirrors.push(make(inline));
      n += mirrors.length;
      root.adoptedStyleSheets = [...[...root.adoptedStyleSheets].filter((s) => !ours.has(s)), ...mirrors];
    }
    return { walkMs: +(performance.now() - t0).toFixed(1), roots: all.length, sheets: n, stats: { ...stats }, blocked: [...new Set(window.__dmBlocked)], errors: window.__dmErrors.slice(0, 8) };
  };
})();
