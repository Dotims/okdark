import fs from 'fs';
import { chromium, CHROME, SPIKE } from './_env.mjs';
const b = await chromium.launch({ executablePath: CHROME, headless: true });
const p = await b.newPage();
await p.setContent('<!doctype html><canvas id=c width=1 height=1></canvas><div id=d></div>');
await p.evaluate(fs.readFileSync(SPIKE + '/ref-engine.js', 'utf8'));
const r = await p.evaluate(() => {
  const g = document.getElementById('c').getContext('2d', { willReadFrequently: true }); const d = document.getElementById('d');
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const out = { n: 0, max: { bg: 0, fg: 0, bd: 0 }, over2: { bg: 0, fg: 0, bd: 0 }, worst: [] };
  const cols = ['#ffffff', '#000000', '#ffff00', '#00ffff', '#ff00ff', '#ff0000', '#00ff00', '#0000ff', '#808080'];
  for (let i = 0; i < 1500; i++) cols.push('#' + Math.floor(rnd() * 0xffffff).toString(16).padStart(6, '0'));
  for (const c of cols) for (const role of ['bg', 'fg', 'bd']) {
    const js = window.__dmLiteral(c, role); const m = /rgba?\((\d+), (\d+), (\d+)/.exec(js); const J = [+m[1], +m[2], +m[3]];
    d.style.backgroundColor = window.__dmRCS[role](c); const computed = getComputedStyle(d).backgroundColor;
    g.clearRect(0, 0, 1, 1); g.fillStyle = computed; g.fillRect(0, 0, 1, 1); const px = g.getImageData(0, 0, 1, 1).data; const B = [px[0], px[1], px[2]];
    const diff = Math.max(Math.abs(J[0] - B[0]), Math.abs(J[1] - B[1]), Math.abs(J[2] - B[2]));
    out.n++; if (diff > out.max[role]) { out.max[role] = diff; } if (diff > 2) { out.over2[role]++; if (out.worst.length < 6) out.worst.push({ c, role, js: J.join(','), browser: B.join(','), computed }); }
  }
  return out;
});
console.log(JSON.stringify(r, null, 1));
await b.close();
