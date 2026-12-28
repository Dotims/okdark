// Renders a page with several parameter sets, measures text contrast before and after, writes one side-by-side image.
// usage: node palette-tune.mjs <outdir> [file-or-url] ; parameter sets are in SETS below.
import fs from 'fs';
import path from 'path';
import { chromium, CHROME, SPIKE } from './_env.mjs';

const SETS = JSON.parse(process.env.DM_SETS || '{"first spike: M 0.8, S 0.45":{"M":0.8,"S":0.45},"M 0.5, S 0.45":{"M":0.5,"S":0.45},"defaults: M 0.5, S 0.3":{}}');
const out = process.argv[2];
const target = process.argv[3] || 'file://' + SPIKE + '/palettes.html';
fs.mkdirSync(out, { recursive: true });
const engine = fs.readFileSync(SPIKE + '/ref-engine.js', 'utf8');

// contrast of every element that owns text, against the first opaque background behind it
const audit = () => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const over = (top, under) => { const a = top[3]; return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1); };
  const rows = [];
  for (const el of document.querySelectorAll('body *')) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const layers = []; let image = false;
    for (let n = el; n; n = n.parentElement) { const s = getComputedStyle(n); if (s.backgroundImage !== 'none') image = true; const b = rgba(s.backgroundColor); if (b[3] > 0) { layers.push(b); if (b[3] === 1) break; } }
    let bg = rgba(getComputedStyle(document.documentElement).colorScheme.includes('dark') ? '#121212' : '#fff');
    for (const l of layers.reverse()) bg = over(l, bg);
    const fg = over(rgba(getComputedStyle(el).color), bg);
    const a = lum(fg), b = lum(bg);
    rows.push({ text: el.textContent.trim().slice(0, 28), cr: +((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2), image });
  }
  return rows;
};

const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--mute-audio'] });
const shots = []; const table = {};
for (const [name, params] of [['original', null], ...Object.entries(SETS)]) {
  const page = await b.newPage({ viewport: { width: 760, height: 900 }, colorScheme: 'light' });
  await page.goto(target, { waitUntil: 'load' });
  if (params) { await page.evaluate((p) => { window.__dmParamOverride = p; }, params); await page.evaluate(engine); await page.evaluate(() => window.__dmApply([])); await page.waitForTimeout(300); }
  (await page.evaluate(audit)).forEach((r, i) => { (table[String(i).padStart(3, '0') + ' ' + r.text] ||= {})[name] = r.cr; }); // one row per element: equal texts must not merge
  const file = path.join(out, name.replace(/[^a-z0-9.]+/gi, '_') + '.png');
  await page.screenshot({ path: file, fullPage: true }); shots.push([name, file]);
  await page.close();
}
const names = ['original', ...Object.keys(SETS)];
console.log(['text'.padEnd(34), ...names.map((n) => n.padStart(30))].join(''));
const sum = Object.fromEntries(names.map((n) => [n, { below45: 0, below3: 0, worse: 0 }]));
for (const [text, r] of Object.entries(table)) {
  for (const n of names) { if (r[n] < 4.5) sum[n].below45++; if (r[n] < 3) sum[n].below3++; if (n !== 'original' && r[n] < Math.min(r.original, 4.5) - 0.05) sum[n].worse++; }
  console.log([text.padEnd(34), ...names.map((n) => String(r[n] ?? '-').padStart(30))].join(''));
}
console.log('\n' + ['summary'.padEnd(34), ...names.map((n) => `${sum[n].below45}/${sum[n].below3}/${sum[n].worse}`.padStart(30))].join(''), '  (below 4.5 / below 3 / worse than min(original, 4.5))');
const p = await b.newPage({ viewport: { width: 380 * shots.length + 8, height: 900 } });
await p.setContent(`<style>body{margin:0;background:#333;display:flex;gap:2px;font:600 13px sans-serif;color:#fff}figure{margin:0;flex:1;position:relative}img{width:100%;display:block}figcaption{position:absolute;right:0;top:0;background:#000c;padding:3px 8px}</style>` + shots.map(([n, f]) => `<figure><figcaption>${n}</figcaption><img src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}"></figure>`).join(''));
await p.waitForTimeout(300);
await p.screenshot({ path: path.join(out, 'compare.jpg'), type: 'jpeg', quality: 82, fullPage: true });
await b.close();
