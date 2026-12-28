// The gate against the browser's own parser. For random text T: whenever closed(T) says yes, a sheet built around T
// must have exactly the rules that were written around it. A fixed seed gives the same cases every run.
// usage: [SEED=1] [CASES=60000] node fuzz-gate.mjs
import fs from 'fs';
import { chromium, CHROME, SPIKE } from './_env.mjs';
const engine = fs.readFileSync(process.env.DM_ENGINE || SPIKE + '/ref-engine.js', 'utf8');
const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--mute-audio'] });
const page = await (await b.newContext()).newPage();
await page.goto('file://' + SPIKE + '/fuzz.html');
await page.evaluate(engine);
const res = await page.evaluate(({ seed, cases }) => {
  const closed = window.__dmClosed;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x80000000;
  const P = ['"', "'", '\\', '/*', '*/', '/', '*', '(', ')', '[', ']', '{', '}', ';', ':', ',', ' ', '!', '\n', '\r', '\f', '\t', 'url(', 'URL(', 'u\\72l(', '\\75rl(', 'ur\\6c (', '-url(', 'xurl(', '1url(', '5%url(', '#url(', '@url(', 'var(', 'a', 'b', '1', '#fff', '--x', '\\ ', '\\"', "\\'", '\\}', '\\;', '\\\n', '\\31 ', '@media', '&', '<!--', '-->', 'é', '\u0000', '\u007f', '\ud800'];
  const sheet = new CSSStyleSheet();
  const rules = (css) => { sheet.replaceSync(css); return [...sheet.cssRules]; };
  const lastIsQ = (r) => r.length && r[r.length - 1].selectorText === 'q' && r[r.length - 1].style.color === 'red';
  // each context: the text around T, and what "nothing of T got out" means
  const CTX = [
    { name: 'custom property value', brace: false, ok: (T) => { const r = rules(`p{--a:${T};--b:1}\nq{color:red}`); return r.length === 2 && lastIsQ(r) && r[0].selectorText === 'p' && r[0].cssRules.length === 0 && r[0].style.length <= 2 && r[0].style.getPropertyValue('--b') === '1'; } },
    { name: 'property value', brace: true, ok: (T) => { const r = rules(`p{color:${T};--b:1}\nq{color:red}`); return r.length === 2 && lastIsQ(r) && r[0].selectorText === 'p' && r[0].cssRules.length === 0 && r[0].style.getPropertyValue('--b') === '1'; } },
    { name: 'selector', brace: true, ok: (T) => { const r = rules(`${T}{--b:1}\nq{color:red}`); return r.length <= 2 && lastIsQ(r) && (r.length === 1 || (r[0].cssRules.length === 0 && r[0].style.getPropertyValue('--b') === '1')); } },
    { name: 'condition', brace: true, ok: (T) => { const r = rules(`@media ${T}{p{--b:1}}\nq{color:red}`); return r.length === 2 && lastIsQ(r) && r[0].constructor.name === 'CSSMediaRule' && r[0].cssRules.length === 1 && r[0].cssRules[0].selectorText === 'p' && r[0].cssRules[0].style.getPropertyValue('--b') === '1'; } },
    { name: 'last in a block', brace: true, ok: (T) => { const r = rules(`p{--b:1;color:${T}}\nq{color:red}`); return r.length === 2 && lastIsQ(r) && r[0].selectorText === 'p' && r[0].cssRules.length === 0 && r[0].style.getPropertyValue('--b') === '1'; } },
    { name: 'before !important', brace: false, ok: (T) => { const r = rules(`p{--a:${T}!important;--b:1}\nq{color:red}`); return r.length === 2 && lastIsQ(r) && r[0].selectorText === 'p' && r[0].cssRules.length === 0 && r[0].style.length <= 2 && r[0].style.getPropertyValue('--b') === '1'; } },
    { name: 'inside our brackets', brace: true, ok: (T) => { const r = rules(`p{color:var(--a, rgb(from ${T} r g b));--b:1}\n@supports (${T}){p{--b:1}}\nq{color:red}`); return lastIsQ(r) && r[0].cssRules.length === 0 && r[0].style.getPropertyValue('--b') === '1' && (r.length === 2 || (r.length === 3 && r[1].constructor.name === 'CSSSupportsRule' && r[1].cssRules.length <= 1)); } }, // a condition the browser cannot read drops its rule whole
    { name: 'nested', brace: true, ok: (T) => { const r = rules(`o{color:red;p{color:${T};--b:1}}\nq{color:red}`); return r.length === 2 && lastIsQ(r) && r[0].cssRules.length === 1 && r[0].cssRules[0].cssRules.length === 0 && r[0].cssRules[0].style.getPropertyValue('--b') === '1'; } },
  ];
  const out = { cases, yes: {}, broke: {}, strict: {}, examples: [] };
  for (const c of CTX) { out.yes[c.name] = 0; out.broke[c.name] = 0; out.strict[c.name] = 0; }
  for (let k = 0; k < cases; k++) {
    let T = ''; const n = 1 + Math.floor(rnd() * 9); for (let i = 0; i < n; i++) T += P[Math.floor(rnd() * P.length)];
    for (const c of CTX) {
      const yes = closed(T, c.brace); let ok;
      try { ok = c.ok(T); } catch { ok = false; }
      if (yes) { out.yes[c.name]++; if (!ok) { out.broke[c.name]++; if (out.broke[c.name] <= 4) out.examples.push({ ctx: c.name, T }); } }
      else if (ok) out.strict[c.name]++;
    }
  }
  return out;
}, { seed: +(process.env.SEED || 1), cases: +(process.env.CASES || 60000) });
for (const e of res.examples) console.log('BROKE', e.ctx, JSON.stringify(e.T));
console.log('cases', res.cases);
for (const k of Object.keys(res.yes)) console.log(k.padEnd(24), 'closed:', String(res.yes[k]).padStart(6), ' broke the sheet:', res.broke[k], ' refused although harmless:', res.strict[k]);
const bad = Object.values(res.broke).reduce((a, x) => a + x, 0);
await b.close(); process.exit(bad ? 1 : 0);
