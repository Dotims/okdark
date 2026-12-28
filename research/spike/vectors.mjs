// Produces colour test vectors from the reference engine: JS result and the browser's result for the CSS form.
import fs from 'fs';
import { chromium, CHROME, SPIKE } from './_env.mjs';
const b = await chromium.launch({ executablePath: CHROME, headless: true });
const p = await b.newPage();
await p.setContent('<!doctype html><div id=d></div>');
await p.evaluate(fs.readFileSync(SPIKE + '/ref-engine.js', 'utf8'));
const out = await p.evaluate(() => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); const d = document.getElementById('d');
  const px = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const x = cv.getImageData(0, 0, 1, 1).data; return [x[0], x[1], x[2]]; };
  const inputs = ['#ffffff', '#000000', '#f8f9fa', '#e9ecef', '#dee2e6', '#ced4da', '#adb5bd', '#6c757d', '#495057', '#343a40', '#212529', '#121212', '#808080', '#333333', '#111111', '#eeeeee', '#f5f0e6', '#e8f4fd', '#ffff00', '#ffc107', '#ff0000', '#dc3545', '#00ff00', '#198754', '#22c55e', '#0000ff', '#0000ee', '#0d6efd', '#2563eb', '#6366f1', '#551a8b', '#ff6600', '#0b1220', '#101418', '#e6e6e6', 'rgba(0, 0, 0, 0.5)', 'rgba(255, 255, 255, 0.8)', 'hsl(210 40% 98%)', 'oklch(0.637 0.237 25.331)', 'oklch(0.2 0.1 250)', 'rebeccapurple'];
  const rows = [];
  for (const c of inputs) { const row = { input: c, oklch: window.__dmParse(c).map((x, i) => +(i === 2 ? (x * 180 / Math.PI + 360) % 360 : x).toFixed(4)) };
    for (const role of ['bg', 'fg', 'bd']) { const js = window.__dmLiteral(c, role); d.style.backgroundColor = ''; d.style.backgroundColor = window.__dmRCS[role](c); row[role] = js; row[role + '_browser'] = px(getComputedStyle(d).backgroundColor).join(','); }
    rows.push(row); }
  return { params: window.__dmParams, css: { bg: window.__dmRCS.bg('X'), fg: window.__dmRCS.fg('X'), bd: window.__dmRCS.bd('X') }, rows };
});
fs.writeFileSync(SPIKE + '/vectors.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify(out.css, null, 1)); console.log(JSON.stringify(out.params));
for (const r of out.rows) console.log(r.input.padEnd(28), 'L,C,h,a', JSON.stringify(r.oklch).padEnd(30), 'bg', r.bg.padEnd(24), 'fg', r.fg.padEnd(24), 'bd', r.bd);
await b.close();
