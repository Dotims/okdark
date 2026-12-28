// The gate against the browser's own parser. For random text T: whenever the gate lets T be written, a sheet built
// around T the way the engine builds it must hold exactly the rules and declarations that were written around it.
// A fixed seed gives the same cases every run.
// usage: [SEED=1] [CASES=60000] node fuzz-gate.mjs
import fs from 'fs';
import { chromium, CHROME, SPIKE } from './_env.mjs';
const engine = fs.readFileSync(process.env.DM_ENGINE || SPIKE + '/ref-engine.js', 'utf8');
const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--mute-audio'] });
const page = await (await b.newContext()).newPage();
await page.goto('file://' + SPIKE + '/fuzz.html');
await page.evaluate(engine);
const res = await page.evaluate(({ seed, cases }) => {
  const gate = window.__dmGate;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x80000000;
  const P = ['"', "'", '\\', '/*', '*/', '/', '*', '(', ')', '[', ']', '{', '}', ';', ':', ',', ' ', '!', '\n', '\r', '\f', '\t', 'url(', 'URL(', 'u\\72l(', '\\75rl(', 'ur\\6c (', '-url(', 'xurl(', '1url(', '5%url(', '#url(', '@url(', 'var(', 'var(--y)', 'color:red', 'a', 'b', '1', '#fff', '--x', '\\ ', '\\"', "\\'", '\\}', '\\;', '\\\n', '\\31 ', '\\2d ', '@media', '&', '<!--', '-->', '<', '<=', '<!', '!--', 'é', '\u0000', '\u007f', '\ud800', '!important'];
  const sheet = new CSSStyleSheet();
  const rules = (css) => { sheet.replaceSync(css); return [...sheet.cssRules]; };
  const lastIsQ = (r) => r.length && r[r.length - 1].selectorText === 'q' && r[r.length - 1].style.color === 'red';
  const one = (r, n) => r.selectorText === n && r.cssRules.length === 0 && r.style.getPropertyValue('--b') === '1'; // the rule we wrote, with its mark and nothing nested
  const block = (kind) => ({ name: `@${kind}`, yes: (T) => gate.fits(`@${kind} `, T), ok: (T) => { const r = rules(`@${kind} ${T}{p{--b:1}}\nq{color:red}`); return r.length <= 2 && lastIsQ(r) && (r.length === 1 || (r[0].cssRules.length === 1 && one(r[0].cssRules[0], 'p'))); } });
  // each context: may T be written here, the text the engine would write around T, and what "nothing of T got out" means
  const CTX = [
    { name: 'custom property value', yes: (T) => gate.whole(`--a:${T}`), ok: (T) => { const r = rules(`p{--a:${T};--b:1}\nq{color:red}`); return r.length === 2 && lastIsQ(r) && one(r[0], 'p') && r[0].style.length <= 2; } },
    { name: 'property value', yes: (T) => gate.whole(`color:${T}`), ok: (T) => { const r = rules(`p{color:${T};--b:1}\nq{color:red}`); return r.length === 2 && lastIsQ(r) && one(r[0], 'p') && r[0].style.length <= 2; } },
    { name: 'last in a block', yes: (T) => gate.whole(`color:${T}`), ok: (T) => { const r = rules(`p{--b:1;color:${T}}\nq{color:red}`); return r.length === 2 && lastIsQ(r) && one(r[0], 'p') && r[0].style.length <= 2; } },
    { name: 'before !important', yes: (T) => gate.whole(`--a:${T}!important`), ok: (T) => { const r = rules(`p{--a:${T}!important;--b:1}\nq{color:red}`); return r.length === 2 && lastIsQ(r) && one(r[0], 'p') && r[0].style.length <= 2; } },
    { name: 'inside our brackets', yes: (T) => gate.whole(`color:var(--a, rgb(from ${T} r g b))`), ok: (T) => { const r = rules(`p{color:var(--a, rgb(from ${T} r g b));--b:1}\nq{color:red}`); return r.length === 2 && lastIsQ(r) && one(r[0], 'p') && r[0].style.length <= 2; } },
    { name: 'in a nested rule', yes: (T) => gate.whole(`color:${T}`), ok: (T) => { const r = rules(`o{color:red;p{color:${T};--b:1}}\nq{color:red}`); return r.length === 2 && lastIsQ(r) && r[0].style.length === 1 && r[0].cssRules.length === 1 && one(r[0].cssRules[0], '& p') && r[0].cssRules[0].style.length <= 2; } },
    { name: 'selector', yes: (T) => gate.fits('', T), ok: (T) => { const r = rules(`${T}{--b:1}\nq{color:red}`); return r.length <= 2 && lastIsQ(r) && (r.length === 1 || (r[0].constructor.name === 'CSSStyleRule' && r[0].cssRules.length === 0 && r[0].style.length === 1 && r[0].style.getPropertyValue('--b') === '1')); } },
    { name: 'nested selector', yes: (T) => gate.fits('', T), ok: (T) => { const r = rules(`o{color:red;${T}{--b:1}}\nq{color:red}`); if (r.length !== 2 || !lastIsQ(r) || r[0].style.length !== 1) return false; const k = [...r[0].cssRules]; return k.length === 0 || (k.length === 1 && k[0].constructor.name === 'CSSStyleRule' && k[0].cssRules.length === 0 && k[0].style.length === 1 && k[0].style.getPropertyValue('--b') === '1'); } },
    { name: 'selector in a block', yes: (T) => gate.fits('', T), ok: (T) => { const r = rules(`@media all{${T}{--b:1}s{--b:1}}\nq{color:red}`); if (r.length !== 2 || !lastIsQ(r)) return false; const k = [...r[0].cssRules]; return k.length >= 1 && k.length <= 2 && one(k[k.length - 1], 's') && (k.length === 1 || (k[0].constructor.name === 'CSSStyleRule' && k[0].cssRules.length === 0 && k[0].style.length === 1 && k[0].style.getPropertyValue('--b') === '1')); } },
    block('media'), block('supports'), block('container'), block('layer'), block('scope'),
    { name: 'a name in brackets', yes: (T) => gate.fits('@supports ', `(${T})`), ok: (T) => { const r = rules(`@supports (${T}){p{--b:1}}\nq{color:red}`); return r.length <= 2 && lastIsQ(r) && (r.length === 1 || (r[0].cssRules.length <= 1 && (!r[0].cssRules.length || one(r[0].cssRules[0], 'p')))); } },
  ];
  const out = { cases, yes: {}, broke: {}, strict: {}, sure: 0, examples: [] };
  for (const c of CTX) { out.yes[c.name] = 0; out.broke[c.name] = 0; out.strict[c.name] = 0; }
  // around "url(" a tokenizer has the most ways to read the same characters: every other case is built there
  const BEFORE = ['', ' ', '<!--', '<!-- ', '<!---', '-->', '<!', '--', '-', '#', '@', '%', '5', '5%', '5.', '1e3', 'U+26', 'u+0-7F', 'U+??', '\u00a0', '\u00d7', '\u2028', '\ue000', '\ufffe', '\u0000', 'é', '.', '+', '*', '/', '!', '>', '_', '\\#', '\\ ', '\\31 ', 'x', '\\\n', '\\'];
  const WORD = ['url(', 'URL(', 'uRl(', '\\75rl(', '\\75 rl(', '\\75\r\nrl(', '\\75\nrl(', '\\75\frl(', '\\000075rl(', '\\0000075rl(', 'u\\72l(', 'ur\\6c(', 'ur\\6c\t(', '\\55 RL(', '\\url(', '\\u\\r\\l(', 'url\\(', 'url (', 'rl('];
  const BODY = ['/*)"*/)', "/*)'*/)", 'a)', ' a )', 'a b)', '")', '"a")', " 'a' )", '{)', ';)', '[)', '(a))', 'a\\))', '<!--)', '/**/)', '\n)', 'a"b)c"d)', "a'b)", '{};)', 'a/b?c=d&e;f@g)', 'a//*)"*/)', ''];
  // texts that got through an earlier gate, and one text for each part of the gate that fuzz-gate-mutants.mjs takes out
  const REGRESSION = ['<!--url(/*)"*/)', '<!--\\75rl(/*)"*/)', '\\75\r\nrl(/*)"*/)', '#url({)', '\u0000URL(/*/)1', '@media', '-->@media', '<!--@media', 'a\\', 'a\\\\\\', '--x:hover', '\\2d-x:y', ' /**/--x:y',
    'x var(--kb)}k{}/*', 'x;color:is(a)', 'x;color:red', 'is(a) zz{color:red}', 'x !important', 'url(a"b)c"d)', '\\75 rl(a"b)c"d)', '"a\fb"', '"a\\"', '(a]', '/*/'];
  for (let k = 0; k < cases; k++) {
    let T = '';
    if (k < REGRESSION.length) T = REGRESSION[k];
    else if (k & 1) { const pre = 1 + Math.floor(rnd() * 3), post = Math.floor(rnd() * 3); for (let i = 0; i < pre; i++) T += P[Math.floor(rnd() * P.length)]; T = (rnd() < 0.5 ? T : '') + BEFORE[Math.floor(rnd() * BEFORE.length)] + WORD[Math.floor(rnd() * WORD.length)] + BODY[Math.floor(rnd() * BODY.length)]; for (let i = 0; i < post; i++) T += P[Math.floor(rnd() * P.length)]; }
    else { const n = 1 + Math.floor(rnd() * 9); for (let i = 0; i < n; i++) T += P[Math.floor(rnd() * P.length)]; }
    if (gate.sure(T)) out.sure++;
    for (const c of CTX) {
      const yes = c.yes(T); let ok;
      try { ok = c.ok(T); } catch { ok = false; }
      if (yes) { out.yes[c.name]++; if (!ok) { out.broke[c.name]++; if (out.broke[c.name] <= 4) out.examples.push({ ctx: c.name, T }); } }
      else if (ok) out.strict[c.name]++;
    }
  }
  return out;
}, { seed: +(process.env.SEED || 1), cases: +(process.env.CASES || 60000) });
for (const e of res.examples) console.log('BROKE', e.ctx, JSON.stringify(e.T));
console.log('cases', res.cases, ' answered without the parser:', res.sure);
for (const k of Object.keys(res.yes)) console.log(k.padEnd(24), 'written:', String(res.yes[k]).padStart(6), ' broke the sheet:', res.broke[k], ' refused although harmless:', res.strict[k]);
const bad = Object.values(res.broke).reduce((a, x) => a + x, 0);
await b.close(); process.exit(bad ? 1 : 0);
