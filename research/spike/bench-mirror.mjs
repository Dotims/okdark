// How big the mirrors of a page are and what they cost to parse, next to the page's own CSS.
// usage: node bench-mirror.mjs <url> [<url> ...]
// The sheets of a page are read once and walked in a blank page. Parse times are the best of 7 with replaceSync,
// for the mirrors and for the page's own text the same way: compare the two, not runs with each other.
import fs from 'fs';
import { chromium, CHROME, SPIKE, sheetBodies } from './_env.mjs';
const engine = fs.readFileSync(SPIKE + '/ref-engine.js', 'utf8');
const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--mute-audio'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light', locale: 'pl-PL' });
const measure = () => {
  const texts = [...document.querySelectorAll('style')].map((s) => s.textContent);
  const mirrors = [...document.styleSheets].map((s) => window.__dmWalk(s));
  const parse = (list) => { let best = Infinity; for (let k = 0; k < 7; k++) { const t0 = performance.now(); for (const t of list) new CSSStyleSheet().replaceSync(t); best = Math.min(best, performance.now() - t0); } return best; };
  const kinds = { 'colour property': 0, 'property with var()': 0, 'companion, literal': 0, 'companion with var()': 0 };
  const count = (rules) => { for (const r of rules) { if (r.style) for (const p of r.style) { const dyn = r.style.getPropertyValue(p).includes('var('); kinds[p.startsWith('--') ? (dyn ? 'companion with var()' : 'companion, literal') : dyn ? 'property with var()' : 'colour property']++; } if (r.cssRules) count(r.cssRules); } };
  for (const t of mirrors) { const m = new CSSStyleSheet(); m.replaceSync(t); count(m.cssRules); }
  const size = (list) => list.reduce((a, t) => a + t.length, 0);
  const worst = texts.map((t, i) => [t.length, mirrors[i].length]).filter((x) => x[0] > 20000).sort((x, y) => y[1] / y[0] - x[1] / x[0])[0];
  return { sheets: texts.length, source: size(texts), mirror: size(mirrors), parseSource: parse(texts), parseMirror: parse(mirrors), kinds, worst, rules: window.__dmStats.rules, errors: (window.__dmErrors || []).length };
};
for (const url of process.argv.slice(2)) {
  const first = await ctx.newPage(); const bodies = sheetBodies(first);
  await first.goto(url, { waitUntil: 'load', timeout: 45000 }); await first.waitForTimeout(2500);
  const sheets = [...(await bodies()).map((x) => x.css), ...(await first.evaluate(() => [...document.querySelectorAll('style')].map((s) => s.textContent)))];
  await first.close();
  const page = await ctx.newPage(); await page.goto('file://' + SPIKE + '/fuzz.html');
  await page.evaluate((list) => { for (const css of list) { const el = document.createElement('style'); el.textContent = css; document.head.append(el); } }, sheets);
  await page.evaluate(engine);
  const r = await page.evaluate(measure); await page.close();
  const kb = (n) => Math.round(n / 1024);
  console.log(url);
  console.log(`  ${r.sheets} sheets, ${r.rules} rules: source ${kb(r.source)} KB, mirror ${kb(r.mirror)} KB, ${(r.mirror / r.source).toFixed(2)} times the source` + (r.worst ? `, largest growth of one sheet ${kb(r.worst[0])} -> ${kb(r.worst[1])} KB` : ''));
  console.log(`  parse: source ${r.parseSource.toFixed(1)} ms, mirror ${r.parseMirror.toFixed(1)} ms, ${r.parseSource < 1 ? 'too small to compare' : (r.parseMirror / r.parseSource).toFixed(2) + ' times the source'} | engine errors ${r.errors}`);
  console.log('  mirror declarations: ' + Object.entries(r.kinds).map(([k, n]) => `${k} ${n}`).join(', '));
}
await b.close();
