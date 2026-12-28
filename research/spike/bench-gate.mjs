// What the output gate costs in a walk. The sheets of a page are read once, then every engine walks the same text.
// usage: [ROUNDS=30] node bench-gate.mjs <url> [name=/path/to/another/engine.js ...]
// Cold walks: an engine is evaluated again before each walk, as on a page load. Every sheet keeps its best time over
// the rounds and the result is their sum, so one busy moment of the machine does not spoil a whole walk.
import fs from 'fs';
import { chromium, CHROME, SPIKE, sheetBodies } from './_env.mjs';
const url = process.argv[2]; const ROUNDS = +(process.env.ROUNDS || 30);
const source = fs.readFileSync(SPIKE + '/ref-engine.js', 'utf8');
const SURE = '  function sure(t) {';
const change = (to) => { if (source.split(SURE).length !== 2) throw new Error('not in the engine exactly once: ' + SURE); return source.replace(SURE, to); };
const engines = [
  { name: 'no gate', src: change(SURE + ' return true;') }, // every text is written unchecked
  { name: 'reference', src: source },
  { name: 'memo', src: change('  const verdicts = new Map(); const sure = (t) => { let v = verdicts.get(t); if (v === undefined) { v = sure0(t); verdicts.set(t, v); } return v; };\n  function sure0(t) {') }, // the answer of sure() kept by text
  ...process.argv.slice(3).map((x) => { const at = x.indexOf('='); return { name: x.slice(0, at), src: fs.readFileSync(x.slice(at + 1), 'utf8') }; }),
];
const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--mute-audio'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light', locale: 'pl-PL' });
const first = await ctx.newPage(); const bodies = sheetBodies(first);
await first.goto(url, { waitUntil: 'load', timeout: 45000 }); await first.waitForTimeout(2500);
const sheets = [...(await bodies()).map((x) => x.css), ...(await first.evaluate(() => [...document.querySelectorAll('style')].map((s) => s.textContent)))];
await first.close();
const page = await ctx.newPage(); await page.goto('file://' + SPIKE + '/fuzz.html');
await page.evaluate((list) => { for (const css of list) { const el = document.createElement('style'); el.textContent = css; document.head.append(el); } }, sheets);
const walk = () => { const times = []; let chars = 0; for (const s of document.styleSheets) { const t0 = performance.now(); chars += window.__dmWalk(s).length; times.push(performance.now() - t0); } return { times, chars, stats: window.__dmStats || {} }; };
for (let r = 0; r < ROUNDS; r++) for (const e of (r & 1 ? engines.slice().reverse() : engines)) {
  await page.evaluate(e.src);
  const w = await page.evaluate(walk);
  e.kb = Math.round(w.chars / 1024); e.stats = w.stats; e.best = e.best ? e.best.map((x, i) => Math.min(x, w.times[i])) : w.times;
}
const sum = (e) => e.best.reduce((a, x) => a + x, 0); const base = sum(engines[0]);
console.log(url);
console.log(`${sheets.length} sheets, ${Math.round(sheets.join('').length / 1024)} KB of CSS, ${ROUNDS} rounds`);
for (const e of engines) console.log(e.name.padEnd(12), `${sum(e).toFixed(1).padStart(7)} ms`, `${((sum(e) / base - 1) * 100).toFixed(1).padStart(6)}%`, `${(sum(e) / (e.stats.rules || 1) * 1000).toFixed(1).padStart(6)} ms per 1000 rules`, `| rules ${e.stats.rules} mirrored ${e.stats.mirrored} unclosed ${e.stats.unclosed ?? '-'} asked ${e.stats.asked ?? '-'} | mirror ${e.kb} KB`);
await b.close();
